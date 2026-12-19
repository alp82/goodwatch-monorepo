// Bundle only the path resolver; service readers are discarded and never contact live data.
import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"
import { build } from "esbuild"

const app = path.resolve("app")
const result = await build({
	stdin: {
		contents: 'export { canonicalOgPath } from "./server/og-image/content.server.ts"',
		resolveDir: app,
	},
	bundle: true,
	write: false,
	platform: "node",
	format: "esm",
	alias: { "~": app },
	logOverride: { "import-is-undefined": "silent" },
	plugins: [
		{
			name: "no-service-readers",
			setup(builder) {
				builder.onResolve({ filter: /^~\// }, (args) => {
					if (
						[
							"~/ui/og-image/copy",
							"~/ui/og-image/profile-card-model",
							"~/server/og-image/awards-content.server",
							"~/domain/award-pages",
							"~/server/og-image/blog-content.server",
							"~/server/blog/posts.server",
							"~/content/blog/posts.json",
							"~/utils/blog-posts",
							"~/domain/taste-invite",
							"~/server/taste/member-match-formula.ts",
							"~/domain/profile.ts",
							"~/domain/taste-rules.ts",
							"~/domain/profile-taste.ts",
						].includes(args.path)
					)
						return
					return { path: args.path, namespace: "fixture" }
				})
				builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
					contents:
						args.path === "~/ui/explore/main-nav"
							? "export const mainHierarchy = {}; export const mainNavigation = {};"
							: "",
				}))
			},
		},
	],
})
const { canonicalOgPath } = await import(
	`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
)

test("old and new map and wishlist image addresses keep their cards", () => {
	for (const address of ["/explorer", "/map"]) assert.equal(canonicalOgPath(address), "/map")
	for (const address of ["/u/Ana/wishlist", "/u/Ana/want"])
		assert.equal(canonicalOgPath(address), "/u/ana/wishlist")
	assert.equal(canonicalOgPath("/watch/shows"), "/watch/shows")
})

test("a recap's address and teaser address have their own cards; other years and paths don't", () => {
	assert.equal(canonicalOgPath("/u/Ana/recap/2026"), "/u/ana/recap/2026")
	assert.equal(canonicalOgPath("/u/Ana/recap/2026/teaser"), "/u/ana/recap/2026/teaser")
	assert.equal(canonicalOgPath("/u/ana/recap/26"), null)
	assert.equal(canonicalOgPath("/u/ana/recap/26/teaser"), null)
	assert.equal(canonicalOgPath("/u/ana/recap/2026/x"), null)
	assert.equal(canonicalOgPath("/u/ana/recap/2026/teaser/extra"), null)
})

// Movies go through canonicalTitleId, which this bundle leaves out: shows only.
test("a title's sub-pages have their own cards", () => {
	assert.equal(canonicalOgPath("/show/95396-severance/tropes"), "/show/95396/tropes")
	assert.equal(canonicalOgPath("/show/95396/fingerprint"), "/show/95396/fingerprint")
	assert.equal(canonicalOgPath("/show/95396/at-a-glance"), "/show/95396/at-a-glance")
	assert.equal(canonicalOgPath("/show/95396/cast"), null)
})

test("each kind of awards page has its own card path", () => {
	const paths: [string, string | null][] = [
		["/awards", "/awards"],
		["/AWARDS", "/awards"],
		["/awards/", "/awards"],
		["/awards/oscars", "/awards/oscars"],
		["/Awards/cesars/2026", "/awards/cesars/2026"],
		["/awards/oscars/1973", "/awards/oscars/1973"],
		["/awards/bafta/category/best-film", "/awards/bafta/category/best-film"],
		[
			"/awards/emmys/CATEGORY/outstanding-drama-series",
			"/awards/emmys/category/outstanding-drama-series",
		],
	]
	for (const [address, expected] of paths) assert.equal(canonicalOgPath(address), expected, address)
})

test("awards addresses without a page have no card", () => {
	for (const address of [
		"/awards/nope",
		"/awards/Oscars",
		"/awards/oscars/26",
		"/awards/oscars/category",
		"/awards/oscars/2026/best-picture",
		"/awards/oscars/category/best-picture/2026",
		`/awards/oscars/category/${"a".repeat(121)}`,
	])
		assert.equal(canonicalOgPath(address), null, address)
})

test("each blog post has its own card path; an address without a post has none", async () => {
	const { default: posts } = await import("../../content/blog/posts.json", {
		with: { type: "json" },
	})
	assert.ok(posts.length > 0)
	for (const { slug } of posts) {
		assert.equal(canonicalOgPath(`/blog/${slug}`), `/blog/${slug}`)
		assert.equal(canonicalOgPath(`/blog/${slug}/`), `/blog/${slug}`)
		assert.equal(canonicalOgPath(`/blog/${slug}/more`), null)
	}
	assert.equal(canonicalOgPath("/blog"), "/blog")
	for (const address of ["/blog/no-such-post", "/blog/rss.xml"])
		assert.equal(canonicalOgPath(address), null, address)
})

test("Hot on socials and its old address share one card", () => {
	assert.equal(canonicalOgPath("/hot"), "/hot")
	assert.equal(canonicalOgPath("/hot-on-socials"), "/hot")
})

test("By your tropes and its old address share one card", () => {
	for (const address of ["/watch/for-you/tropes", "/watch/for-you/tropes/", "/for-you/tropes"])
		assert.equal(canonicalOgPath(address), "/watch/for-you/tropes", address)
	assert.equal(canonicalOgPath("/watch/for-you"), "/watch/for-you")
	assert.equal(canonicalOgPath("/for-you"), "/watch/for-you")
})

test("the taste invitation's picture has an address for two distinct groups only", () => {
	assert.equal(canonicalOgPath("/u/Ana/stats/sides/2-4"), "/u/ana/stats/sides/2-4")
	assert.equal(canonicalOgPath("/u/ana/taste/sides/1-3"), "/u/ana/stats/sides/1-3")
	for (const bad of [
		"/u/ana/stats/sides/2-2",
		"/u/ana/stats/sides/9-1",
		"/u/ana/stats/everyone/1-2",
		"/u/ana/seen/sides/1-2",
	])
		assert.equal(canonicalOgPath(bad), null, bad)
	assert.equal(canonicalOgPath("/u/ana/stats/sides"), "/u/ana/stats/sides")
})

test("the Community Overview, Activity and Find each keep their own card; other Community pages share the home card", () => {
	for (const page of ["/community", "/community/activity", "/community/find"]) {
		assert.equal(canonicalOgPath(page), page)
		assert.equal(canonicalOgPath(`${page}/`), page)
	}
	for (const address of [
		"/community/leaderboards",
		"/community/find/extra",
		"/community/activity/x",
	])
		assert.equal(canonicalOgPath(address), "/", address)
})
