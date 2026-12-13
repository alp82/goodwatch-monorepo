import test from "node:test"
import assert from "node:assert/strict"
import {
	againOf,
	animeOf,
	centurionOf,
	criticsOf,
	decadeOf,
	budgetOf,
	cheapGemOf,
	fastOf,
	littleFilmOf,
	priciestOf,
	boxOfficeOf,
	blockbusterOf,
	firstSentence,
	tropeCandidates,
	gemOf,
	hotTakeOf,
	moodsOf,
	onlyTenOf,
	passportOf,
	personalityOf,
	runtimeOf,
	streakOf,
	tropeOf,
} from "./fun-facts.ts"
import type { RecapWatch, TitleFact } from "./model.ts"

const day = (iso: string) => Date.parse(iso + "T12:00:00Z")
const score = (key: string, s: number, iso = "2026-05-01") => ({ key, score: s, at: day(iso) })
const fact = (more: Partial<TitleFact> = {}): TitleFact => ({
	year: 2010,
	genres: [],
	countries: ["US"],
	...more,
})
const facts = (entries: [string, Partial<TitleFact>][]) =>
	new Map(entries.map(([k, f]) => [k, fact(f)] as [string, TitleFact]))
const watch = (key: string, iso: string, more: Partial<RecapWatch> = {}): RecapWatch => ({
	key,
	at: day(iso),
	minutes: 100,
	episode: key.startsWith("show:"),
	origin: "single",
	ep: null,
	...more,
})
const many = (n: number, s: (i: number) => number, f: (i: number) => Partial<TitleFact>) => {
	const scores = Array.from({ length: n }, (_, i) => score("movie:" + i, s(i)))
	return { scores, facts: facts(scores.map((x, i) => [x.key, f(i)])) }
}

test("score personality names how you score against Everyone, over 10 titles with 1,000+ votes", () => {
	const generous = many(
		12,
		() => 9,
		() => ({ everyone: 70, everyoneVotes: 5000 }),
	)
	const p = personalityOf(generous.scores, generous.facts)
	assert.equal(p?.label, "cheerleader")
	assert.equal(p?.signed, 20)
	assert.equal(p?.dist[8], 12)
	// The card names the averages behind it: yours out of 10, and Everyone's over the same titles.
	assert.equal(p?.you, 9)
	assert.equal(p?.everyone, 7)
	const mixed = many(
		10,
		(i) => (i < 5 ? 8 : 7),
		(i) => ({ everyone: i < 5 ? 61 : 64, everyoneVotes: 5000 }),
	)
	const m = personalityOf(mixed.scores, mixed.facts)
	assert.equal(m?.you, 7.5)
	assert.equal(m?.everyone, 6.3)
	const tough = many(
		12,
		() => 4,
		() => ({ everyone: 70, everyoneVotes: 5000 }),
	)
	assert.equal(personalityOf(tough.scores, tough.facts)?.label, "critic")
	const close = many(
		12,
		() => 7,
		() => ({ everyone: 72, everyoneVotes: 5000 }),
	)
	assert.equal(personalityOf(close.scores, close.facts)?.label, "whisperer")
	const wild = many(
		12,
		(i) => (i % 2 ? 10 : 4),
		() => ({ everyone: 70, everyoneVotes: 5000 }),
	)
	assert.equal(personalityOf(wild.scores, wild.facts)?.label, "wildcard")
	// Thin: under 10 comparable titles, or too few votes behind Everyone.
	const few = many(
		9,
		() => 9,
		() => ({ everyone: 70, everyoneVotes: 5000 }),
	)
	assert.equal(personalityOf(few.scores, few.facts), null)
	const quiet = many(
		12,
		() => 9,
		() => ({ everyone: 70, everyoneVotes: 10 }),
	)
	assert.equal(personalityOf(quiet.scores, quiet.facts), null)
})

test("the hottest take is the biggest gap from Everyone, 30 points or more, 5,000+ votes behind it", () => {
	const f = facts([
		["movie:1", { everyone: 90, everyoneVotes: 9000 }],
		["movie:2", { everyone: 30, everyoneVotes: 9000 }],
		["movie:3", { everyone: 95, everyoneVotes: 100 }],
	])
	const t = hotTakeOf([score("movie:1", 4), score("movie:2", 9), score("movie:3", 1)], f)
	assert.deepEqual(t, { key: "movie:2", mine: 9, everyone: 30 })
	assert.equal(hotTakeOf([score("movie:1", 8)], f), null)
})

