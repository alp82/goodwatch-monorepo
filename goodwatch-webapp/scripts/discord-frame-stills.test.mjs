import assert from "node:assert/strict"
import { test } from "node:test"
import {
	KEEP,
	POPULAR_FIRST,
	STORED,
	dataFile,
	distance,
	keptFrames,
	orderMovies,
} from "./discord-frame-stills.mjs"

test("Today's popular movies are checked first, then the best-known by IMDb votes", () => {
	const rows = Array.from({ length: POPULAR_FIRST + 3 }, (_, i) => ({
		tmdb_id: i + 1,
		popularity: 1000 - i,
		votes: 60_000,
		imdb_votes: i,
	}))
	const order = orderMovies(rows)
	assert.deepEqual(order.slice(0, 3), [1, 2, 3])
	assert.deepEqual(order.slice(POPULAR_FIRST), [
		POPULAR_FIRST + 3,
		POPULAR_FIRST + 2,
		POPULAR_FIRST + 1,
	])
})

test("Only answers at the threshold or above are kept, and the same shot in another grade once", () => {
	const checked = [
		{ path: "/aaaaaaaaaa.jpg", is_frame: 0.69, hash: "0000000000000000" },
		{ path: "/bbbbbbbbbb.jpg", is_frame: KEEP, hash: "00000000000000ff" },
		{ path: "/cccccccccc.jpg", is_frame: 0.95, hash: "00000000000000f0" },
		{ path: "/dddddddddd.jpg", is_frame: 0.9, hash: "ffffffff00000000" },
		{ path: "/../etc/passwd", is_frame: 0.99, hash: "1234567812345678" },
	]
	assert.equal(distance("00000000000000ff", "00000000000000f0"), 4)
	assert.deepEqual(keptFrames(checked), ["/bbbbbbbbbb.jpg", "/dddddddddd.jpg"])
})

test("The data file lists kept frames per movie, at most STORED, and leaves out movies with none", () => {
	const frame = (n) => ({
		path: `/frame${String(n).padStart(6, "0")}.jpg`,
		is_frame: 0.9,
		hash: null,
	})
	const data = dataFile(
		[
			{ tmdb_id: 603, checked: Array.from({ length: STORED + 2 }, (_, i) => frame(i)) },
			{ tmdb_id: 11, checked: [{ path: "/keyart0000.jpg", is_frame: 0.1, hash: null }] },
		],
		"2026-12-16",
	)
	assert.deepEqual(Object.keys(data.movies), ["603"])
	assert.equal(data.movies[603].length, STORED)
	assert.equal(data.threshold, KEEP)
	assert.match(data.question, /^[0-9a-f]{12}$/)
})
