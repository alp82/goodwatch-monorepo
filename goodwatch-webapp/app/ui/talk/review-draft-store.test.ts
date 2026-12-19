import assert from "node:assert/strict"
import test, { beforeEach } from "node:test"
import { readReviewDraft, readReviewDrafts, writeReviewDraft } from "./review-draft-store.ts"

const kept = new Map<string, string>()
const localStorage = {
	get length() {
		return kept.size
	},
	key: (i: number) => [...kept.keys()][i] ?? null,
	getItem: (key: string) => kept.get(key) ?? null,
	setItem: (key: string, value: string) => void kept.set(key, value),
	removeItem: (key: string) => void kept.delete(key),
}
Object.assign(globalThis, { window: { localStorage } })
beforeEach(() => kept.clear())

const dune = { mediaType: "movie", tmdbId: 438631 } as const
const words = { text: "Sand, dread and a great score", spoiler: true }

test("words written for a title are there for every field of that title, and only for that member", () => {
	writeReviewDraft("me", dune, words)
	assert.deepEqual(readReviewDraft("me", dune), words)
	assert.deepEqual(readReviewDrafts("me"), { "movie-438631": words })
	assert.equal(readReviewDraft("me", { mediaType: "show", tmdbId: 438631 }), null)
	assert.equal(readReviewDraft("you", dune), null)
	assert.deepEqual(readReviewDrafts("you"), {})
})

test("blank words, saved words and a save leave no draft", () => {
	for (const [draft, review] of [
		[{ text: "  ", spoiler: true }, null],
		[words, { ...words }],
		[null, null],
	] as const) {
		writeReviewDraft("me", dune, words)
		writeReviewDraft("me", dune, draft, review)
		assert.equal(readReviewDraft("me", dune), null)
	}
})

test("a review saved after the draft wins over it", () => {
	writeReviewDraft("me", dune, words)
	const review = { text: "Saved elsewhere", spoiler: false }
	assert.equal(readReviewDraft("me", dune, { ...review, updatedAt: Date.now() + 1000 }), null)
	assert.deepEqual(readReviewDraft("me", dune, { ...review, updatedAt: 1 }), words)
})

test("a broken entry reads as no draft", () => {
	kept.set("gw.review-draft.me.movie-438631", "{")
	assert.equal(readReviewDraft("me", dune), null)
	assert.deepEqual(readReviewDrafts("me"), {})
})
