/// <reference lib="es2021.weakref" />
// Loads two versions of a small title snapshot through the real loader and browses after each. The first version must
// be collectable afterwards: the caches in rows.server.ts are the only thing that used to keep it alive.
import assert from "node:assert/strict"
import { setImmediate as nextTurn, setTimeout as sleep } from "node:timers/promises"
import type { Ingredient } from "~/domain/browse/address"
import {
	CURRENT_KEY,
	MOVIE_BASE,
	chunkKey,
	encodeSnapshot,
} from "~/server/title-snapshot/format.server"
import { VALID_FINGERPRINT_KEYS } from "~/server/utils/fingerprint"

// The loader checks for a new version once a minute and waits a random time before a reload. Neither wait matters here.
const { setInterval: every, setTimeout: after } = globalThis
const shorten = (ms = 0) => (ms >= 1000 ? 5 : ms)
Object.assign(globalThis, {
	setInterval: (run: () => void, ms?: number) => every(run, shorten(ms)),
	setTimeout: (run: () => void, ms?: number) => after(run, shorten(ms)),
})
const collectGarbage = (globalThis as { gc?: () => void }).gc
assert.ok(collectGarbage, "run with --expose-gc")

const stored = new Map<string, Buffer>()
function publish(version: string) {
	const { manifest, chunks } = encodeSnapshot({
		version,
		keyOrder: VALID_FINGERPRINT_KEYS,
		rows: Array.from({ length: 200 }, (_, i) => ({
			pointId: MOVIE_BASE + i + 1,
			genres: [["Drama", "Comedy"][i % 2], "Crime"],
			releaseDay: 10_000 + i,
			votes: 5000,
			popularity: i,
			fingerprint: new Uint8Array(VALID_FINGERPRINT_KEYS.length).fill(i % 11),
			score: 70,
			origin: "US",
			hasPoster: true,
			hasBackdrop: true,
			adult: false,
			anime: false,
		})),
	})
	stored.clear()
	for (const [n, bytes] of chunks.entries()) stored.set(chunkKey(version, n), Buffer.from(bytes))
	stored.set(CURRENT_KEY, Buffer.from(JSON.stringify(manifest)))
}

const { configureTitleSnapshotReader, getTitleSnapshot, startTitleSnapshot } =
	await import("~/server/title-snapshot/index.server")
const { base, catalogOf, countOf, meanCached, rowsOf } = await import("./rows.server")

async function loaded(version: string) {
	for (let i = 0; i < 1000 && getTitleSnapshot()?.version !== version; i++) await sleep(5)
	assert.equal(getTitleSnapshot()?.version, version)
}
function browse(): WeakRef<object> {
	const b = base("movie")
	const catalog = catalogOf((key) => key)
	assert.ok(b && catalog)
	const parts: Ingredient[] = [
		{ family: "genre", slug: "drama" },
		{ family: "genre", slug: "crime" },
	]
	assert.equal(countOf(b, catalog, parts, "us"), 100)
	const rows = rowsOf(b, catalog, parts, "us")
	assert.equal(rows.length, 100)
	meanCached(b, "drama+crime", rows)
	return new WeakRef(b.snap)
}

publish("first")
configureTitleSnapshotReader({
	get: async (key) => stored.get(key)?.toString() ?? null,
	getBuffer: async (key) => stored.get(key) ?? null,
})
startTitleSnapshot()
await loaded("first")
const first = browse()
publish("second")
await loaded("second")
const second = browse()
for (let i = 0; i < 10 && first.deref(); i++) {
	await nextTurn()
	collectGarbage()
}
assert.ok(second.deref(), "the current snapshot stays")
assert.equal(first.deref(), undefined, "a replaced snapshot is let go")
console.log("old snapshots released")
process.exit(0)
