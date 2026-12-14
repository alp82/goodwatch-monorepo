import assert from "node:assert/strict"
import test from "node:test"
import { compactHub, compactHubResult } from "./view-data.ts"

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

test("hub results compact a JSON Response from presentation and keep its headers", async () => {
	const titles = ["/a.jpg", "/b.jpg", "/c.jpg", "/d.jpg"].map((poster_path, key) => ({
		card: { key, title: "T", poster_path },
	}))
	const data = {
		lede: null,
		moodStart: "",
		moods: [{ titles }],
		decades: [],
		countries: [],
		mapped: [],
		genres: [],
		streamingReady: true,
		services: [],
		lists: [],
		occasions: [],
	}
	const response = new Response(JSON.stringify({ address: { kind: "movie" }, data }), {
		headers: { "Content-Type": "application/json; charset=utf-8", "Server-Timing": "data;dur=1" },
	})
	const result = (await compactHubResult(response as never)) as unknown as Response
	assert.ok(result instanceof Response)
	assert.equal(result.headers.get("Server-Timing"), "data;dur=1")
	const body = await result.json()
	assert.equal(body.address.kind, "movie")
	assert.equal(body.data.moods[0].posters.length, 3)
	assert.equal("titles" in body.data.moods[0], false)
})

test("hub results pass through non-JSON responses", async () => {
	const response = new Response("Loading", { status: 503 })
	assert.equal(await compactHubResult(response as never), response)
})
