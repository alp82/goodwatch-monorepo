import test from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_VISIBILITY, type ProfileVisibility, setOptOut } from "./profile.ts"
import {
	type BoardMember,
	type Facts,
	everyoneBoard,
	rangeOf,
	reviewTime,
	tally,
} from "./leaderboards.ts"

const at = (iso: string) => Date.parse(iso)
const LONG = 80

test("ranges start in UTC: Monday weeks, calendar months, meteorological seasons", () => {
	const now = at("2026-12-13T15:00:00Z") // a Sunday
	const week = rangeOf("week", now)
	assert.equal(new Date(week.start).toISOString(), "2026-12-07T00:00:00.000Z")
	assert.equal(new Date(week.end).toISOString(), "2026-12-14T00:00:00.000Z")
	const month = rangeOf("month", now)
	assert.equal(new Date(month.start).toISOString(), "2026-12-01T00:00:00.000Z")
	assert.equal(month.title, "December")
	assert.equal(month.resets, "Starts over on January 1.")
	const season = rangeOf("season", now)
	assert.equal(new Date(season.start).toISOString(), "2026-12-01T00:00:00.000Z")
	assert.equal(new Date(season.end).toISOString(), "2027-03-01T00:00:00.000Z")
	assert.equal(season.title, "Winter")
	const january = rangeOf("season", at("2027-01-20T00:00:00Z"))
	assert.equal(new Date(january.start).toISOString(), "2026-12-01T00:00:00.000Z")
	assert.equal(rangeOf("season", at("2026-09-01T00:00:00Z")).title, "Autumn")
})

test("a review's time is its publication time once recorded, else its last update", () => {
	assert.equal(reviewTime({ updatedAt: 5, publishedAt: null }), 5)
	assert.equal(reviewTime({ updatedAt: 9, publishedAt: 3 }), 3)
})

const empty = (): Facts => ({
	scores: [],
	imported: new Set(),
	lists: [],
	watches: [],
	episodes: new Map(),
})
const score = (
	user: string,
	key: string,
	when: string,
	extra: Partial<Facts["scores"][number]> = {},
) => ({
	user,
	key,
	score: 7,
	at: at(when),
	updatedAt: at(when),
	publishedAt: null,
	reviewLength: 0,
	maxVotes: null,
	...extra,
})
const DEC = [at("2026-12-01T00:00:00Z"), at("2027-01-01T00:00:00Z")] as const

test("reviews count once per title in the range, long enough, by hand", () => {
	const facts = empty()
	facts.scores.push(
		score("a", "movie:1", "2026-12-02T10:00:00Z", { reviewLength: LONG }),
		score("a", "movie:2", "2026-12-02T11:00:00Z", { reviewLength: 59 }),
		// An old score whose review was written this month counts by its update time.
		score("a", "movie:3", "2025-01-01T00:00:00Z", {
			reviewLength: LONG,
			updatedAt: at("2026-12-05T00:00:00Z"),
		}),
		// A review published last month and edited now stays last month's.
		score("a", "movie:4", "2025-01-01T00:00:00Z", {
			reviewLength: LONG,
			updatedAt: at("2026-12-05T00:00:00Z"),
			publishedAt: at("2026-11-05T00:00:00Z"),
		}),
		score("b", "movie:1", "2026-12-03T00:00:00Z", { reviewLength: LONG }),
	)
	facts.imported.add("b|movie:1")
	const t = tally(facts, ...DEC)
	assert.equal(t.reviews.a, 2)
	assert.equal(t.reviews.b, undefined)
})

test("bulk minutes never move a board", () => {
	const facts = empty()
	for (let i = 0; i < 60; i++)
		facts.scores.push(
			score("a", "movie:" + i, "2026-12-02T10:00:00Z", {
				score: 9,
				maxVotes: 100,
				reviewLength: LONG,
			}),
		)
	const t = tally(facts, ...DEC)
	assert.equal(t.gems.a, undefined)
	assert.equal(t.reviews.a, undefined)
})

test("hidden gems: scored 8 or more in the range, under 10,000 votes on every source", () => {
	const facts = empty()
	facts.scores.push(
		score("a", "movie:1", "2026-12-02T10:00:00Z", { score: 8, maxVotes: 9_999 }),
		score("a", "movie:2", "2026-12-02T11:00:00Z", { score: 10, maxVotes: 10_000 }),
		score("a", "movie:3", "2026-12-02T12:00:00Z", { score: 7, maxVotes: 50 }),
		score("a", "movie:4", "2026-12-02T13:00:00Z", { score: 9, maxVotes: null }),
		score("a", "movie:5", "2026-11-30T13:00:00Z", { score: 9, maxVotes: 10 }),
	)
	assert.equal(tally(facts, ...DEC).gems.a, 1)
})

test("lists made in the range and public count", () => {
	const facts = empty()
	facts.lists.push(
		{ user: "a", at: at("2026-12-02T00:00:00Z"), visibility: "public" },
		{ user: "a", at: at("2026-12-03T00:00:00Z"), visibility: "private" },
		{ user: "a", at: at("2026-12-04T00:00:00Z"), visibility: "unlisted" },
		{ user: "a", at: at("2026-11-04T00:00:00Z"), visibility: "public" },
	)
	assert.equal(tally(facts, ...DEC).lists.a, 1)
})

