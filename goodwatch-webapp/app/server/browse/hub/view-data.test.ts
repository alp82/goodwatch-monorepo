import assert from "node:assert/strict"
import test from "node:test"
import { compactHub } from "./view-data.ts"

test("hub previews keep three available posters in order and leave ranking links intact", () => {
	const titles = [null, "/a.jpg", "/a.jpg", "/b.jpg", "/c.jpg"].map((poster_path, key) => ({
		card: { key, title: "Localized title", poster_path },
	}))
	const ranked = {
		to: "/movie/1-example",
		card: { key: 1, title: "Example", poster_path: "/a.jpg", release_year: 2020 },
	}
	const hub = compactHub({
		lede: null,
		moodStart: "",
		moods: [],
		decades: [],
		countries: [],
		mapped: [],
		genres: [],
		streamingReady: true,
		services: [
			{ place: { family: "service", slug: "example", label: "Example" }, count: 5, titles },
		],
		lists: [{ id: "all", q: "Top", key: "all", parts: [], rows: [{ title: ranked, genres: [] }] }],
		occasions: [],
	})

	assert.deepEqual(hub.services[0].posters, [
		{ key: 1, poster_path: "/a.jpg" },
		{ key: 2, poster_path: "/a.jpg" },
		{ key: 3, poster_path: "/b.jpg" },
	])
	assert.equal("titles" in hub.services[0], false)
	assert.deepEqual(hub.lists[0].rows[0].title, ranked)
	assert.equal(titles.length, 5)
})
