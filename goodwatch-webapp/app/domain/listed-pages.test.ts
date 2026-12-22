import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import "../server/title-filter/test-alias.ts"

const { LANDING_PATHS, PINNED_TITLE_PATHS, isListedLanding, listedTitlePaths, sitemapPaths } =
	await import("./listed-pages.ts")
const { buildMeta } = await import("../utils/meta.ts")

const SITE = "https://goodwatch.app"
const SITEMAPS = join(import.meta.dirname, "../../public/sitemaps")
const read = (name: string) => readFileSync(join(SITEMAPS, name), "utf8")
const CONTENT = join(import.meta.dirname, "../content")
const cohort = (name: string) => readFileSync(join(CONTENT, name), "utf8")
// What server/listed-pages.server.ts bundles.
const listedTitles = listedTitlePaths(
	cohort("title-cohort-movies.xml"),
	cohort("title-cohort-shows.xml"),
)

const robots = (url: string, listed?: boolean) =>
	(
		buildMeta({ pageMeta: { title: "", description: "", url, image: "", alt: "" }, listed }) as {
			name?: string
			content?: string
		}[]
	).find((tag) => tag.name === "robots")?.content

/** What a title page says: its loader asks the cohort files (server/listed-pages.server.ts). */
const titleRobots = (path: string) => robots(SITE + path, listedTitles.has(path))

test("every title of the frozen cohort is indexed, though no sitemap lists it", () => {
	const titles = [
		...sitemapPaths(cohort("title-cohort-movies.xml")),
		...sitemapPaths(cohort("title-cohort-shows.xml")),
	]
	assert.equal(titles.length, 1000)
	assert.match(titles[0], /^\/movie\/\d+-/)
	for (const path of titles) assert.equal(titleRobots(path), "index, follow", path)
})

test("a title outside the cohort is noindex, follow", () => {
	assert.equal(titleRobots("/movie/1-not-a-listed-title"), "noindex, follow")
	assert.equal(titleRobots("/show/2-not-a-listed-show"), "noindex, follow")
})

test("person pages and trope pages are noindex, follow", () => {
	// Neither is in the sitemap, so neither page passes `listed` (routes/person.$personKey.tsx,
	// server/browse/tropes-route.server.ts): the canonical address alone decides.
	assert.equal(robots(`${SITE}/person/287-brad-pitt`), "noindex, follow")
	assert.equal(robots(`${SITE}/movies/tropes/final-girl`), "noindex, follow")
	assert.equal(robots(`${SITE}/movies/tropes`), "noindex, follow")
	assert.equal(robots(`${SITE}/people?page=2`), "noindex, follow")
})

test("the five-page test titles are in the cohort files and indexed whatever they say", () => {
	assert.equal(PINNED_TITLE_PATHS.size, 10)
	const committed = new Set([
		...sitemapPaths(cohort("title-cohort-movies.xml")),
		...sitemapPaths(cohort("title-cohort-shows.xml")),
	])
	for (const path of PINNED_TITLE_PATHS) {
		assert.ok(committed.has(path), path)
		assert.equal(titleRobots(path), "index, follow", path)
	}
	const empty = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>'
	assert.deepEqual(listedTitlePaths(empty, empty), PINNED_TITLE_PATHS)
})

test("the sitemap lists the static and Browse files only, and every static URL is indexed", () => {
	const index = sitemapPaths(read("sitemap.xml"))
	assert.deepEqual(index, ["/sitemaps/sitemap_static.xml", "/sitemaps/sitemap_browse.xml"])
	const statics = sitemapPaths(read("sitemap_static.xml"))
	// Blog pages ask the bundled static file itself (server/listed-pages.server.ts, isListedStatic).
	const blog = new Set(statics.filter((path) => path === "/blog" || path.startsWith("/blog/")))
	for (const path of statics)
		assert.equal(robots(SITE + path, blog.has(path) || undefined), "index, follow", path)
	// The landing set is the static file without the blog: no page is indexed that the file lacks.
	assert.deepEqual(new Set(statics.filter((path) => !blog.has(path))), LANDING_PATHS)
	assert.equal(LANDING_PATHS.size, 16)
	// Owner decision Q158: these left the sitemap and say noindex, follow.
	for (const path of ["/people", "/disclaimer", "/privacy", "/support", "/discord"])
		assert.equal(robots(SITE + path), "noindex, follow", path)
	assert.equal(robots(`${SITE}/community`), "index, follow")
})

test("a landing page is listed by its exact canonical address", () => {
	assert.equal(isListedLanding(`${SITE}/`), true)
	assert.equal(isListedLanding(SITE), true)
	assert.equal(isListedLanding(`${SITE}/discover`), true)
	assert.equal(isListedLanding(`${SITE}/discover?q=dune`), false)
	assert.equal(isListedLanding(`${SITE}/terms`), false)
	assert.equal(isListedLanding("https://example.com/"), false)
})

test("sitemap paths come out unescaped and in file order", () => {
	const xml = `<urlset><url><loc>${SITE}/movies/moods/cozy</loc></url><url><loc> ${SITE}/a?x=1&amp;y=2 </loc></url><url><loc>https://example.com/x</loc></url></urlset>`
	assert.deepEqual(sitemapPaths(xml), ["/movies/moods/cozy", "/a?x=1&y=2"])
})
