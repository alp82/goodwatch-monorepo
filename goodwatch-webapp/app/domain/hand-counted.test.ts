import test from "node:test"
import assert from "node:assert/strict"
import { byHand, finishes } from "./hand-counted.ts"

const at = (iso: string) => Date.parse(iso)

test("imports and bulk minutes never count; a careful minute does", () => {
	const bulk = Array.from({ length: 60 }, (_, i) => ({
		user: "a",
		key: "movie:" + i,
		at: at("2026-03-01T10:00:05Z") + i * 100,
	}))
	const careful = Array.from({ length: 59 }, (_, i) => ({
		user: "b",
		key: "movie:" + i,
		at: at("2026-03-01T10:00:05Z") + i * 100,
	}))
	const imported = { user: "c", key: "movie:1", at: at("2026-03-02T10:00:00Z") }
	const kept = byHand([...bulk, ...careful, imported], new Set(["c|movie:1"]))
	assert.equal(kept.filter((r) => r.user === "a").length, 0)
	assert.equal(kept.filter((r) => r.user === "b").length, 59)
	assert.equal(kept.filter((r) => r.user === "c").length, 0)
})

test("bulk is per member: two members in one minute stay apart", () => {
	const rows = ["a", "b"].flatMap((user) =>
		Array.from({ length: 40 }, (_, i) => ({
			user,
			key: "show:" + i,
			at: at("2026-05-01T00:00:00Z"),
		})),
	)
	assert.equal(byHand(rows, new Set()).length, 80)
})

test("a show finishes when the episode that was last aired at the time is watched (rule 2)", () => {
	const episodes = [
		{ s: 1, e: 1, air: at("2026-01-01T00:00:00Z") },
		{ s: 1, e: 2, air: at("2026-01-08T00:00:00Z") },
		{ s: 2, e: 1, air: at("2026-09-01T00:00:00Z") },
	]
	const watch = (s: number, e: number, when: string, origin = "single") => ({
		show: 7,
		s,
		e,
		at: at(when),
		origin,
	})
	// Watching s1e2 in March finished the show as it was then, even though s2 aired later.
	assert.deepEqual(
		finishes(
			[watch(1, 1, "2026-03-01T00:00:00Z"), watch(1, 2, "2026-03-02T00:00:00Z")],
			new Map([[7, episodes]]),
		),
		[{ show: 7, at: at("2026-03-02T00:00:00Z") }],
	)
	// A one-press Seen and an import never finish a show.
	assert.deepEqual(
		finishes(
			[watch(2, 1, "2026-10-01T00:00:00Z", "seen"), watch(2, 1, "2026-10-02T00:00:00Z", "import")],
			new Map([[7, episodes]]),
		),
		[],
	)
	// An episode that wasn't the latest aired at the time doesn't finish it.
	assert.deepEqual(finishes([watch(1, 1, "2026-10-01T00:00:00Z")], new Map([[7, episodes]])), [])
	// Specials and unknown shows never count.
	assert.deepEqual(finishes([{ ...watch(0, 1, "2026-10-01T00:00:00Z"), show: 9 }], new Map()), [])
})
