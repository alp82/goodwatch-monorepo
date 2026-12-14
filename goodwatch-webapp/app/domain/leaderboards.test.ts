import test from "node:test"
import assert from "node:assert/strict"
import type { AiredEpisode } from "./hand-counted.ts"
import { DEFAULT_VISIBILITY, type ProfileVisibility, setOptOut } from "./profile.ts"
import {
	type BoardMember,
	type Facts,
	everyoneBoard,
	followingBoard,
	namedFollows,
	shownHandles,
	rangeOf,
	REFRESH_MS,
	snapshotDue,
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

const empty = (): Facts & { imported: Set<string>; episodes: Map<number, AiredEpisode[]> } => ({
	scores: [],
	reviews: [],
	reactions: [],
	blocks: new Set(),
	imported: new Set(),
	lists: [],
	watches: [],
	episodes: new Map(),
	follows: [],
	followeeScores: [],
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
	maxVotes: null,
	...extra,
})
const DEC = [at("2026-12-01T00:00:00Z"), at("2027-01-01T00:00:00Z")] as const

const review = (
	user: string,
	key: string,
	when: string,
	extra: Partial<Facts["reviews"][number]> = {},
) => ({ user, key, publishedAt: at(when), length: LONG, source: "web", ...extra })

test("reviews count by publication time, once per title, long enough, written here", () => {
	const facts = empty()
	facts.reviews.push(
		review("a", "movie:1", "2026-12-02T10:00:00Z"),
		review("a", "movie:2", "2026-12-02T11:00:00Z", { length: 59 }),
		// Published this month on a score from long ago: this month's, whatever the score's dates say.
		review("a", "movie:3", "2026-12-05T00:00:00Z"),
		// Published last month and edited now: stays last month's, so edits never move it between periods.
		review("a", "movie:4", "2026-11-05T00:00:00Z"),
		// Words an import brought, published here: written elsewhere, so they don't count.
		review("a", "movie:5", "2026-12-06T00:00:00Z", { source: "letterboxd" }),
		review("b", "movie:1", "2026-12-03T00:00:00Z"),
	)
	facts.imported.add("b|movie:1")
	const t = tally(facts, ...DEC)
	assert.equal(t.reviews.a, 2)
	assert.equal(t.reviews.b, undefined)
})

const reaction = (
	author: string,
	reactor: string,
	when: string,
	extra: Partial<Facts["reactions"][number]> = {},
) => ({ author, reactor, at: at(when), emoji: "👍", source: "web", ...extra })

test("Helpful counts other members' helpful reactions on reviews, in the range, across blocks never", () => {
	const facts = empty()
	facts.reactions.push(
		reaction("a", "b", "2026-12-02T10:00:00Z"),
		reaction("a", "c", "2026-12-02T10:00:00Z", { emoji: "❤️" }),
		reaction("a", "d", "2026-12-02T10:00:00Z", { emoji: "👍🏾" }),
		// Not helpful, out of range, your own, across a block, on an import's words.
		reaction("a", "e", "2026-12-02T10:00:00Z", { emoji: "😂" }),
		reaction("a", "f", "2026-11-30T10:00:00Z"),
		reaction("a", "a", "2026-12-02T10:00:00Z"),
		reaction("a", "g", "2026-12-02T10:00:00Z"),
		reaction("a", "h", "2026-12-02T10:00:00Z", { source: "letterboxd" }),
		reaction("b", "a", "2026-12-03T10:00:00Z"),
	)
	facts.blocks = new Set(["g|a"])
	const t = tally(facts, ...DEC)
	assert.equal(t.helpful.a, 3)
	assert.equal(t.helpful.b, 1)
})

test("a member reacting in bulk moves no Helpful board", () => {
	const facts = empty()
	for (let i = 0; i < 20; i++) facts.reactions.push(reaction("a" + i, "z", "2026-12-02T10:00:30Z"))
	facts.reactions.push(reaction("a0", "y", "2026-12-02T10:00:30Z"))
	const t = tally(facts, ...DEC)
	assert.equal(t.helpful.a0, 1)
	assert.equal(t.helpful.a1, undefined)
})

test("bulk minutes never move a board", () => {
	const facts = empty()
	for (let i = 0; i < 60; i++)
		facts.scores.push(
			score("a", "movie:" + i, "2026-12-02T10:00:00Z", {
				score: 9,
				maxVotes: 100,
			}),
		)
	const t = tally(facts, ...DEC)
	assert.equal(t.gems.a, undefined)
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
	members.set("m1", member("m1", { ...DEFAULT_VISIBILITY, lists: "me" }))
	const viewer = { id: "v", kind: "member" as const }
	const board = everyoneBoard({ values, part: "lists", viewer, hidden: new Set(["m2"]), members })
	assert.equal(board.state, "small")
	assert.equal(board.visible, 9)
	const open = everyoneBoard({
		values,
		part: null,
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
		part: null,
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
		part: null,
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
		part: null,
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

test("good calls: a title you scored 8+ that someone who follows you then scored 6+, each title once", () => {
	const facts = empty()
	const mine = (key: string, when: string, value = 9) => ({
		user: "m",
		key,
		score: value,
		at: at(when),
	})
	facts.followeeScores.push(
		mine("movie:1", "2026-06-01T00:00:00Z"),
		mine("movie:2", "2026-06-02T00:00:00Z"),
		mine("movie:3", "2026-06-03T00:00:00Z", 7),
		mine("movie:4", "2026-12-20T00:00:00Z"),
		mine("movie:5", "2026-06-05T00:00:00Z"),
		mine("movie:6", "2026-06-06T00:00:00Z"),
	)
	facts.imported.add("m|movie:5")
	facts.follows.push(
		{ follower: "f", followee: "m", at: at("2026-01-01T00:00:00Z") },
		{ follower: "g", followee: "m", at: at("2026-01-01T00:00:00Z") },
		{ follower: "late", followee: "m", at: at("2026-12-25T00:00:00Z") },
	)
	facts.scores.push(
		score("f", "movie:1", "2026-12-02T00:00:00Z", { score: 6 }),
		// A second follower on the same title doesn't count it twice.
		score("g", "movie:1", "2026-12-03T00:00:00Z", { score: 10 }),
		score("f", "movie:2", "2026-12-02T01:00:00Z", { score: 5 }),
		score("f", "movie:3", "2026-12-02T02:00:00Z", { score: 9 }),
		// The follower scored it before the member did.
		score("f", "movie:4", "2026-12-10T00:00:00Z", { score: 9 }),
		// The member's score came from an import.
		score("f", "movie:5", "2026-12-02T03:00:00Z", { score: 9 }),
		// Scored before following.
		score("late", "movie:6", "2026-12-20T00:00:00Z", { score: 9 }),
		// Last month.
		score("g", "movie:6", "2026-11-20T00:00:00Z", { score: 9 }),
	)
	assert.equal(tally(facts, ...DEC).calls.m, 1)
	assert.equal(tally(facts, ...DEC).calls.f, undefined)
})

test("good calls from a bulk minute don't count", () => {
	const facts = empty()
	facts.followeeScores.push({ user: "m", key: "movie:1", score: 9, at: at("2026-06-01T00:00:00Z") })
	facts.follows.push({ follower: "f", followee: "m", at: at("2026-01-01T00:00:00Z") })
	for (let i = 0; i < 60; i++)
		facts.scores.push(score("f", "movie:" + (i + 1), "2026-12-02T10:00:00Z", { score: 8 }))
	assert.equal(tally(facts, ...DEC).calls.m, undefined)
})

test("the Following board ranks you and the people you follow, rechecking blocks, parts and opt-out", () => {
	const values = { v: 2, a: 5, b: 3, c: 4, d: 1, e: 9 }
	const members = new Map<string, BoardMember>([
		["v", member("v", setOptOut(DEFAULT_VISIBILITY, true))],
		["a", member("a")],
		["b", member("b", { ...DEFAULT_VISIBILITY, lists: "me" })],
		["c", member("c", setOptOut(DEFAULT_VISIBILITY, true))],
		["d", member("d")],
		["e", member("e")],
	])
	const board = followingBoard({
		values,
		part: "lists",
		viewer: { id: "v", kind: "member" },
		following: new Set(["a", "b", "c", "d"]),
		hidden: new Set(["d"]),
		members,
	})
	// e isn't followed, b hides Lists, c opted out, d is blocked: you and a. Your own rank stays yours, opted out or not.
	assert.deepEqual(
		board.rows.map((r) => [r.handle, r.rank]),
		[
			["a", 1],
			[null, 2],
		],
	)
	assert.deepEqual(
		board.entries.map((e) => e.handle),
		[null, "a"],
	)
})

test("the Following board keeps zeros for the side-by-side and ranks only values", () => {
	const board = followingBoard({
		values: { a: 2 },
		part: null,
		viewer: { id: "v", kind: "member" },
		following: new Set(["a"]),
		hidden: new Set(),
		members: new Map([["a", member("a")]]),
	})
	assert.deepEqual(board.entries, [
		{ handle: null, you: true, value: 0 },
		{ handle: "a", you: false, value: 2 },
	])
	assert.deepEqual(
		board.rows.map((r) => r.handle),
		["a"],
	)
})

test("the people you follow are named only when at least one board may name them", () => {
	const members = new Map<string, BoardMember>([
		["a", member("a")],
		["b", member("b", setOptOut(DEFAULT_VISIBILITY, true))],
		["c", member("c", { ...DEFAULT_VISIBILITY, lists: "me", shows: "me" })],
		["d", member("d")],
		["e", member("e", DEFAULT_VISIBILITY, null)],
		["f", member("f", { ...DEFAULT_VISIBILITY, shows: "me" })],
	])
	// b opted out, d is blocked, e has no handle; c and f hide parts but boards of scores always name them (Q97).
	assert.deepEqual(
		namedFollows({
			following: new Set(["a", "b", "c", "d", "e", "f"]),
			viewer: { id: "v", kind: "member" },
			hidden: new Set(["d"]),
			members,
		}),
		["a", "c", "f"],
	)
})

test("the handles a page of boards shows: named rows of both scopes and the follows compared with", () => {
	const row = (handle: string | null, rank = 1) => ({
		handle,
		you: handle === null,
		value: 1,
		rank,
	})
	const handles = shownHandles(
		[
			{
				everyone: {
					reviews: {
						state: "ok",
						rows: [row("a"), row(null, 2)],
						mine: row(null, 2),
						visible: 10,
						above: null,
						below: null,
					},
					lists: { state: "small", visible: 3, mine: null },
				},
				following: {
					reviews: { entries: [row(null), row("b"), row("z")] },
				},
			},
			{
				everyone: {
					reviews: {
						state: "ok",
						rows: [row("a"), row("c")],
						mine: null,
						visible: 12,
						above: null,
						below: null,
					},
				},
				following: null,
			},
		],
		["d"],
	)
	assert.deepEqual(handles.sort(), ["a", "b", "c", "d", "z"])
})

test("the hourly timer finds the last snapshot due though it fires a little before that snapshot is an hour old", () => {
	const min = 60_000
	// The timer runs every hour from process start; the first snapshot came 45 s after start, so each later tick lands
	// 45 s short of the hour. Waiting for a full hour skipped every other tick on a quiet site.
	assert.equal(snapshotDue(0, REFRESH_MS - 45_000), true)
	// Another process's timer shortly after a fresh snapshot leaves it alone.
	assert.equal(snapshotDue(0, 10 * min), false)
	assert.equal(snapshotDue(0, 54 * min), false)
	assert.equal(snapshotDue(0, 55 * min), true)
})

test("two processes' hourly timers save about hourly: never more than an hour apart, never under 55 minutes", () => {
	const min = 60_000
	const ticks = (start: number) => [...Array(6)].map((_, k) => start + 45_000 + k * REFRESH_MS)
	const all = [...ticks(0), ...ticks(17 * min)].sort((a, b) => a - b)
	const saves: number[] = []
	for (const t of all) if (!saves.length || snapshotDue(saves[saves.length - 1], t)) saves.push(t)
	const gaps = saves.slice(1).map((t, i) => t - saves[i])
	assert.ok(gaps.length >= 4)
	for (const gap of gaps) assert.ok(gap >= 55 * min && gap <= REFRESH_MS, `gap ${gap / min} min`)
})