test("the decade you live in needs 10 dated titles and averages their years", () => {
	const d = many(
		10,
		() => 7,
		(i) => ({ year: i < 6 ? 1995 : 2012 }),
	)
	assert.deepEqual(decadeOf(d.scores, d.facts), {
		decade: 1990,
		count: 6,
		average: 2002,
		decades: [
			[1990, 6],
			[2010, 4],
		],
	})
	const thin = many(
		9,
		() => 7,
		() => ({ year: 1995 }),
	)
	assert.equal(decadeOf(thin.scores, thin.facts), null)
})

test("the passport counts countries and languages and names the most visited beyond the US and home", () => {
	const p = many(
		6,
		() => 7,
		(i) => ({
			countries: [["US"], ["US", "KR"], ["KR"], ["DE"], ["FR"], ["DE"]][i],
			language: ["en", "ko", "ko", "de", "fr", "de"][i],
		}),
	)
	const out = passportOf(p.scores, p.facts, "DE")
	assert.equal(out?.countries, 4)
	assert.equal(out?.languages, 4)
	assert.deepEqual(out?.abroad, { code: "KR", count: 2 })
	assert.equal(out?.stamps[0].code, "DE")
	const two = many(
		4,
		() => 7,
		(i) => ({ countries: [i % 2 ? "US" : "GB"] }),
	)
	assert.equal(passportOf(two.scores, two.facts, null), null)
})

test("the trope you can't resist is in 3+ titles scored 8+, skipping tropes in more than 1 in 20 catalog titles", () => {
	const loved = [8, 9, 10, 8, 9, 7].map((s, i) => score("movie:" + i, s))
	const byTitle = new Map<string, string[]>([
		["movie:0", ["Foreshadowing", "The Oner"]],
		["movie:1", ["Foreshadowing", "The Oner"]],
		["movie:2", ["Foreshadowing", "The Oner", "Funny Background Event"]],
		["movie:3", ["Foreshadowing", "Funny Background Event"]],
		["movie:4", ["Foreshadowing", "Funny Background Event", "Bookends"]],
		["movie:5", ["Bookends"]],
	])
	const share = new Map([
		["Foreshadowing", 0.2],
		["The Oner", 0.01],
		["Funny Background Event", 0.04],
		["Bookends", 0.001],
	])
	const t = tropeOf(loved, { byTitle, share })
	assert.equal(t?.name, "The Oner")
	assert.equal(t?.count, 3)
	assert.equal(t?.loved, 5)
	assert.deepEqual(t?.keys, ["movie:2", "movie:1", "movie:0"])
	assert.equal(tropeOf(loved.slice(0, 2), { byTitle, share }), null)
})

test("trope candidates are every trope on 3+ of the 8+ titles, however many there are", () => {
	const loved = Array.from({ length: 6 }, (_, i) => score("movie:" + i, 9))
	const many = Array.from({ length: 120 }, (_, i) => `Trope ${i}`)
	const byTitle = new Map<string, string[]>(
		loved.map((s, i) => [
			s.key,
			i < 3 ? [...many, "Twice", "Twice"] : i < 4 ? ["Twice"] : ["Once"],
		]),
	)
	byTitle.set("movie:99", [...many])
	const candidates = tropeCandidates([...loved, score("movie:99", 6)], byTitle)
	assert.equal(candidates.length, 121)
	assert.equal(candidates[0], "Twice")
	assert.ok(!candidates.includes("Once"))
})

test("a trope's meaning is its first plain sentence, never a teaser or a question", () => {
	assert.equal(
		firstSentence(
			"The Mafia.... BUT LATIN-AMERICAN!\n\nAn umbrella term for illegal drug trafficking enterprises based in Latin America. More.",
		),
		"An umbrella term for illegal drug trafficking enterprises based in Latin America.",
	)
	assert.equal(firstSentence("You know that book, Everyone Poops? Well."), null)
	assert.ok((firstSentence("A ".repeat(120) + "end.") ?? "").endsWith("…"))
})

test("the hidden gem is the 8+ title with the fewest IMDb ratings, between 50 and 25,000", () => {
	const f = facts([
		["movie:1", { imdbVotes: 7000 }],
		["movie:2", { imdbVotes: 900 }],
		["movie:3", { imdbVotes: 10 }],
		["movie:4", { imdbVotes: 400 }],
	])
	assert.deepEqual(
		gemOf([score("movie:1", 9), score("movie:2", 8), score("movie:3", 10), score("movie:4", 7)], f),
		{
			key: "movie:2",
			score: 8,
			votes: 900,
		},
	)
	assert.equal(gemOf([score("movie:3", 10)], f), null)
})

