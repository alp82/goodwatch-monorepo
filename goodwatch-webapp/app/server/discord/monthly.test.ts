import assert from "node:assert/strict"
import { test } from "node:test"
import { discordRest } from "./rest.server.ts"
import { unlimitedRestBudget } from "./rest-test-budget.ts"
import { monthly, type Database } from "./monthly.server.ts"
import { blockedIn, inGuild } from "./audience.server.ts"

const now = Date.UTC(2027, 0, 1)
const december = Date.UTC(2026, 11, 1)
function fixture() {
	const people = Array.from({ length: 14 }, (_, i) => ({
		user_id: "u" + i,
		discord_user_id: String(i + 1),
		handle: "fan" + i,
		visibility: "{}",
	}))
	const blocks: { blocker_id: string; blocked_id: string }[] = []
	const posts: string[] = []
	// The claim table: outcome null while claimed (in flight or uncertain), "posted" or "quiet".
	const claims = new Map<string, { outcome: string | null; message_id: string | null }>()
	const state = {
		guild: "111",
		channel: "222",
		fail: [] as ("lost" | "refused" | "down")[],
		unknownGuild: false,
	}
	const lookups: string[] = []
	const read = async (sql: string, args: unknown[] = []) => {
		if (sql.includes("FROM doc.discord_guild"))
			return [{ guild_id: "111", digest_channel_id: state.channel }]
		if (sql.includes("FROM doc.leaderboard_value")) {
			assert.deepEqual(args, ["month", new Date(december)])
			return people.slice(0, 13).flatMap(({ user_id }, i) =>
				["lists", "reviews"].map((category) => ({
					user_id,
					period_start: december,
					category,
					value: i + 1,
				})),
			)
		}
		if (sql.includes("FROM doc.user_discord_link"))
			return people.filter((p) => args.includes(p.user_id) || args.includes(p.discord_user_id))
		if (sql.includes("FROM doc.user_block")) return blocks
		throw new Error(sql)
	}
	const db: Database = {
		query: read as Database["query"],
		execute: async (sql, args) => {
			const where = sql.startsWith("UPDATE") ? args.slice(1) : args
			assert.deepEqual(where, ["111", new Date(december)])
			const key = JSON.stringify(where)
			if (sql.startsWith("INSERT")) {
				assert.match(sql, /ON CONFLICT \(guild_id,period_start\) DO NOTHING/)
				if (claims.has(key)) return { rowcount: 0 }
				claims.set(key, { outcome: sql.includes("'quiet'") ? "quiet" : null, message_id: null })
				return { rowcount: 1 }
			}
			if (sql.startsWith("UPDATE")) {
				assert.match(
					sql,
					/SET outcome='posted',message_id=\? WHERE guild_id=\? AND period_start=\?/,
				)
				claims.set(key, { outcome: "posted", message_id: String(args[0]) })
				return { rowcount: 1 }
			}
			assert.match(
				sql,
				/^DELETE FROM doc.discord_leaderboard_month WHERE guild_id=\? AND period_start=\?$/,
			)
			return { rowcount: claims.delete(key) ? 1 : 0 }
		},
	}
	const rest = discordRest({
		botToken: "mock",
		budget: unlimitedRestBudget,
		fetch: async (url, init) => {
			// Listing a server's members needs the privileged Server Members Intent; one member at a time doesn't.
			assert.doesNotMatch(String(url), /\/members\?/)
			const member = String(url).match(/\/guilds\/111\/members\/(\d+)$/)
			if (member) {
				lookups.push(member[1])
				if (state.unknownGuild) return Response.json({ code: 10004 }, { status: 404 })
				const person = people.find((p) => p.discord_user_id === member[1])
				return person && person.user_id !== "u12"
					? Response.json({ user: { id: member[1] } })
					: Response.json({ code: 10007 }, { status: 404 })
			}
			if (init?.method === "GET")
				return Response.json({ guild_id: state.guild, id: "222", type: 0 })
			assert.match(String(url), /channels\/222\/messages$/)
			posts.push(String(init?.body))
			const fail = state.fail.shift()
			if (fail === "lost") throw new Error("lost response")
			if (fail === "down") return Response.json({ message: "Internal" }, { status: 500 })
			if (fail === "refused") return Response.json({ code: 50013 }, { status: 403 })
			return Response.json({ id: "999000" })
		},
	})
	const claim = () => claims.get(JSON.stringify(["111", new Date(december)]))
	return {
		run: () => monthly(now, db, rest, async () => {}),
		people,
		blocks,
		posts,
		claims,
		claim,
		state,
		lookups,
	}
}
test("a single UTC podium per server across processes, with the current linked audience and public parts only", async () => {
	const f = fixture()
	f.people[11].visibility = JSON.stringify({
		scores: "me",
		seen: "me",
		wishlist: "me",
		shows: "me",
		lists: "everyone",
	})
	f.people[10].visibility = JSON.stringify({ scores: "members" })
	f.blocks.push({ blocker_id: "u13", blocked_id: "u9" })
	await Promise.all([f.run(), f.run()])
	assert.equal(f.posts.length, 1)
	const [post] = f.posts
	assert.match(post, /December 2026/)
	assert.doesNotMatch(post, /community\/leaderboards/)
	assert.match(post, /Lists/)
	// fan10's saved Scores audience is ignored (Q97), so Reviews has enough public members too.
	assert.match(post, /Reviews/)
	assert.match(post, /fan10/)
	assert.doesNotMatch(post, /fan9|fan11|fan12/)
	assert.deepEqual(JSON.parse(post).allowed_mentions, { parse: [] })
	assert.deepEqual(f.claim(), { outcome: "posted", message_id: "999000" })
})
test("suppress undersized categories even if the other end of a block did not rank", async () => {
	const f = fixture()
	f.blocks.push({ blocker_id: "u11", blocked_id: "u13" }, { blocker_id: "u9", blocked_id: "u10" })
	await f.run()
	assert.equal(f.posts.length, 0)
	assert.deepEqual(f.claim(), { outcome: "quiet", message_id: null })
})
test("unknown destination, failed membership checks and ambiguous sends never cause duplicate posts", async () => {
	const f = fixture()
	f.state.guild = "999"
	await f.run()
	assert.equal(f.claims.size, 0)
	f.state.guild = "111"
	f.people[0].visibility = "bad json"
	await f.run()
	assert.equal(f.claims.size, 0)
	f.people[0].visibility = "{}"
	// Lost responses retry with one nonce Discord enforces, so a second copy is never created.
	f.state.fail = ["lost", "lost", "down"]
	await f.run()
	await f.run()
	assert.equal(f.posts.length, 3)
	const sent = f.posts.map((post) => JSON.parse(post))
	assert.equal(new Set(sent.map((post) => post.nonce)).size, 1)
	assert.ok(sent[0].nonce.length <= 25)
	assert.ok(sent.every((post) => post.enforce_nonce === true))
	// Still uncertain: the claim stays open (outcome null) and no later refresh sends again on its own.
	assert.deepEqual(f.claim(), { outcome: null, message_id: null })
	// Manual recovery after checking the channel: delete the open claim and the next refresh posts.
	f.claims.clear()
	await f.run()
	assert.equal(f.posts.length, 4)
	assert.deepEqual(f.claim(), { outcome: "posted", message_id: "999000" })
})
test("a lost response that succeeds on retry is recorded once, and a refusal releases the month for a later refresh", async () => {
	const f = fixture()
	f.state.fail = ["lost"]
	await f.run()
	assert.equal(f.posts.length, 2)
	assert.deepEqual(f.claim(), { outcome: "posted", message_id: "999000" })
	const g = fixture()
	g.state.fail = ["refused"]
	await g.run()
	// Discord refused it, so nothing was posted: no claim is held and the next refresh tries again.
	assert.equal(g.posts.length, 1)
	assert.equal(g.claims.size, 0)
	await g.run()
	assert.equal(g.posts.length, 2)
	assert.deepEqual(g.claim(), { outcome: "posted", message_id: "999000" })
	await g.run()
	assert.equal(g.posts.length, 2)
})
test("check only ranked linked members and their block counterparts, one at a time, and fail closed on an unknown server", async () => {
	const f = fixture()
	await f.run()
	// u13 has no saved values and no blocks, so the bot never asks Discord about them.
	assert.deepEqual(new Set(f.lookups), new Set(f.people.slice(0, 13).map((p) => p.discord_user_id)))
	const g = fixture()
	g.blocks.push({ blocker_id: "u13", blocked_id: "u2" })
	await g.run()
	assert.ok(g.lookups.includes("14"))
	const h = fixture()
	h.state.unknownGuild = true
	await h.run()
	assert.equal(h.claims.size, 0)
	assert.equal(h.posts.length, 0)
})
function guild(answer: (id: string) => Response) {
	return discordRest({
		botToken: "mock",
		budget: unlimitedRestBudget,
		fetch: async (url) => {
			assert.doesNotMatch(String(url), /\/members\?/)
			return answer(String(url).split("/").at(-1)!)
		},
	})
}
test("a member lookup treats only Unknown Member as absent", async () => {
	const rest = guild((id) =>
		id === "1" ? Response.json({ user: { id } }) : Response.json({ code: 10007 }, { status: 404 }),
	)
	assert.deepEqual(await inGuild("111", ["1", "2", "1"], rest), new Set(["1"]))
	for (const answer of [
		() => Response.json({ code: 10004 }, { status: 404 }),
		() => Response.json({ code: 50001 }, { status: 403 }),
		() => Response.json({ user: { id: "9" } }),
	])
		await assert.rejects(inGuild("111", ["1"], guild(answer)))
})
test("a badge share is blocked only when a linked block counterpart is in the server", async () => {
	const rest = guild((id) =>
		id === "1" ? Response.json({ user: { id } }) : Response.json({ code: 10007 }, { status: 404 }),
	)
	assert.equal(await blockedIn(undefined, [], rest), false)
	assert.equal(await blockedIn("111", [], rest), false)
	assert.equal(await blockedIn("111", ["2"], rest), false)
	assert.equal(await blockedIn("111", ["2", "1"], rest), true)
	// A DM has no verifiable audience, and too many counterparts to check in time fail closed.
	assert.equal(await blockedIn(undefined, ["2"], rest), true)
	assert.equal(
		await blockedIn(
			"111",
			Array.from({ length: 11 }, (_, i) => String(i + 2)),
			rest,
		),
		true,
	)
})
