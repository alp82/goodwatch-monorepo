import test from "node:test"
import assert from "node:assert/strict"
import { shareOrCopy } from "./share.ts"

const link = { url: "https://goodwatch.app/u/ana/recap/2026", title: "My 2026 on GoodWatch" }

test("a phone's share sheet gets the link and its title", async () => {
	const sent: unknown[] = []
	const copied: string[] = []
	const result = await shareOrCopy(link, {
		share: async (data) => void sent.push(data),
		clipboard: { writeText: async (text) => void copied.push(text) },
	})
	assert.equal(result, "shared")
	assert.deepEqual(sent, [link])
	assert.deepEqual(copied, [])
})

test("a closed share sheet is not an error and copies nothing", async () => {
	const copied: string[] = []
	const result = await shareOrCopy(link, {
		share: async () => {
			throw new DOMException("Share canceled", "AbortError")
		},
		clipboard: { writeText: async (text) => void copied.push(text) },
	})
	assert.equal(result, "closed")
	assert.deepEqual(copied, [])
})

test("without a share sheet the link is copied", async () => {
	const copied: string[] = []
	const result = await shareOrCopy(link, {
		clipboard: { writeText: async (text) => void copied.push(text) },
	})
	assert.equal(result, "copied")
	assert.deepEqual(copied, [link.url])
})

test("when copying fails too, the caller is told so it can open the link", async () => {
	const result = await shareOrCopy(link, {
		clipboard: {
			writeText: async () => {
				throw new Error("denied")
			},
		},
	})
	assert.equal(result, "failed")
})