test("first in line: the soonest a title out this year was first seen, within 3 weeks; Seen presses don't count", () => {
	const f = facts([
		["movie:1", { released: day("2026-03-01") }],
		["movie:2", { released: day("2026-04-01") }],
		["movie:3", { released: day("2025-04-01") }],
	])
	const t = fastOf(
		[score("movie:1", 7, "2026-03-20"), score("movie:3", 8, "2026-05-01")],
		[watch("movie:2", "2026-04-03"), watch("movie:1", "2026-03-02", { origin: "seen" })],
		f,
		2026,
	)
	assert.deepEqual(t, { key: "movie:2", days: 2 })
	// Released last year, or seen 22+ days after release: nothing to tell.
	assert.equal(fastOf([score("movie:3", 8)], [], f, 2026), null)
	assert.equal(fastOf([score("movie:1", 8, "2026-03-23")], [], f, 2026), null)
})

test("the longest streak counts UTC days with a hand score or watch, leaving out Seen presses", () => {
	const s = streakOf(
		[score("movie:1", 7, "2026-02-01"), score("movie:2", 7, "2026-02-03")],
		[
			watch("movie:3", "2026-02-02"),
			watch("movie:4", "2026-02-04", { origin: "seen" }),
			watch("movie:5", "2025-02-05"),
		],
		2026,
	)
	assert.equal(s?.days, 3)
	assert.equal(s?.from, day("2026-02-01"))
	assert.equal(s?.to, day("2026-02-03"))
	// Sunday, Monday, Tuesday.
	assert.deepEqual(s?.weekdays, [1, 1, 0, 0, 0, 0, 1])
	assert.equal(streakOf([score("movie:1", 7, "2026-02-01")], [], 2026), null)
})

test("the one and only 10 appears only for exactly one 10 in the year", () => {
	const f = facts([["movie:1", { everyone: 89 }]])
	// Everyone's score for it, out of 10, when it has one.
	assert.deepEqual(onlyTenOf([score("movie:1", 10), score("movie:2", 9)], f), {
		key: "movie:1",
		everyone: 8.9,
	})
	assert.deepEqual(onlyTenOf([score("movie:2", 10)], f), { key: "movie:2", everyone: null })
	assert.equal(onlyTenOf([score("movie:1", 10), score("movie:2", 10)], f), null)
	assert.equal(onlyTenOf([score("movie:1", 9)], f), null)
})

test("Centurion: a show of 100+ episodes finished by rule 2 in the year", () => {
	const f = facts([
		["show:1", { episodes: 278 }],
		["show:2", { episodes: 40 }],
	])
	assert.deepEqual(
		centurionOf(
			[
				{ key: "show:2", at: day("2026-06-01") },
				{ key: "show:1", at: day("2026-03-01") },
			],
			f,
			2026,
		),
		{ key: "show:1", episodes: 278 },
	)
	assert.equal(centurionOf([{ key: "show:1", at: day("2025-03-01") }], f, 2026), null)
})

test("again: titles watched on two or more days, one of them this year; Seen presses and same-day rows don't count", () => {
	const a = againOf(
		[
			watch("movie:1", "2025-12-01"),
			watch("movie:1", "2026-02-01"),
			watch("movie:1", "2026-08-01"),
			watch("movie:2", "2026-03-01"),
			watch("movie:2", "2026-03-01"),
			watch("movie:3", "2026-01-01", { origin: "seen" }),
			watch("movie:3", "2026-04-01"),
			watch("show:9", "2026-01-10", { ep: "1x1" }),
			watch("show:9", "2026-05-10", { ep: "1x1" }),
			watch("show:9", "2026-05-10", { ep: "1x2" }),
			watch("movie:4", "2024-01-01"),
			watch("movie:4", "2025-01-01"),
		],
		2026,
	)
	assert.deepEqual(a, {
		count: 2,
		top: { key: "movie:1", times: 3 },
		keys: ["movie:1", "show:9"],
	})
	assert.equal(againOf([watch("movie:2", "2026-03-01")], 2026), null)
})