test("shows finished by rule 2 and seasons whose every aired episode was watched", () => {
	const facts = empty()
	facts.episodes.set(7, [
		{ s: 1, e: 1, air: at("2026-01-01T00:00:00Z") },
		{ s: 1, e: 2, air: at("2026-01-08T00:00:00Z") },
		{ s: 2, e: 1, air: at("2026-06-01T00:00:00Z") },
	])
	const w = (s: number, e: number, when: string, origin = "single", user = "a") => ({
		user,
		show: 7,
		s,
		e,
		at: at(when),
		origin,
	})
	facts.watches.push(
		w(1, 1, "2026-02-01T00:00:00Z"),
		w(1, 2, "2026-12-02T00:00:00Z"),
		w(2, 1, "2026-12-03T00:00:00Z"),
		// A one-press Seen finishes neither.
		w(1, 1, "2026-12-02T00:00:00Z", "seen", "b"),
		w(1, 2, "2026-12-02T00:00:00Z", "seen", "b"),
		w(2, 1, "2026-12-02T00:00:00Z", "seen", "b"),
	)
	const t = tally(facts, ...DEC)
	assert.equal(t.seasons.a, 2)
	assert.equal(t.finished.a, 1)
	assert.equal(t.seasons.b, undefined)
	assert.equal(t.finished.b, undefined)
})

const member = (
	id: string,
	visibility: ProfileVisibility = DEFAULT_VISIBILITY,
	handle: string | null = id,
): BoardMember => ({
	id,
	handle,
	visibility,
})
function crowd(n: number) {
	const values: Record<string, number> = {}
	const members = new Map<string, BoardMember>()
	for (let i = 0; i < n; i++) {
		values["m" + i] = n - i
		members.set("m" + i, member("m" + i))
	}
	return { values, members }
}

test("the Everyone board needs ten visible members, after blocks, hidden parts and opt-outs", () => {
	const { values, members } = crowd(12)
	members.set("m0", member("m0", setOptOut(DEFAULT_VISIBILITY, true)))
	members.set("m1", member("m1", { ...DEFAULT_VISIBILITY, scores: "me" }))
	const viewer = { id: "v", kind: "member" as const }
	const board = everyoneBoard({ values, part: "scores", viewer, hidden: new Set(["m2"]), members })
	assert.equal(board.state, "small")
	assert.equal(board.visible, 9)
	const open = everyoneBoard({
		values,
		part: "scores",
		viewer,
		hidden: new Set(),
		members: crowd(12).members,
	})
	assert.equal(open.state, "ok")
})

test("opted-out members leave every board by name, Lists included", () => {
	const { values, members } = crowd(11)
	members.set("m0", member("m0", setOptOut(DEFAULT_VISIBILITY, true)))
	const board = everyoneBoard({
		values,
		part: "lists",
		viewer: { id: null, kind: "guest" },
		hidden: new Set(),
		members,
	})
	assert.equal(board.state, "ok")
	assert.ok(board.state === "ok" && !board.rows.some((r) => r.handle === "m0"))
})

test("guests see only members who share the part with everyone; members also see members-only parts", () => {
	const { values, members } = crowd(11)
	members.set("m0", member("m0", { ...DEFAULT_VISIBILITY, shows: "members" }))
	const guest = everyoneBoard({
		values,
		part: "shows",
		viewer: { id: null, kind: "guest" },
		hidden: new Set(),
		members,
	})
	assert.equal(guest.state, "ok")
	assert.ok(guest.state === "ok" && !guest.rows.some((r) => r.handle === "m0"))
	const signedIn = everyoneBoard({
		values,
		part: "shows",
		viewer: { id: "v", kind: "member" },
		hidden: new Set(),
		members,
	})
	assert.ok(signedIn.state === "ok" && signedIn.rows.some((r) => r.handle === "m0"))
})

test("members without a handle can't be named", () => {
	const { values, members } = crowd(10)
	members.set("m3", member("m3", DEFAULT_VISIBILITY, null))
	const board = everyoneBoard({
		values,
		part: "scores",
		viewer: { id: null, kind: "guest" },
		hidden: new Set(),
		members,
	})
	assert.equal(board.state, "small")
})

test("the top ten plus the viewer's own row, private or not; ties share a rank", () => {
	const { values, members } = crowd(15)
	values.m1 = values.m0
	values.v = 1
	members.set("v", member("v", setOptOut(DEFAULT_VISIBILITY, true)))
	const board = everyoneBoard({
		values,
		part: "scores",
		viewer: { id: "v", kind: "member" },
		hidden: new Set(),
		members,
	})
	assert.equal(board.state, "ok")
	if (board.state !== "ok") return
	assert.equal(board.rows.length, 10)
	assert.deepEqual(
		board.rows.slice(0, 3).map((r) => r.rank),
		[1, 1, 3],
	)
	assert.ok(!board.rows.some((r) => r.you))
	assert.equal(board.mine?.you, true)
	assert.equal(board.mine?.value, 1)
	assert.equal(board.mine?.handle, null)
	// Opted out, the viewer doesn't count toward the ten and nobody else sees them.
	const other = everyoneBoard({
		values,
		part: "scores",
		viewer: { id: "m5", kind: "member" },
		hidden: new Set(),
		members,
	})
	assert.ok(
		other.state === "ok" &&
			!other.rows.some((r) => r.handle === "v") &&
			other.mine?.handle === null,
	)
})
