import assert from "node:assert/strict"
import test from "node:test"
import type { ScoredTitle } from "./my-scores.ts"
import { QUEUE_SORTS, type QueueSort, sortQueue } from "./review-queue.ts"

const title = (name: string, more: Partial<ScoredTitle>) =>
	({
		key: `movie-${name}`,
		title: name,
		score: 5,
		gw: null,
		ratedAt: null,
		watchedAt: null,
		release_year: null,
		...more,
	}) as ScoredTitle
const titles = [
	title("The Alien", {
		score: 9,
		gw: 85,
		ratedAt: "2024-01-01",
		watchedAt: "2023-01-01",
		released: "1979-05-25",
		popularity: 30,
	}),
	title("Cats", { score: 2, gw: 30, ratedAt: "2026-01-01", released: "2019-12-20", popularity: 5 }),
	title("Brazil", {
		score: 4,
		gw: 80,
		ratedAt: "2025-01-01",
		watchedAt: "2024-01-01",
		release_year: 1985,
	}),
	title("Unknown", {}),
]
const order = (by: QueueSort, seed?: number) =>
	sortQueue(titles, by, seed)
		.map((t) => (t.title[0] === "T" ? "A" : t.title[0]))
		.join("")

test("every sort orders the queue, titles without the value last in both directions", () => {
	const expected: Record<Exclude<QueueSort, "shuffle">, string> = {
		rated: "CBAU",
		"rated-oldest": "ABCU",
		watched: "BACU",
		score: "AUBC",
		"score-lowest": "CBUA",
		"gap-more": "ACBU",
		"gap-less": "BCAU",
		gw: "ABCU",
		popular: "ACBU",
		newest: "CBAU",
		oldest: "ABCU",
		title: "ABCU",
	}
	for (const [by, want] of Object.entries(expected)) assert.equal(order(by as QueueSort), want, by)
	assert.equal(QUEUE_SORTS.length, 13)
})

test("shuffle keeps its order for a seed, and another seed draws another", () => {
	assert.equal(order("shuffle", 0.3), order("shuffle", 0.3))
	assert.ok(new Set([0.1, 0.2, 0.3, 0.4, 0.5, 0.6].map((s) => order("shuffle", s))).size > 1)
})
