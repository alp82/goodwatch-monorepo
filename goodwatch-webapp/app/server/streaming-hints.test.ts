import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { test } from "node:test"
import "./title-filter/test-alias.ts"

const { claimsByTitle, withStreamingHint } = await import("./streaming-hints.server.ts")

const NOW = Date.parse("2026-12-25T19:00:00Z")
const rows = [
	{
		media_type: "show" as const,
		media_tmdb_id: 224377,
		source: "tvmaze",
		streaming_service_ids: [384, 1899],
		country_codes: ["DE", "US"],
		premiered_at: Date.parse("2026-12-25"),
	},
	{
		media_type: "show" as const,
		media_tmdb_id: 5,
		source: "tvmaze",
		streaming_service_ids: [999],
		country_codes: ["DE"],
		premiered_at: null,
	},
]
const claims = claimsByTitle(rows, [{ tmdb_id: 1899, name: "HBO Max", logo: "/h" }])
const media = (tmdb_id = 224377, mediaType = "show") =>
	({
		mediaType,
		details: { tmdb_id, first_air_date: "2026-12-25", release_date: "2026-12-25" },
		streaming_availabilities: [],
	}) as unknown as Parameters<typeof withStreamingHint>[0]

test("a title gets the hint of its country, under the service our catalog names", () => {
	assert.deepEqual(withStreamingHint(media(), "DE", claims, NOW).streaming_hint, {
		service: { id: 1899, name: "HBO Max", logo: "/h" },
		from: Date.parse("2026-12-25"),
	})
	assert.equal(withStreamingHint(media(), "CA", claims, NOW).streaming_hint, undefined)
	assert.equal(withStreamingHint(media(5), "DE", claims, NOW).streaming_hint, undefined)
	assert.equal(
		withStreamingHint(media(224377, "movie"), "DE", claims, NOW).streaming_hint,
		undefined,
	)
})

test("before the hints are loaded a title has none", () => {
	const title = media()
	assert.equal(withStreamingHint(title, "DE", null, NOW), title)
	assert.equal(withStreamingHint(title, "DE"), title)
})

test("only the hints' own reader reads the hint table, so a hint can't count as an offer", () => {
	const files = execFileSync(
		"grep",
		["-rlE", "streaming_hint\\b", "app", "--include=*.ts", "--include=*.tsx"],
		{
			encoding: "utf8",
		},
	)
		.trim()
		.split("\n")
		.filter((file) => /FROM\s+(doc\.)?streaming_hint\b/.test(readFileSync(file, "utf8")))
	assert.deepEqual(
		files.filter((file) => !file.endsWith(".test.ts")),
		["app/server/streaming-hints.server.ts"],
	)
})
