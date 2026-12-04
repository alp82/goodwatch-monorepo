import { test } from "node:test"
import assert from "node:assert/strict"
import { createPublicFilterCache } from "./filter-result.server.ts"

test("coalesces public misses, isolates members, bounds bytes and never caches failures", async () => {
	const cache = createPublicFilterCache({ admit: () => () => {}, maxBytes: 200, maxEntries: 2 })
	let calls = 0
	const compute = async () => {
		calls++
		return { ids: [1, 2] }
	}
	const values = await Promise.all(
		Array.from({ length: 50 }, () => cache.run("anon;US;en", compute)),
	)
	assert.equal(calls, 1)
	assert.equal(values.length, 50)
	await cache.run(null, compute)
	await cache.run(null, compute)
	assert.equal(calls, 3)
	await cache.run("anon;DE;de", compute)
	await cache.run("anon;FR;fr", compute)
	assert.equal(cache.stats().entries, 2)
	await assert.rejects(
		cache.run("error", async () => {
			throw Error("offline")
		}),
	)
	assert.equal(cache.stats().flights, 0)
})
test("expired public data coalesces, serves bounded stale only and cold flights cap at four", async () => {
	let now = 0
	const cache = createPublicFilterCache({ admit: () => () => {}, now: () => now })
	await cache.run("warm", async () => 1)
	now = 61_000
	let finish!: (n: number) => void
	const pending = cache.run(
		"warm",
		() =>
			new Promise<number>((resolve) => {
				finish = resolve
			}),
	)
	await Promise.resolve()
	assert.equal(await cache.run("warm", async () => 3), 1)
	finish(2)
	assert.equal(await pending, 1)
	await new Promise(setImmediate)
	assert.equal(await cache.run("warm", async () => 3), 2)
	const releases: Array<() => void> = []
	const flights = Array.from({ length: 4 }, (_, i) =>
		cache.run(String(i), () => new Promise<void>((resolve) => releases.push(resolve))),
	)
	await Promise.resolve()
	await assert.rejects(cache.run("fifth", async () => 5))
	releases.forEach((r) => r())
	await Promise.all(flights)
})

test("coalesced waiter count, time and abort are bounded without releasing ongoing compute", async () => {
	let active = 0,
		finish!: (value: number) => void
	const cache = createPublicFilterCache({
		maxWaiters: 2,
		waitMs: 15,
		admit: () => {
			active++
			return () => {
				active--
			}
		},
	})
	const controller = new AbortController()
	const first = cache.run(
		"slow",
		() =>
			new Promise<number>((resolve) => {
				finish = resolve
			}),
		controller.signal,
	)
	const second = cache.run("slow", async () => 2)
	await assert.rejects(cache.run("slow", async () => 3))
	controller.abort()
	await assert.rejects(first)
	assert.equal(active, 1)
	await assert.rejects(second)
	assert.equal(cache.stats().waiters, 0)
	assert.equal(active, 1)
	finish(1)
	await new Promise(setImmediate)
	assert.equal(active, 0)
})
