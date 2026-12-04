import assert from "node:assert/strict"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { TitleEditorial } from "../app/ui/details/TitleEditorial"
import { spread } from "../app/ui/details/at-a-glance/facts"
import { contentSummary } from "../app/ui/details/at-a-glance/content"
import { goodwatchScoreDisplay } from "../app/utils/ratings"
import type { MovieResult, ShowResult } from "../app/server/types/details-types"

for (const [mediaType, tmdbId] of [
	["show", 108978],
	["show", 456],
	["movie", 157336],
	["movie", 155],
	["movie", 238],
] as const) {
	const html = renderToStaticMarkup(<TitleEditorial mediaType={mediaType} tmdbId={tmdbId} />)
	assert.match(html, /Viewing recommendation/)
	assert.match(html, /Research-based recommendation/)
	assert.equal((html.match(/href="\/(movie|show)\//g) ?? []).length, 2)
}
for (const [mediaType, tmdbId] of [
	["show", 2316],
	["show", 1416],
	["movie", 27205],
	["movie", 496243],
	["movie", 863],
	["movie", 108978],
] as const) {
	assert.equal(renderToStaticMarkup(<TitleEditorial mediaType={mediaType} tmdbId={tmdbId} />), "")
}
const media = {
	mediaType: "movie",
	details: {
		tmdb_id: 155,
		goodwatch_overall_score_normalized_percent: 89.8,
		imdb_user_score_original: 9.2,
	},
} as unknown as MovieResult
assert.equal(spread(media)?.goodwatch, goodwatchScoreDisplay(89.8))
assert.equal(spread({ ...media, details: { ...media.details, tmdb_id: 27205 } })?.goodwatch, 90)
const reacher = {
	mediaType: "show",
	details: { tmdb_id: 108978, age_certifications: ["US_TV-MA"] },
} as unknown as ShowResult
assert.equal(contentSummary(reacher, "US", [])?.verdict, "Adults (US: TV-MA)")
console.log(
	"Experiment A SSR: five treatments, five controls, type isolation and scoped consistency checks passed",
)
