import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import { setImmediate, setTimeout } from "node:timers/promises"
import { gunzipSync, gzipSync } from "node:zlib"
import "../../title-filter/test-alias.ts"
import { pageDirectoryHash } from "./page-directory.ts"

const { CURRENT_KEY, tropeIndexLoader } = await import("./artifact.server.ts")
const { PAGES_FILE, pageManifest } = await import("./page-manifest.ts")

function fixture({
	built = "2026-11-30",
	pageIds = ["ChekhovsGun"],
}: { built?: string; pageIds?: string[] } = {}) {
	const keys = new Map<string, Buffer>()
	const errors: unknown[] = []
	let clock = 0
	let pointerReads = 0
	let chunkReads = 0
	let fallbackReads = 0
	let holdPointer: Promise<void> | undefined
	let holdChunk: Promise<void> | undefined
	const redis = {
		async get(key: string) {
			assert.equal(key, CURRENT_KEY)
			pointerReads++
			await holdPointer
			return keys.get(key)?.toString() ?? null
		},
		async getBuffer(key: string) {
			chunkReads++
			await holdChunk
			return keys.get(key) ?? null
		},
	}
	const loader = tropeIndexLoader({
		redis: () => redis,
		fallback: async () => {
			fallbackReads++
			return { value: "shipped", built }
		},
		pageIds: async () => pageIds,
		prepare: async (index) => index.header.built,
		onError: (error) => errors.push(error),
		now: () => clock,
	})

	function publish(
		n: number,
		overrides: Record<string, unknown> = {},
		version = 1,
		ids = ["ChekhovsGun"],
	) {
		const stamp = `2026-12-0${n}`
		const file = gzipSync(
			[
				{
					format: "goodwatch-trope-index",
					version,
					built: stamp,
					scores: [],
					usual: [[], [], []],
					titles: 1,
					tropes: ids.length,
				},
				[1000000000603, "The Matrix", 1999, "/a.jpg", 1],
				...ids.map((id) => ({ id, known: [1, 0], bent: 0, titles: [0] })),
			]
				.map((line) => JSON.stringify(line))
				.join("\n"),
		)
		const id = String(n).repeat(32)
		const key = `trope-index:artifact:${id}:0`
		keys.set(key, file)
		keys.set(
			CURRENT_KEY,
			Buffer.from(
				JSON.stringify({
					format: 1,
					version: id,
					chunks: 1,
					bytes: file.length,
					sha256: createHash("sha256").update(file).digest("hex"),
					titles: 1,
					tropes: ids.length,
					built: stamp,
					directory: pageDirectoryHash(pageIds),
					...overrides,
				}),
			),
		)
		return key
	}
	return {
		keys,
		get: loader.get,
		publish,
		errors,
		tick: (ms = 60_000) => {
			clock += ms
		},
		holdPointer: (promise: Promise<void>) => {
			holdPointer = promise
		},
		holdChunk: (promise: Promise<void>) => {
			holdChunk = promise
		},
		reads: () => ({ pointerReads, chunkReads, fallbackReads }),
	}
}

function deferred() {
	let resolve!: () => void
	const promise = new Promise<void>((done) => {
		resolve = done
	})
	return { promise, resolve }
}

async function until<T>(get: () => T | Promise<T>, want: T) {
	for (let i = 0; i < 50; i++) {
		if ((await get()) === want) return
		await setTimeout(2)
	}
	assert.equal(await get(), want)
}

test("serves the shipped file while the first Redis pointer and chunks are blocked", async () => {
	const f = fixture()
	f.publish(1)
	const pointer = deferred()
	const chunk = deferred()
	f.holdPointer(pointer.promise)
	f.holdChunk(chunk.promise)
	assert.deepEqual(await Promise.all([f.get(), f.get()]), ["shipped", "shipped"])
	await until(() => f.reads().pointerReads, 1)
	assert.deepEqual(f.reads(), { pointerReads: 1, chunkReads: 0, fallbackReads: 1 })
	pointer.resolve()
	await until(() => f.reads().chunkReads, 1)
	assert.equal(await f.get(), "shipped")
	chunk.resolve()
	await until(f.get, "2026-12-01")
	f.tick(59_999)
	assert.equal(await f.get(), "2026-12-01")
	await setImmediate()
	assert.equal(f.reads().pointerReads, 1)
	f.tick(1)
	assert.equal(await f.get(), "2026-12-01")
	await until(() => f.reads().pointerReads, 2)
	assert.deepEqual(f.reads(), { pointerReads: 2, chunkReads: 1, fallbackReads: 1 })
})

test("keeps serving the current index while a new version is prepared", async () => {
	const f = fixture()
	f.publish(1)
	await until(f.get, "2026-12-01")
	f.publish(2)
	const chunk = deferred()
	f.holdChunk(chunk.promise)
	f.tick()
	assert.equal(await f.get(), "2026-12-01")
	await until(() => f.reads().chunkReads, 2)
	assert.equal(await f.get(), "2026-12-01")
	chunk.resolve()
	await until(f.get, "2026-12-02")
})

