import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { tropeIntro } = await import("../tropes/intro.ts")
const { listTrope, capUrls, lastmodsOf, sitemapXml } = await import("./sitemap.ts")

test("a trope page with any intro text stays off the sitemap, copied or our own, including short pages", async () => {
	const raw = "The original TV Tropes paragraph is long enough to show on both layouts."
	const copied = tropeIntro(raw)
	const own = tropeIntro(raw, "GoodWatch description.")
	const unexpected = async (): Promise<boolean> => assert.fail("unnecessary membership read")
	assert.equal(await listTrope(copied, copied, unexpected), false)
	assert.equal(await listTrope(copied, undefined, unexpected), false)
	// Our own intros wait for the SEO gate (December 18) before trope pages return to the sitemap.
	assert.equal(await listTrope(own, own, unexpected), false)
	assert.equal(await listTrope(own, undefined, unexpected), false)
	assert.equal(await listTrope(tropeIntro(""), undefined, unexpected), true)
	const late = tropeIntro("This page " + "x".repeat(950) + "\n\n" + raw)
	assert.equal(await listTrope(late, late, async () => true), false)
	assert.equal(await listTrope(late, late, async () => false), true)
})

test("four-segment paths leave the sitemap without displacing shorter pages", () => {
	const paths = [
		"/movies/tropes/final-girl/1980s",
		"/shows/genres/comedy/1990s",
		"/movies/moods/cozy/comedy",
		"/movies/countries/us/comedy",
		"/shows/tropes/groups/villains",
		"/movies/streaming/us/netflix",
		"/movies/streaming/us",
		"/movies/tropes/final-girl",
	]
	assert.deepEqual(
		capUrls(
			paths.map((path, i) => ({ path, weight: 100 - i })),
			2,
		),
		paths.slice(-2),
	)
})

test("a list under the limit keeps its order and drops repeats", () => {
	const urls = [
		{ path: "/movies/moods", weight: 1e9 },
		{ path: "/movies/moods/cozy", weight: 900 },
		{ path: "/movies/moods/cozy", weight: 900 },
	]
	assert.deepEqual(capUrls(urls, 10), ["/movies/moods", "/movies/moods/cozy"])
})

test("over the limit, indexes and the biggest pages stay", () => {
	const urls = [
		{ path: "/movies/moods/scary", weight: 30 },
		{ path: "/movies/moods", weight: 1e9 },
		{ path: "/movies/moods/cozy", weight: 900 },
	]
	assert.deepEqual(capUrls(urls, 2), ["/movies/moods", "/movies/moods/cozy"])
})

test("the XML escapes and lists absolute addresses", () => {
	const xml = sitemapXml(["/movies/moods/cozy", "/a&b"])
	assert.match(xml, /<loc>https:\/\/goodwatch\.app\/movies\/moods\/cozy<\/loc>/)
	assert.match(xml, /<loc>https:\/\/goodwatch\.app\/a&amp;b<\/loc>/)
	assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/)
})

test("each URL can carry its lastmod", () => {
	const xml = sitemapXml(
		["/movies/moods/cozy", "/movies/moods/dark"],
		undefined,
		new Map([["/movies/moods/cozy", "2026-12-05"]]),
	)
	assert.match(
		xml,
		/<loc>https:\/\/goodwatch\.app\/movies\/moods\/cozy<\/loc><lastmod>2026-12-05<\/lastmod><\/url>/,
	)
	assert.match(xml, /<loc>https:\/\/goodwatch\.app\/movies\/moods\/dark<\/loc><\/url>/)
})

test("a page keeps its lastmod while its print stays and moves when it changes", () => {
	const stored = { "/a": "h1 2026-12-05", "/b": "h2 2026-12-05", "/gone": "h3 2026-12-05" }
	const { dates, set } = lastmodsOf(
		new Map([
			["/a", "h1"],
			["/b", "h2-changed"],
			["/new", "h4"],
		]),
		stored,
		"2026-12-12",
	)
	assert.deepEqual(Object.fromEntries(dates), {
		"/a": "2026-12-05",
		"/b": "2026-12-12",
		"/new": "2026-12-12",
	})
	assert.deepEqual(set, { "/b": "h2-changed 2026-12-12", "/new": "h4 2026-12-12" })
})

test("without stored dates every page gets the build's day", () => {
	const { dates, set } = lastmodsOf(new Map([["/a", "h1"]]), {}, "2026-12-05")
	assert.equal(dates.get("/a"), "2026-12-05")
	assert.deepEqual(set, { "/a": "h1 2026-12-05" })
})