test("shortest and longest: films with a runtime, 5 at least, 30+ minutes apart", () => {
	const r = many(
		5,
		() => 7,
		(i) => ({ runtime: [95, 12, 201, 110, 88][i] }),
	)
	assert.deepEqual(runtimeOf(r.scores, r.facts), {
		short: { key: "movie:1", minutes: 12 },
		long: { key: "movie:2", minutes: 201 },
	})
	const same = many(
		5,
		() => 7,
		() => ({ runtime: 100 }),
	)
	assert.equal(runtimeOf(same.scores, same.facts), null)
	const shows = many(
		5,
		() => 7,
		(i) => ({ runtime: [95, 12, 201, 110, 88][i] }),
	)
	const asShows = shows.scores.map((s) => ({ ...s, key: s.key.replace("movie", "show") }))
	assert.equal(
		runtimeOf(asShows, new Map([...shows.facts].map(([k, v]) => [k.replace("movie", "show"), v]))),
		null,
	)
})

test("critics or audience shows only when one side wins 65%+ of 8+ big splits", () => {
	// Critics 90 / audience 50: a 9 sides with critics; critics 40 / audience 85: a 4 sides with critics too.
	const sure = { criticReviews: 30, audienceVotes: 5000 }
	const splits = many(
		10,
		(i) => (i < 5 ? 9 : i < 8 ? 4 : 8),
		(i) =>
			i < 5
				? { critics: 90, audience: 50, ...sure }
				: i < 8
					? { critics: 40, audience: 85, ...sure }
					: { critics: 50, audience: 85, ...sure },
	)
	const c = criticsOf(splits.scores, splits.facts)
	assert.equal(c?.side, "critics")
	assert.equal(c?.agree, 8)
	assert.equal(c?.of, 10)
	assert.ok(c?.example)
	const even = many(
		10,
		(i) => (i % 2 ? 9 : 5),
		() => ({ critics: 90, audience: 50, ...sure }),
	)
	assert.equal(criticsOf(even.scores, even.facts), null)
	// A critics' score from a handful of reviews, or an audience score from few ratings, is no split.
	const few = many(
		10,
		() => 9,
		() => ({ critics: 90, audience: 50, criticReviews: 4, audienceVotes: 5000 }),
	)
	assert.equal(criticsOf(few.scores, few.facts), null)
	const quiet = many(
		10,
		() => 9,
		() => ({ critics: 90, audience: 50, criticReviews: 30, audienceVotes: 20 }),
	)
	assert.equal(criticsOf(quiet.scores, quiet.facts), null)
	const small = many(
		10,
		() => 9,
		() => ({ critics: 80, audience: 72, ...sure }),
	)
	assert.equal(criticsOf(small.scores, small.facts), null)
})

test("the mood board is the top 3 moods of 10+ titles with a title analysis", () => {
	const m = many(
		12,
		() => 8,
		(i) => ({
			moods: i < 2 ? [] : i < 8 ? ["funny", "feelgood"] : i < 11 ? ["dark"] : ["scary", "funny"],
		}),
	)
	const out = moodsOf(m.scores, m.facts)
	assert.deepEqual(
		out?.moods.map((x) => [x.key, x.count]),
		[
			["funny", 7],
			["feelgood", 6],
			["dark", 3],
		],
	)
	assert.equal(out?.of, 10)
	// Each mood shows a different title where it can: the top funny title is also the top feel-good one.
	const titles = out?.moods.map((x) => x.title) ?? []
	assert.equal(new Set(titles).size, 3)
	const thin = many(
		9,
		() => 8,
		() => ({ moods: ["funny"] }),
	)
	assert.equal(moodsOf(thin.scores, thin.facts), null)
})

test("anime shows with 5+ anime titles that are at least a tenth of the year", () => {
	const a = many(
		30,
		(i) => (i % 10) + 1,
		(i) => ({ anime: i < 6 }),
	)
	const out = animeOf(a.scores, a.facts)
	assert.equal(out?.count, 6)
	assert.equal(out?.share, 20)
	assert.deepEqual(out?.keys, ["movie:5", "movie:4", "movie:3"])
	const few = many(
		60,
		() => 7,
		(i) => ({ anime: i < 5 }),
	)
	assert.equal(animeOf(few.scores, few.facts), null)
})

