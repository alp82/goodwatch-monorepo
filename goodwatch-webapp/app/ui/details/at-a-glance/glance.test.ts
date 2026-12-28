import assert from "node:assert/strict"
import { test } from "node:test"
import "../../../server/title-filter/test-alias.ts"

const { contentLevels, contentSummary, ratings, severity, viewingGuide } =
	await import("./content.ts")
const { boxOffice, factsLine, numbersTeaser, runtimeVsGenre, spread } = await import("./facts.ts")
const { glanceRowIds, glanceRowLabels } = await import("./rows.ts")

const fingerprint = (scores: Record<string, number>, guide: string[] = []) => ({
	scores,
	highlightKeys: [],
	essenceTags: [],
	socialSuitability: guide.map((name) => ({ name })),
	viewingContext: [],
	pillars: [],
})

const movie = (details: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
	({
		mediaType: "movie",
		details: { title: "Dune: Part Two", genres: [], ...details },
		cast: [],
		crew: { directors: [], writers: [] },
		fingerprint: null,
		...extra,
	}) as never

test("a content score in a word", () => {
	assert.deepEqual([0, 2.9, 3, 5, 7, 9, 10].map(severity), [
		"Little or none",
		"Little or none",
		"Mild",
		"Moderate",
		"Strong",
		"Intense",
		"Intense",
	])
})

test("the age ratings, the visitor's country first", () => {
	const media = movie({ age_certifications: ["US_PG-13", "DE_12", "FR_"] })
	assert.deepEqual(ratings(media, "DE"), [
		{ cc: "DE", cert: "12" },
		{ cc: "US", cert: "PG-13" },
	])
})

test("the closed Content line: the rating, the first advisories and a short verdict", () => {
	const media = movie({
		age_certifications: ["US_PG-13"],
		content_advisories: ["VIOLENCE", "STRONG LANGUAGE", "SMOKING"],
	})
	const kids = {
		id: "kids",
		q: "Is it okay for kids?",
		a: "Not for young kids: it's rated PG-13",
	}
	assert.deepEqual(contentSummary(media, "US", [kids as never]), {
		value: "PG-13 · Violence, strong language +1",
		verdict: "Not for young kids",
	})
	assert.equal(contentSummary(movie({}), "US", []), null)
	// A numeric certification works without a title analysis.
	assert.deepEqual(contentSummary(movie({ age_certifications: ["DE_12"] }), "DE", []), {
		value: "12+",
		verdict: "Teens and up",
	})
})

test("content levels from the title analysis, advisories that name them, and the rest", () => {
	const media = movie(
		{ age_certifications: ["US_PG-13"], content_advisories: ["Violence", "STRONG LANGUAGE"] },
		{
			fingerprint: fingerprint({ violence: 7, eroticism: 1 }, ["Teens", "Date Night"]),
		},
	)
	const { levels, unscaled } = contentLevels(media)
	assert.deepEqual(
		levels.map((l) => [l.key, l.value, l.named]),
		[
			["violence", 7, true],
			["eroticism", 1, false],
		],
	)
	assert.deepEqual(unscaled, ["Strong language"])
	assert.deepEqual(viewingGuide(media, "US"), {
		listed: ["Teens", "Date Night"],
		notFor: ["Kids", "Family Movie Night"],
	})
})

test("the Facts line, and the striking numbers in its teaser", () => {
	const dune = movie({
		release_date: "2024-02-27",
		genres: ["Science Fiction", "Adventure", "Drama"],
		original_language_code: "en",
		runtime: 167,
		budget: 190_000_000,
		revenue: 715_000_000,
		rotten_tomatoes_tomato_score_original: 92,
		rotten_tomatoes_audience_score_original: 95,
	})
	assert.equal(factsLine(dune), "2024 · Science Fiction, Adventure · English")
	assert.equal(boxOffice(dune)?.headline, "3.8×")
	assert.equal(runtimeVsGenre(dune)?.verdict, "Longer than 9 in 10 sci-fi movies")
	assert.equal(spread(dune)?.short, "Critics and audiences agree")
	assert.equal(
		numbersTeaser(dune),
		"3.8× its budget · Critics and audiences agree · Long for sci-fi movies",
	)
	// Placeholder budgets say nothing.
	assert.equal(boxOffice(movie({ budget: 100, revenue: 5_000_000 })), null)
})

test("a show's Facts line spans its years", () => {
	const show = {
		mediaType: "show",
		details: {
			title: "Severance",
			genres: ["Drama"],
			first_air_date: "2022-02-17",
			in_production: true,
			original_language_code: "en",
		},
	} as never
	assert.equal(factsLine(show), "2022–now · Drama · English")
})

test("the rows a title has, in order", () => {
	const bare = movie({})
	assert.deepEqual(glanceRowIds(bare, "US", []), ["glance-facts"])
	const full = movie(
		{ age_certifications: ["US_PG-13"] },
		{
			cast: [{ id: 1, name: "Timothée Chalamet" }],
			crew: { directors: [{ id: 2, name: "Denis Villeneuve" }], writers: [] },
		},
	)
	assert.deepEqual(glanceRowLabels(full, "US", []), ["Facts", "Content", "Starring", "Made by"])
})

test("a title with a reported award result, a win or a nomination, has the Awards row after Facts", () => {
	const nominated = movie(
		{},
		{
			award_results: [{ award: "BAFTA Awards", category: "Editing", year: "2024", won: false }],
		},
	)
	assert.deepEqual(glanceRowIds(nominated, "US", []), ["glance-facts", "glance-awards"])
	assert.deepEqual(glanceRowIds(movie({}, { award_results: [] }), "US", []), ["glance-facts"])
})

const { withRatedGuide } = await import("../age-guide.ts")
const { goodwatchScoreDisplay } = await import("../../../utils/ratings.ts")
const { scoreLines } = await import("../title-words.ts")

test("a mature show overrides conflicting guide tags, including with a US fallback", () => {
	const show = movie(
		{ age_certifications: ["US_TV-MA"] },
		{
			mediaType: "show",
			fingerprint: fingerprint({}, ["Teens", "Kids", "Family Movie Night", "Date Night"]),
		},
	)
	const rated = withRatedGuide(show, "DE")
	assert.equal(contentSummary(rated, "DE", [])?.verdict, "Adults")
	assert.deepEqual(viewingGuide(rated, "DE").listed, ["Adults", "Date Night"])
})

test("an unrated movie keeps advisories and occasions without age claims", () => {
	const m = movie(
		{ content_advisories: ["Violence"] },
		{ fingerprint: fingerprint({}, ["Kids", "Teens", "Adults", "Date Night"]) },
	)
	const rated = withRatedGuide(m, "US")
	assert.deepEqual(contentSummary(rated, "US", []), { value: "Violence", verdict: null })
	assert.deepEqual(viewingGuide(rated, "US"), { listed: ["Date Night"], notFor: [] })
})

test("the local rating takes priority over a US rating and inferred audiences", () => {
	const m = movie(
		{ age_certifications: ["US_R", "GB_12A"] },
		{ fingerprint: fingerprint({}, ["Kids"]) },
	)
	const rated = withRatedGuide(m, "GB")
	assert.equal(contentSummary(rated, "GB", [])?.verdict, "Teens and up")
	assert.deepEqual(viewingGuide(rated, "GB").listed, ["Teens"])
	assert.equal(contentSummary(m, "US", [])?.verdict, "Adults")
})

test("the Facts panel and summary use the ring score at the rounding boundary", () => {
	const m = movie({
		goodwatch_overall_score_normalized_percent: 89.5,
		rotten_tomatoes_tomato_score_original: 92,
	})
	assert.equal(goodwatchScoreDisplay(89.5), 89)
	assert.equal(spread(m)?.goodwatch, 89)
	assert.equal(scoreLines(m)[0]?.value, "89")
})

test("a 16+ rating does not imply adults only or create a guide", () => {
	const rated = withRatedGuide(
		movie({ age_certifications: ["DE_16"] }, { fingerprint: fingerprint({}) }),
		"DE",
	)
	assert.deepEqual(contentSummary(rated, "DE", []), {
		value: "16+",
		verdict: "Better for older viewers",
	})
	assert.deepEqual(viewingGuide(rated, "DE").listed, [])
})
