import assert from "node:assert/strict"
import { test } from "node:test"
import { discordRest } from "./rest.server.ts"
import { unlimitedRestBudget } from "./rest-test-budget.ts"
import { monthly, type Database } from "./monthly.server.ts"
import { roster } from "./audience.server.ts"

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
	const claims = new Set<string>()
	const state = { guild: "111", channel: "222", fail: false }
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
			return people.filter((p) => args.includes(p.discord_user_id))
		if (sql.includes("FROM doc.user_block")) return blocks
		throw new Error(sql)
	}
	const db: Database = {
		query: read as Database["query"],
		execute: async (sql, args) => {
			assert.match(sql, /ON CONFLICT .*DO NOTHING/)
			assert.deepEqual(args?.slice(0, 2), ["111", new Date(december)])
			const key = JSON.stringify(args?.slice(0, 2))
			if (claims.has(key)) return { rowcount: 0 }
			claims.add(key)
			return { rowcount: 1 }
		},
	}
	const rest = discordRest({
		botToken: "mock",
		budget: unlimitedRestBudget,
		fetch: async (url, init) => {
			if (String(url).includes("/members?"))
				return Response.json(
					people
						.filter((p) => p.user_id !== "u12")
						.map((p) => ({ user: { id: p.discord_user_id } })),
				)
			if (init?.method === "GET")
				return Response.json({ guild_id: state.guild, id: "222", type: 0 })
			assert.match(String(url), /channels\/222\/messages$/)
			posts.push(String(init?.body))
			if (state.fail) throw new Error("lost response")
			return Response.json({})
		},
	})
	return { run: () => monthly(now, db, rest), people, blocks, posts, claims, state }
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
	assert.match(post, /Lists/)
	assert.match(post, /fan10/)
	assert.doesNotMatch(post, /Reviews|fan9|fan11|fan12/)
	assert.deepEqual(JSON.parse(post).allowed_mentions, { parse: [] })
})
test("suppress undersized categories even if the other end of a block did not rank", async () => {
	const f = fixture()
	f.blocks.push({ blocker_id: "u11", blocked_id: "u13" }, { blocker_id: "u9", blocked_id: "u10" })
	await f.run()
	assert.equal(f.posts.length, 0)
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
	f.state.fail = true
	await f.run()
	await f.run()
	assert.equal(f.posts.length, 1)
})
test("read all pages of the guild roster and fail closed on invalid members", async () => {
	const rest = discordRest({
		botToken: "mock",
		budget: unlimitedRestBudget,
		fetch: async (url) =>
			Response.json(
				String(url).endsWith("after=0")
					? Array.from({ length: 1000 }, (_, i) => ({ user: { id: String(i + 1) } }))
					: [{ user: { id: "1001" } }],
			),
	})
	assert.equal((await roster("111", rest)).size, 1001)
	await assert.rejects(
		roster(
			"111",
			discordRest({
				botToken: "mock",
				budget: unlimitedRestBudget,
				fetch: async () => Response.json([{}]),
			}),
		),
	)
})