test("filmmaking you watched: the budgets of 5+ films with a real budget ($10,000+), the 3 priciest shown", () => {
	const b = many(
		7,
		() => 7,
		(i) => ({ budget: [200e6, 5e6, 2, 0, 30e6, 1e6, 90e6][i] }),
	)
	const out = budgetOf(b.scores, b.facts)
	assert.equal(out?.total, 326e6)
	assert.equal(out?.films, 5)
	assert.deepEqual(out?.keys, ["movie:0", "movie:6", "movie:4"])
	// Shows have no budgets; fewer than 5 films with one is too thin.
	const thin = many(
		4,
		() => 7,
		() => ({ budget: 50e6 }),
	)
	assert.equal(budgetOf(thin.scores, thin.facts), null)
	const shows = b.scores.map((s) => ({ ...s, key: s.key.replace("movie", "show") }))
	assert.equal(
		budgetOf(shows, new Map([...b.facts].map(([k, v]) => [k.replace("movie", "show"), v]))),
		null,
	)
})

test("the cheapest gem is the lowest real budget under $5 million among the 8+ films", () => {
	const g = many(
		5,
		(i) => [9, 8, 7, 10, 8][i],
		(i) => ({ budget: [3e6, 250_000, 15_000, 900, 60e6][i] }),
	)
	// movie:2 is cheaper but scored 7; movie:3's $900 is no real budget.
	assert.deepEqual(cheapGemOf(g.scores, g.facts), { key: "movie:1", budget: 250_000, score: 8 })
	const pricey = many(
		3,
		() => 9,
		() => ({ budget: 40e6 }),
	)
	assert.equal(cheapGemOf(pricey.scores, pricey.facts), null)
})

test("the priciest film is the biggest real budget, among 5+ films with one", () => {
	const p = many(
		6,
		() => 7,
		(i) => ({ budget: [20e6, 300e6, 5e6, 1e6, 2, 90e6][i] }),
	)
	assert.deepEqual(priciestOf(p.scores, p.facts), { key: "movie:1", budget: 300e6 })
	const thin = many(
		4,
		() => 7,
		() => ({ budget: 50e6 }),
	)
	assert.equal(priciestOf(thin.scores, thin.facts), null)
})

test("box office you helped: the summed box office of 5+ films with a real figure, the 3 biggest shown", () => {
	const b = many(
		6,
		() => 7,
		(i) => ({ budget: 1e6, revenue: [2e9, 50_000, 300e6, 10e6, 1e9, 400e6][i] }),
	)
	const out = boxOfficeOf(b.scores, b.facts)
	assert.equal(out?.total, 3.71e9)
	assert.deepEqual(out?.keys, ["movie:0", "movie:4", "movie:5"])
	const thin = many(
		6,
		() => 7,
		(i) => ({ budget: 1e6, revenue: i < 4 ? 10e6 : 0 }),
	)
	assert.equal(boxOfficeOf(thin.scores, thin.facts), null)
})

test("the little film that could made back its real budget 10+ times, with $1 million+ at the box office", () => {
	const l = many(
		4,
		() => 7,
		(i) =>
			[
				{ budget: 350_000, revenue: 100e6 },
				{ budget: 10e6, revenue: 200e6 },
				{ budget: 15_000, revenue: 900_000 },
				{ budget: 200e6, revenue: 2.8e9 },
			][i],
	)
	// movie:2 earned under $1 million; movie:0 made back 286 times its budget.
	assert.deepEqual(littleFilmOf(l.scores, l.facts), { key: "movie:0", times: 286 })
	const big = many(
		3,
		() => 7,
		() => ({ budget: 100e6, revenue: 500e6 }),
	)
	assert.equal(littleFilmOf(big.scores, big.facts), null)
})

test("blockbuster or indie: 8+ films on either end of the budget scale, shown when one side has 60%+", () => {
	const b = many(
		10,
		() => 7,
		(i) => ({ budget: i < 7 ? 150e6 : 2e6 }),
	)
	assert.deepEqual(blockbusterOf(b.scores, b.facts), { side: "blockbuster", share: 70 })
	const indie = many(
		10,
		() => 7,
		(i) => ({ budget: i < 2 ? 150e6 : i < 3 ? 50e6 : 3e6 }),
	)
	assert.deepEqual(blockbusterOf(indie.scores, indie.facts), { side: "indie", share: 78 })
	// Middle budgets count for neither end; an even split, or too few films, says nothing.
	const even = many(
		10,
		() => 7,
		(i) => ({ budget: i % 2 ? 150e6 : 2e6 }),
	)
	assert.equal(blockbusterOf(even.scores, even.facts), null)
	const few = many(
		7,
		() => 7,
		() => ({ budget: 150e6 }),
	)
	assert.equal(blockbusterOf(few.scores, few.facts), null)
})
