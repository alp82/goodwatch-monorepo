// What Talk shows before the reader's own stream lands (spec, section 7).
import assert from "node:assert/strict"
import { test } from "node:test"
import { firstView, readsStream } from "./stream-view.ts"

const preview = { cards: [], total: 0 }
const guest = { signedIn: false, episode: false, sort: "best" as const, list: false, show: false }

test("a preview the loader didn't get in time is unknown, never an empty Talk", () => {
	assert.equal(firstView(null, { episode: false, sort: "best" }), null)
	assert.equal(firstView(preview, { episode: false, sort: "best" }), preview)
	assert.equal(firstView(preview, { episode: true, sort: "best" }), null)
	assert.equal(firstView(preview, { episode: false, sort: "newest" }), null)
})

test("a guest reads the stream after paint when the page came without its preview", () => {
	assert.equal(readsStream({ ...guest, preview }), false)
	assert.equal(readsStream({ ...guest, preview: null }), true)
	assert.equal(readsStream({ ...guest, show: true, preview }), true)
	assert.equal(readsStream({ ...guest, signedIn: true, preview }), true)
})
