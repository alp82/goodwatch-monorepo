import assert from "node:assert/strict"
import { test } from "node:test"
import "../title-filter/test-alias.ts"

const { placeUrls } = await import("./sitemap-places.ts")

// Places of one family with their well-known title counts; Places answers only what placeUrls asks.
const atlas = (counts: Record<string, number>) =>
	({
		members: (family: string, min = 24) =>
			family === "mood"
				? Object.entries(counts)
						.filter(([, n]) => n >= min)
						.map(([slug]) => ({ slug }))
				: [],
		count: (parts: { slug: string }[]) => counts[parts[0].slug] ?? 0,
		memberKeys: () => [],
	}) as unknown as Parameters<typeof placeUrls>[0]

const listed = async (counts: Record<string, number>, before: string[] = []) =>
	(await placeUrls(atlas(counts), "movie", new Set(before)))
		.map((url) => url.path)
		.filter((path) => path.startsWith("/movies/moods/"))

test("a place joins the sitemap at 24 well-known titles and a listed one stays down to 20", async () => {
	assert.deepEqual(await listed({ cozy: 24, dark: 22 }), ["/movies/moods/cozy"])
	assert.deepEqual(await listed({ cozy: 24, dark: 22 }, ["/movies/moods/dark"]), [
		"/movies/moods/cozy",
		"/movies/moods/dark",
	])
	assert.deepEqual(await listed({ cozy: 19 }, ["/movies/moods/cozy"]), [])
})

test("no trope page is listed, the trope index neither", async () => {
	const paths = (await placeUrls(atlas({ cozy: 30 }), "movie", new Set())).map((url) => url.path)
	assert.ok(paths.includes("/movies/moods"))
	assert.ok(!paths.some((path) => path.includes("/tropes")))
})
