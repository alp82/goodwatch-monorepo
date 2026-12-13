import test from "node:test"
import assert from "node:assert/strict"
import {
	FAILED_BACKOFF_SECONDS,
	FRESH_MS,
	LOCK_KEY,
	RETRY_MS,
	STORE_KEY,
	type CountsStore,
	type TropeCatalog,
	tropeCountsCache,
} from "./trope-counts.ts"

/** An in-memory stand-in for the shared Valkey: GET, SET with EX and NX, DEL. Never production. */
function fakeStore(now: () => number) {
	const data = new Map<string, { value: string; until: number }>()
	const live = (key: string) => {
		const e = data.get(key)
		if (e && e.until <= now()) data.delete(key)
		return data.get(key)
	}
	const store: CountsStore & { data: typeof data; sets: string[] } = {
		data,
		sets: [],
		async get(key) {
			return live(key)?.value ?? null
		},
		async set(key, value, ...args) {
			const ex = args.indexOf("EX")
			const seconds = ex >= 0 ? Number(args[ex + 1]) : 1e9
			if (args.includes("NX") && live(key)) return null
			data.set(key, { value, until: now() + seconds * 1000 })
			store.sets.push(key)
			return "OK"
		},
		async del(key) {
			return data.delete(key) ? 1 : 0
		},
	}
	return store
}

function deferred<T>() {
	let resolve!: (v: T) => void
	let reject!: (e: unknown) => void
	const promise = new Promise<T>((a, b) => {
		resolve = a
		reject = b
	})
	return { promise, resolve, reject }
}

const counts: TropeCatalog = { titles: 1000, byTrope: { "The Oner": 10, Foreshadowing: 300 } }
const settle = () => new Promise((r) => setImmediate(r))

function setup(read: () => Promise<TropeCatalog>, start = 1_000_000) {
	let t = start
	const now = () => t
	const store = fakeStore(now)
	const reports: unknown[] = []
	const cache = tropeCountsCache({ store: () => store, read, now, report: (e) => reports.push(e) })
	return { cache, store, reports, advance: (ms: number) => (t += ms), now }
}

test("a cold fleet never waits: the first ask gets nothing, one process counts in the background and shares it", async () => {
	const run = deferred<TropeCatalog>()
	let reads = 0
	const { cache, store } = setup(() => {
		reads++
		return run.promise
	})
	assert.equal(await cache.counts(), null)
	assert.equal(await cache.counts(), null)
	await settle()
	assert.equal(reads, 1, "one count in flight, however many recaps ask")
	assert.ok(store.data.has(LOCK_KEY), "the lock tells other processes someone is counting")
	run.resolve(counts)
	await settle()
	await settle()
	const got = await cache.counts()
	assert.equal(got?.byTrope["The Oner"], 10)
	assert.equal(got?.titles, 1000)
	assert.ok(store.data.has(STORE_KEY), "the counts are shared")
	assert.ok(!store.data.has(LOCK_KEY), "the lock is released")
})

test("while another process holds the lock, nobody else counts; its result is picked up once stored", async () => {
	let reads = 0
	const { cache, store, advance, now } = setup(async () => {
		reads++
		return counts
	})
	await store.set(LOCK_KEY, "other", "EX", 300, "NX")
	assert.equal(await cache.counts(), null)
	await settle()
	assert.equal(reads, 0)
	// The other process finishes and stores; after the retry gap this process reads it.
	await store.set(STORE_KEY, JSON.stringify({ v: 1, at: now(), ...counts }), "EX", 3600)
	advance(RETRY_MS)
	assert.equal((await cache.counts())?.titles, 1000)
	assert.equal(reads, 0)
})

test("fresh shared counts are used as they are: no lock, no count", async () => {
	let reads = 0
	const { cache, store, now } = setup(async () => {
		reads++
		return counts
	})
	await store.set(STORE_KEY, JSON.stringify({ v: 1, at: now() - 1000, ...counts }), "EX", 3600)
	store.sets.length = 0
	assert.equal((await cache.counts())?.byTrope.Foreshadowing, 300)
	await settle()
	assert.equal(reads, 0)
	assert.deepEqual(store.sets, [])
})

test("stale counts are served at once while one process refreshes them", async () => {
	const run = deferred<TropeCatalog>()
	let reads = 0
	const { cache, store, now } = setup(() => {
		reads++
		return run.promise
	})
	await store.set(
		STORE_KEY,
		JSON.stringify({ v: 1, at: now() - FRESH_MS - 1, ...counts }),
		"EX",
		3600,
	)
	assert.equal((await cache.counts())?.titles, 1000, "the stale counts, not a wait")
	await settle()
	assert.equal(reads, 1)
	run.resolve({ titles: 2000, byTrope: { "The Oner": 12 } })
	await settle()
	await settle()
	assert.equal((await cache.counts())?.titles, 2000)
})

test("a failed count holds the whole fleet off for the backoff, then one process tries again", async () => {
	// A count past its statement deadline may still run in Crate: nobody starts another for a while.
	let reads = 0
	let fail = true
	const { cache, store, reports, advance, now } = setup(async () => {
		reads++
		if (fail) throw new Error("Crate timeout")
		return counts
	})
	const other = tropeCountsCache({
		store: () => store,
		read: async () => {
			reads++
			return counts
		},
		now,
		report: () => {},
	})
	assert.equal(await cache.counts(), null)
	await settle()
	await settle()
	assert.equal(reads, 1)
	assert.equal(reports.length, 1)
	assert.ok(store.data.has(LOCK_KEY), "the lock stays for the backoff")
	// Past this process's retry gap, but within the backoff: neither process counts.
	advance(RETRY_MS)
	assert.equal(await cache.counts(), null)
	assert.equal(await other.counts(), null)
	await settle()
	await settle()
	assert.equal(reads, 1)
	fail = false
	advance(FAILED_BACKOFF_SECONDS * 1000)
	// An instant fake count may finish before this ask returns; a real one takes a minute.
	await cache.counts()
	await settle()
	await settle()
	assert.equal(reads, 2)
	assert.equal((await cache.counts())?.titles, 1000)
	assert.ok(!store.data.has(LOCK_KEY), "a good count releases the lock")
})

test("without a shared store (a local run) the counts stay in the process and still never block", async () => {
	const run = deferred<TropeCatalog>()
	const cache = tropeCountsCache({
		store: () => null,
		read: () => run.promise,
		now: () => 5,
		report: () => {},
	})
	assert.equal(await cache.counts(), null)
	run.resolve(counts)
	await settle()
	assert.equal((await cache.counts())?.titles, 1000)
})
