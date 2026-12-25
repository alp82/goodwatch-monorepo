import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { test } from "node:test"
import "./title-filter/test-alias.ts"

const { titleKey } = await import("../utils/title-key.ts")
const { claimsByTitle, withStreamingHint } = await import("./streaming-hints.server.ts")

const NOW = Date.parse("2026-12-25T19:00:00Z")
// Timestamps as `query` returns them: dates, not numbers.
const rows = [
	{
		media_type: "show" as const,
		media_tmdb_id: 224377,
		source: "tvmaze",
		streaming_service_ids: [384, 1899],
		streaming_type: "flatrate" as const,
		country_codes: ["DE", "US"],
		premiered_at: new Date("2026-12-25"),
	},
	{
		media_type: "show" as const,
		media_tmdb_id: 5,
		source: "tvmaze",
		streaming_service_ids: [999],
		streaming_type: "flatrate" as const,
		country_codes: ["DE"],
		premiered_at: new Date("2026-12-25"),
	},
]
const claims = claimsByTitle(rows, [
	{ tmdb_id: 384, name: "HBO Max", logo: "/old", order_by_country: { NL: 1 } },
	{ tmdb_id: 1899, name: "HBO Max", logo: "/h", order_by_country: { DE: 1, US: 1 } },
])
const media = (tmdb_id = 224377, mediaType = "show") =>
	({
		mediaType,
		details: { tmdb_id },
		streaming_availabilities: [],
	}) as unknown as Parameters<typeof withStreamingHint>[0]

test("a title gets the hint of its country, under the service our catalog names", () => {
	assert.deepEqual(withStreamingHint(media(), "DE", claims, NOW).streaming_hint, {
		service: {
			id: 1899,
			ids: [384, 1899],
			name: "HBO Max",
			logo: "/h",
			site: "https://www.hbomax.com",
		},
		type: "flatrate",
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

test("a service reads as the offers write it, its main entry before the tier with ads", () => {
	const claim = (ids: number[], services: Parameters<typeof claimsByTitle>[1]) =>
		claimsByTitle([{ ...rows[0], streaming_service_ids: ids }], services).get(
			titleKey("show", 224377),
		)?.[0].service
	const many = { DE: 1, US: 1, FR: 1 }
	const netflix = claim(
		[8, 1796],
		[
			{ tmdb_id: 1796, name: "Netflix Standard with Ads", logo: "/ads", order_by_country: many },
			{ tmdb_id: 8, name: "Netflix", logo: "/n", order_by_country: { DE: 1 } },
		],
	)
	assert.deepEqual([netflix?.id, netflix?.name, netflix?.logo], [8, "Netflix", "/n"])
	const prime = claim([119], [{ tmdb_id: 119, name: "Amazon Prime Video", logo: null }])
	assert.deepEqual([prime?.name, prime?.logo], ["Prime", ""])
})

test("the first offer is the service's earliest in any country, and not its Amazon channel's", () => {
	const day = (date: string) => Date.parse(date)
	const first = (stays: [service: number, on: string, dropped?: string | null, title?: number][]) =>
		claimsByTitle(
			[rows[0]],
			[{ tmdb_id: 1899, name: "HBO Max", logo: "/h" }],
			stays.map(([streaming_service_id, on, dropped = null, media_tmdb_id = 224377]) => ({
				media_type: "show" as const,
				media_tmdb_id,
				streaming_service_id,
				appeared_on: new Date(on),
				dropped_on: dropped ? new Date(dropped) : null,
			})),
		).get(titleKey("show", 224377))?.[0].firstOffer
	assert.equal(
		first([
			[1899, "2026-12-27"],
			[384, "2026-12-26"],
		]),
		day("2026-12-26"),
	)
	assert.equal(
		first([
			[1825, "2026-12-25"],
			[109, "2026-12-25"],
		]),
		null,
	)
	assert.equal(first([[1899, "2026-12-26", null, 5]]), null)
	// An offer that has ended since still tells that the service had the show.
	assert.equal(first([[1899, "2026-12-26", "2026-12-28"]]), day("2026-12-26"))
	// Withdrawn by the premiere: a mistake. Still standing at the premiere: counts from that day.
	assert.equal(first([[1899, "2026-12-16", "2026-12-18"]]), null)
	assert.equal(first([[1899, "2026-12-16", "2026-12-25"]]), null)
	assert.equal(first([[1899, "2026-12-16"]]), day("2026-12-25"))
})
