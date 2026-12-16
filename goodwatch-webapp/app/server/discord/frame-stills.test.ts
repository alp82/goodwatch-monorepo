import assert from "node:assert/strict"
import { test } from "node:test"
import { gzipSync } from "node:zlib"
import { parseFrameStills } from "./frame-stills.server.ts"

test("The stills file becomes movie ids to TMDB paths, keeping only safe paths and real movie ids", () => {
	const file = gzipSync(
		JSON.stringify({
			generated: "2026-12-16",
			threshold: 0.7,
			movies: {
				"603": ["/icmmSD4vTTDKOq2vvdulafOGw93.jpg", "/../../etc/passwd", "/fr4m3st1ll99.png"],
				"0": ["/zeroidmovie1234.jpg"],
				abc: ["/notanidmovie123.jpg"],
				"604": ["https://example.com/x.jpg"],
				"605": "not-a-list",
			},
		}),
	)
	const stills = parseFrameStills(file)
	assert.deepEqual([...stills.keys()], ["movie:603"])
	assert.deepEqual(stills.get("movie:603"), [
		"/icmmSD4vTTDKOq2vvdulafOGw93.jpg",
		"/fr4m3st1ll99.png",
	])
})

test("An unreadable stills file means no stills, not an error", () => {
	assert.equal(parseFrameStills(Buffer.from("not gzip")).size, 0)
})
