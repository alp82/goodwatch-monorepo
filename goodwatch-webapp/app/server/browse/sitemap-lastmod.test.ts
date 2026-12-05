import assert from "node:assert/strict"
import { test } from "node:test"
import "../title-filter/test-alias.ts"

const {
	BROWSE_LASTMOD_KEY,
	BROWSE_XML_KEY,
	browseLastmods,
	readSharedSitemap,
	storeSharedSitemap,
} = await import("./sitemap-lastmod.server.ts")

function memoryStore(initial: Record<string, string> = {}) {
	const data: Record<string, string> = { ...initial }
	const writes: Record<string, string>[] = []
	return {
		data,
		writes,
		async hgetall(key: string) {
			assert.equal(key, BROWSE_LASTMOD_KEY)
			return { ...data }
		},
		async hset(key: string, values: Record<string, string>) {
			assert.equal(key, BROWSE_LASTMOD_KEY)
			writes.push(values)
			Object.assign(data, values)
			return Object.keys(values).length
		},
	}
}

const prints = new Map([
	["/movies/moods/cozy", "120|movie:1,movie:2"],
	["/movies/moods", "cozy:120"],
])
const paths = ["/movies/moods", "/movies/moods/cozy"]

test("the first build dates every page with its day; an unchanged page keeps it", async () => {
	const store = memoryStore()
	const first = await browseLastmods(paths, prints, true, store, "2026-12-05")
	assert.deepEqual(Object.fromEntries(first), {
		"/movies/moods": "2026-12-05",
		"/movies/moods/cozy": "2026-12-05",
	})
	const again = await browseLastmods(paths, prints, true, store, "2026-12-12")
	assert.deepEqual(Object.fromEntries(again), Object.fromEntries(first))
	assert.equal(store.writes.length, 1)
})

test("a changed page gets the build's day, the others keep theirs", async () => {
	const store = memoryStore()
	await browseLastmods(paths, prints, true, store, "2026-12-05")
	const changed = new Map(prints).set("/movies/moods/cozy", "121|movie:1,movie:3")
	const dates = await browseLastmods(paths, changed, true, store, "2026-12-12")
	assert.equal(dates.get("/movies/moods/cozy"), "2026-12-12")
	assert.equal(dates.get("/movies/moods"), "2026-12-05")
})

test("an incomplete build reads the days but stores nothing", async () => {
	const store = memoryStore()
	const dates = await browseLastmods(paths, prints, false, store, "2026-12-05")
	assert.equal(dates.get("/movies/moods"), "2026-12-05")
	assert.deepEqual(store.data, {})
})

test("without Valkey the build fails, so the sitemap goes out undated and is built again", async () => {
	await assert.rejects(browseLastmods(paths, prints, true, null, "2026-12-05"))
})

test("an empty print still dates its page", async () => {
	const dates = await browseLastmods(
		["/movies/decades"],
		new Map([["/movies/decades", ""]]),
		true,
		memoryStore(),
		"2026-12-05",
	)
	assert.equal(dates.get("/movies/decades"), "2026-12-05")
})

test("a complete sitemap is stored for a week and read back by a new process", async () => {
	const kept = new Map<string, string>()
	const store = {
		async get(key: string) {
			return kept.get(key) ?? null
		},
		async set(key: string, value: string, mode: "EX", seconds: number) {
			assert.equal(key, BROWSE_XML_KEY)
			assert.equal(mode, "EX")
			assert.equal(seconds, 7 * 24 * 3600)
			kept.set(key, value)
			return "OK"
		},
	}
	assert.equal(await readSharedSitemap(store), null)
	await storeSharedSitemap("<urlset/>", store)
	assert.equal(await readSharedSitemap(store), "<urlset/>")
	assert.equal(await readSharedSitemap(null), null)
})
