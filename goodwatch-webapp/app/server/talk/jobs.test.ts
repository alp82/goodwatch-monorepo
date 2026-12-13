// Talk's background work runs in one process at a time (spec, section 5: "a job retries held posts every minute").
import assert from "node:assert/strict"
import { test } from "node:test"
import { talkTick } from "./jobs.ts"

test("one process a minute retries held posts, one an hour adopts reviews", async () => {
	const taken = new Set<string>()
	const claim = async (key: string) => {
		if (taken.has(key)) return false
		taken.add(key)
		return true
	}
	const ran: string[] = []
	const work = {
		retryHeld: async () => void ran.push("retry"),
		adopt: async () => void ran.push("adopt"),
	}
	const at = Date.parse("2026-12-14T12:00:10Z")
	await talkTick({ ...work, claim, now: () => at })
	await talkTick({ ...work, claim, now: () => at + 20_000 })
	assert.deepEqual(ran, ["retry", "adopt"])
	await talkTick({ ...work, claim, now: () => at + 60_000 })
	assert.deepEqual(ran, ["retry", "adopt", "retry"])
	await talkTick({ ...work, claim, now: () => at + 3_600_000 })
	assert.deepEqual(ran, ["retry", "adopt", "retry", "retry", "adopt"])
})

test("a failed retry still lets the adoption run", async () => {
	const ran: string[] = []
	await assert.rejects(
		talkTick({
			claim: async () => true,
			now: () => 0,
			retryHeld: async () => {
				throw new Error("crate down")
			},
			adopt: async () => void ran.push("adopt"),
		}),
		/crate down/,
	)
	assert.deepEqual(ran, ["adopt"])
})
