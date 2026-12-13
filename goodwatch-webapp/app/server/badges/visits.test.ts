import test from "node:test"
import assert from "node:assert/strict"
import {
	signShare,
	humanLanding,
	visitStore,
	visitorCookie,
	visitorId,
	growth,
	roomVisit,
	installVisits,
	DAILY_VISIT_CREDIT,
	type Visit,
} from "./visits.ts"

test("shares bind owner and item without disclosing either and ignore bots, previews and prefetch", () => {
	const token = signShare("secret", "alice", "/u/a/lists/123")
	assert.match(token, /^[\w-]{43}$/)
	assert.notEqual(token, signShare("secret", "bob", "/u/a/lists/123"))
	assert.notEqual(token, signShare("secret", "alice", "/u/a/lists/234"))
	const browser = {
		"user-agent":
			"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
	}
	assert.ok(humanLanding(new Headers(browser)))
	for (const headers of [
		new Headers(),
		new Headers({ "user-agent": "Slackbot-LinkExpanding 1.0" }),
		new Headers({ ...browser, "sec-purpose": "prefetch" }),
	])
		assert.ok(!humanLanding(headers))
	const cookie = visitorCookie("abc")
	assert.match(cookie, /Secure; HttpOnly; SameSite=Lax/)
	assert.equal(visitorId(cookie), undefined)
})
test("first touch survives retries, self and stale signup excluded, retention limited to unbound visitors", async () => {
	const writes: { sql: string; args: unknown[] }[] = []
	const store = visitStore(async (sql, args) => {
		writes.push({ sql, args })
		return { rowcount: 1 }
	})
	await store.land("v", "owner", "list", "id", ["movie:1"], 100)
	await store.bind("v", "member", 200)
	await store.purge(300)
	assert.match(writes[0].sql, /ON CONFLICT \(visitor_id\) DO NOTHING/)
	assert.match(writes[1].sql, /invitee_id IS NULL.*owner_id<>\?.*landed_at>=\?/)
	assert.deepEqual(writes[1].args, ["member", "v", "member", 200 - 90 * 86400000, 200])
	assert.match(writes[2].sql, /invitee_id IS NULL AND landed_at</)
	assert.equal(writes[2].args[0], 300 - 90 * 86400000)
})
test("credit distinct visitors, first qualifying title, verified member milestones and each source separately", () => {
	const visit: Visit = {
		source: "list",
		visitor_id: "v",
		item: "a",
		titles: ["movie:1"],
		first_title: "movie:1",
		profile_opened: false,
		invitee_id: "m",
		landed_at: 0,
	}
	const member = {
		scores: 10,
		remix: true,
		watched: true,
		weeks: 4,
		passed: true,
		friends: 3,
		review: true,
		year: true,
		twins: true,
		buddies: true,
		comparison: true,
	}
	const count = growth([
		{ ...visit, member },
		{ ...visit, member },
	])
	for (const key of [
		"shared-picks",
		"inspired-to-join",
		"made-their-own",
		"good-influence",
		"here-to-stay",
		"pass-it-on",
		"new-voices",
		"growing-circle",
	])
		assert.equal(count["growth-" + key], 1, key)
	assert.ok(!count["growth-bring-a-friend"])
	assert.ok(!growth([{ ...visit, first_title: "movie:3" }])["growth-shared-picks"])
	assert.ok(!growth([visit])["growth-inspired-to-join"])
	for (const [source, key] of Object.entries({
		badge: "growth-badge-invitation",
		profile: "growth-found-through-you",
		taste: "growth-bring-a-friend",
		recap: "growth-next-year-s-company",
		yepwatch: "apps-guest-to-member",
	})) {
		assert.equal(growth([{ ...visit, source, member }])[key], 1)
		assert.ok(!growth([{ ...visit, source, member: { ...member, scores: 9 } }])[key])
	}
	assert.equal(
		growth([{ ...visit, source: "badge", profile_opened: true }])["growth-badge-spotlight"],
		1,
	)
	assert.equal(growth([{ ...visit, source: "recap" }])["growth-shared-memories"], 1)
})
test("anonymous visitor credit is capped per owner and UTC day, so a scripted farm can't mint steps", () => {
	const day = 86400000
	const visitor = (i: number, source: string, at: number): Visit => ({
		source,
		visitor_id: source + i,
		item: "a",
		titles: ["movie:1"],
		first_title: "movie:1",
		profile_opened: true,
		invitee_id: null,
		landed_at: at,
	})
	const farm = (source: string, at: (i: number) => number) =>
		growth(Array.from({ length: DAILY_VISIT_CREDIT + 10 }, (_, i) => visitor(i, source, at(i))))
	assert.equal(farm("list", () => 5 * day + 1)["growth-shared-picks"], DAILY_VISIT_CREDIT)
	assert.equal(farm("recap", () => 5 * day + 1)["growth-shared-memories"], DAILY_VISIT_CREDIT)
	assert.equal(farm("badge", () => 5 * day + 1)["growth-badge-spotlight"], DAILY_VISIT_CREDIT)
	assert.equal(
		farm("list", (i) => (i % 2 ? 5 : 6) * day + 1)["growth-shared-picks"],
		DAILY_VISIT_CREDIT + 10,
	)
})
test("a YepWatch room write never holds up the phone's admission or account link", async () => {
	installVisits(() => new Promise(() => {}))
	const raced = (p: Promise<unknown>) =>
		Promise.race([p.then(() => "done"), new Promise((r) => setTimeout(() => r("blocked"), 50))])
	assert.equal(await raced(roomVisit("room", "seat", 100, "host")), "done")
	assert.equal(await raced(roomVisit("room", "seat", 200, undefined, "member")), "done")
})
test("deleting an account forgets every visit it owns or was bound to", async () => {
	const writes: { sql: string; args: unknown[] }[] = []
	await visitStore(async (sql, args) => writes.push({ sql, args })).forget("gone")
	assert.match(
		writes[0].sql,
		/^DELETE FROM doc.user_share_visit WHERE owner_id=\? OR invitee_id=\?$/,
	)
	assert.deepEqual(writes[0].args, ["gone", "gone"])
})