test("serves the shipped index when Redis has no publication and swaps when one arrives", async () => {
	const f = fixture()
	assert.equal(await f.get(), "shipped")
	await until(() => f.reads().pointerReads, 1)
	await setImmediate()
	f.publish(1)
	f.tick()
	assert.equal(await f.get(), "shipped")
	await until(f.get, "2026-12-01")
	assert.deepEqual(f.errors, [])
})

test("a stale artifact never displaces a newer shipped file, even with full coverage", async () => {
	const f = fixture({ built: "2026-12-02" })
	f.publish(1)
	assert.equal(await f.get(), "shipped")
	await until(() => f.reads().pointerReads, 1)
	await setImmediate()
	assert.equal(f.reads().chunkReads, 0)
	f.publish(2)
	f.tick()
	await until(f.get, "2026-12-02")
})

test("a version that failed is tried again later, so a timeout doesn't last until the next one", async () => {
	const f = fixture()
	f.publish(1)
	await until(f.get, "2026-12-01")
	const missing = f.publish(2)
	const chunk = f.keys.get(missing)!
	f.keys.delete(missing)
	f.tick()
	assert.equal(await f.get(), "2026-12-01")
	await until(() => f.errors.length, 1)
	f.keys.set(missing, chunk)
	f.tick(15 * 60_000)
	assert.equal(await f.get(), "2026-12-01")
	await until(f.get, "2026-12-02")
})

test("a different directory must cover every deployed page before it can replace the shipped file", async () => {
	const f = fixture({ pageIds: ["ChekhovsGun", "AddedPage"] })
	const directory = pageDirectoryHash(["ChekhovsGun"])
	f.publish(1, { directory })
	assert.equal(await f.get(), "shipped")
	await until(() => f.errors.length, 1)
	assert.match(String(f.errors[0]), /does not cover/)
	f.publish(2, { directory }, 1, ["ChekhovsGun", "AddedPage"])
	f.tick()
	await until(f.get, "2026-12-02")
})

test("a matching directory allows pages with no well-known titles to lack records", async () => {
	const f = fixture({ pageIds: ["ChekhovsGun", "UnratedPage"] })
	f.publish(1)
	await until(f.get, "2026-12-01")
})

test("a failed Redis version is fetched once while the current index continues to serve", async () => {
	const f = fixture()
	f.publish(1)
	await until(f.get, "2026-12-01")
	const missing = f.publish(2)
	const goodChunk = f.keys.get(missing)!
	f.keys.delete(missing)
	f.tick()
	assert.equal(await f.get(), "2026-12-01")
	await until(() => f.errors.length, 1)
	f.keys.set(missing, goodChunk)
	for (let i = 0; i < 3; i++) {
		f.tick()
		assert.equal(await f.get(), "2026-12-01")
		await setImmediate()
	}
	assert.deepEqual(f.reads(), { pointerReads: 5, chunkReads: 2, fallbackReads: 1 })
	assert.equal(f.errors.length, 1)
	f.publish(3)
	f.tick()
	await until(f.get, "2026-12-03")
})

test("an invalid pointer or artifact leaves the shipped index available", async () => {
	for (const bad of [
		(f: ReturnType<typeof fixture>) => {
			f.keys.set(CURRENT_KEY, Buffer.from("not JSON"))
		},
		(f: ReturnType<typeof fixture>) => f.keys.delete(f.publish(2)),
		(f: ReturnType<typeof fixture>) => f.publish(2, { sha256: "f".repeat(64) }),
		(f: ReturnType<typeof fixture>) => f.publish(2, { tropes: 2 }),
		(f: ReturnType<typeof fixture>) => f.publish(2, { built: "2026-12-03" }),
		(f: ReturnType<typeof fixture>) => f.publish(2, { built: "2026-11-31" }),
		(f: ReturnType<typeof fixture>) => f.publish(2, {}, 2),
	]) {
		const f = fixture()
		bad(f)
		assert.equal(await f.get(), "shipped")
		await until(() => f.errors.length, 1)
		assert.equal(await f.get(), "shipped")
	}
})

test("the deployment page manifest uses the app directory and shipped counts", async () => {
	const manifest = await pageManifest()
	assert.ok(manifest.ids.includes("ChekhovsGun"))
	assert.ok(manifest.ids.includes("AllergicToEvil"))
	assert.ok(manifest.ids.length >= manifest.baseline.tropes)
	assert.equal(manifest.directory, pageDirectoryHash([...manifest.ids].reverse()))
	assert.equal(manifest.entities.ldquo, "“")
	assert.equal(manifest.version, 1)
})

test("the Windmill job's generated page list is the app's current one", async () => {
	const blob = [...(await readFile(PAGES_FILE, "utf8")).matchAll(/^ {4}"([^"]+)"$/gm)]
		.map((m) => m[1])
		.join("")
	const stored = JSON.parse(gunzipSync(Buffer.from(blob, "base64")).toString("utf8"))
	assert.deepEqual(stored, await pageManifest())
})
