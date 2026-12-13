import test from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_VISIBILITY, setOptOut } from "../../domain/profile.ts"
import {
	type RecapData,
	type RecapInput,
	RECAP_VERSION,
	SECRET_KINDS,
	type TitleFact,
	buildRecap,
	factKeys,
	freezable,
	mostScoredTogether,
	peopleWords,
	recapWatches,
	recapFor,
	recapOpen,
	recapReadable,
} from "./model.ts"

const at = (iso: string) => Date.parse(iso)
const watch = (key: string, minutes: number, iso: string, ep: string | null = null) => ({
	key,
	minutes,
	at: at(iso),
	episode: ep != null,
	origin: "single",
	ep,
})
const fact = (year: number, genres: string[] = ["Drama"], countries: string[] = ["US"]) => ({
	year,
	genres,
	countries,
})

function input(overrides: Partial<RecapInput> = {}): RecapInput {
	const scores = Array.from({ length: 24 }, (_, i) => ({
		key: "movie:" + (i + 1),
		score: (i % 10) + 1,
		// Two a month, a minute apart from anything else.
		at: Date.UTC(2026, i % 12, 3 + Math.floor(i / 12), 12, i),
	}))
	return {
		year: 2026,
		scores,
		imported: new Set(),
		facts: new Map(scores.map((s, i) => [s.key, fact(1990 + i)])),
		matches: new Map(),
		watches: [],
		finished: [],
		steps: [],
		people: null,
		home: null,
		tropes: { byTitle: new Map(), share: new Map() },
		...overrides,
	}
}

test("the recap opens on January 1 UTC for the whole previous year; local preview opens the current year early", () => {
	assert.equal(recapOpen(2026, at("2026-12-31T23:59:59Z"), false), "closed")
	assert.equal(recapOpen(2026, at("2027-01-01T00:00:00Z"), false), "open")
	assert.equal(recapOpen(2026, at("2026-12-13T00:00:00Z"), true), "preview")
	assert.equal(recapOpen(2027, at("2026-12-13T00:00:00Z"), true), "closed")
	assert.equal(recapOpen(Number.NaN, at("2027-06-01T00:00:00Z"), false), "closed")
	// 2026 is the first recap: earlier years never open, previews included.
	assert.equal(recapOpen(2025, at("2027-06-01T00:00:00Z"), false), "closed")
	assert.equal(recapOpen(2025, at("2025-06-01T00:00:00Z"), true), "closed")
})

test("counts titles first scored in the year, leaving out imports, bulk minutes and other years", () => {
	const base = input()
	const bulk = Array.from({ length: 60 }, (_, i) => ({
		key: "show:" + i,
		score: 7,
		at: at("2026-06-10T08:00:00Z") + i * 500,
	}))
	const r = buildRecap({
		...base,
		scores: [
			...base.scores,
			...bulk,
			{ key: "movie:900", score: 9, at: at("2026-07-01T00:00:00Z") },
			{ key: "movie:901", score: 10, at: at("2025-12-31T23:59:59Z") },
		],
		imported: new Set(["movie:900"]),
	})
	assert.equal(r.scored, 24)
	assert.deepEqual(r.months, [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2])
	assert.ok(!r.top5.some((t) => t.key === "movie:900" || t.key === "movie:901"))
})

test("top 5 is the highest scores of the year, ties broken by the later score", () => {
	const r = buildRecap(
		input({
			scores: [
				{ key: "movie:1", score: 10, at: at("2026-02-01T00:00:00Z") },
				{ key: "movie:2", score: 10, at: at("2026-03-01T00:00:00Z") },
				{ key: "movie:3", score: 9, at: at("2026-04-01T00:00:00Z") },
				{ key: "movie:4", score: 8, at: at("2026-05-01T00:00:00Z") },
				{ key: "movie:5", score: 8, at: at("2026-06-01T00:00:00Z") },
				{ key: "movie:6", score: 8, at: at("2026-07-01T00:00:00Z") },
			],
		}),
	)
	assert.deepEqual(
		r.top5.map((t) => t.key),
		["movie:2", "movie:1", "movie:3", "movie:6", "movie:5"],
	)
})

test("below 20 scores the recap is short: titles, top 5 and share only", () => {
	const base = input()
	const r = buildRecap({ ...base, scores: base.scores.slice(0, 19) })
	assert.equal(r.short, true)
	const view = recapFor(r, { viewer: "owner", visibility: DEFAULT_VISIBILITY, twinVisible: true })
	assert.deepEqual(
		view?.cards.map((c) => c.kind),
		["titles", "top", "share"],
	)
})

test("a full recap tells its story in order and skips facts it doesn't have", () => {
	const base = input()
	const r = buildRecap({
		...base,
		matches: new Map([["movie:9", 55]]),
		finished: [{ key: "show:5", at: at("2026-04-01T00:00:00Z") }],
		steps: [
			{
				badge: "scoring-scores",
				step: 1,
				at: at("2026-02-01T00:00:00Z"),
				byImport: false,
				backfilled: false,
			},
			{
				badge: "scoring-scores",
				step: 2,
				at: at("2026-03-01T00:00:00Z"),
				byImport: false,
				backfilled: false,
			},
			{
				badge: "scoring-scores",
				step: 3,
				at: at("2026-04-01T00:00:00Z"),
				byImport: true,
				backfilled: false,
			},
			{
				badge: "scoring-scores",
				step: 4,
				at: at("2025-02-01T00:00:00Z"),
				byImport: false,
				backfilled: false,
			},
			// The launch credited history silently: not a step reached this year.
			{
				badge: "time-traveler",
				step: 1,
				at: at("2026-12-12T00:00:00Z"),
				byImport: false,
				backfilled: true,
			},
		],
		people: { kind: "twin", userId: "u2", percent: 81, shared: 40, together: null },
	})
	// One mark per badge, at the highest step reached by hand in the year.
	assert.deepEqual(r.badges, [{ badge: "scoring-scores", step: 2, steps: 2 }])
	assert.deepEqual(r.surprise, { key: "movie:9", match: 55, score: 9 })
	const all = recapFor(r, { viewer: "owner", visibility: DEFAULT_VISIBILITY, twinVisible: true })
	assert.deepEqual(
		all?.cards.map((c) => c.kind),
		[
			"titles",
			"months",
			"genre",
			"decade",
			"back",
			"surprise",
			"shows",
			"people",
			"badges",
			"top",
			"share",
		],
	)
	const thin = buildRecap(base)
	assert.deepEqual(
		recapFor(thin, {
			viewer: "owner",
			visibility: DEFAULT_VISIBILITY,
			twinVisible: true,
		})?.cards.map((c) => c.kind),
		["titles", "months", "genre", "decade", "back", "top", "share"],
	)
})

test("the happy surprise is the lowest match below 60% that got an 8 or more", () => {
	const r = buildRecap(
		input({
			matches: new Map<string, number | null>([
				["movie:8", 58],
				["movie:9", 52],
				["movie:10", 50],
				["movie:20", 51],
			]),
		}),
	)
	// movie:10 scored 10 → match 50 wins; movie:20 scored 10 too but at 51.
	assert.deepEqual(r.surprise, { key: "movie:10", match: 50, score: 10 })
	assert.equal(buildRecap(input({ matches: new Map([["movie:9", 60]]) })).surprise, null)
})

test("furthest back, and first decades and countries next to earlier years", () => {
	const base = input()
	const facts = new Map(base.facts)
	facts.set("movie:1", fact(1943, ["Drama"], ["MA"]))
	facts.set("movie:500", fact(1995, ["Drama"], ["US"]))
	const r = buildRecap({
		...base,
		scores: [...base.scores, { key: "movie:500", score: 7, at: at("2024-05-01T00:00:00Z") }],
		facts,
	})
	assert.deepEqual(r.back?.oldest, { key: "movie:1", year: 1943 })
	assert.ok(r.back?.decades.includes(1940))
	assert.ok(!r.back?.decades.includes(1990))
	assert.deepEqual(r.back?.countries, ["MA"])
})

test("hours come from watches in the year that weren't imported", () => {
	const r = buildRecap(
		input({
			watches: [
				watch("movie:1", 120, "2026-03-01T00:00:00Z"),
				watch("show:2", 45, "2026-03-02T00:00:00Z", "1x1"),
				watch("show:2", 45, "2025-03-02T00:00:00Z", "1x2"),
				// A one-press Seen marks the whole show: no hours.
				{ ...watch("show:3", 45, "2026-03-03T00:00:00Z", "1x1"), origin: "seen" },
			],
		}),
	)
	assert.equal(r.minutes, 165)
	assert.equal(r.episodes, 1)
})

const data = (): RecapData =>
	buildRecap(
		input({
			finished: [{ key: "show:5", at: at("2026-04-01T00:00:00Z") }],
			steps: [
				{
					badge: "scoring-scores",
					step: 1,
					at: at("2026-02-01T00:00:00Z"),
					byImport: false,
					backfilled: false,
				},
			],
			people: { kind: "twin", userId: "u2", percent: 81, shared: 40, together: null },
			watches: [watch("movie:1", 120, "2026-03-01T00:00:00Z")],
		}),
	)

test("opted-out members see their own recap but can't share it; others never see it", () => {
	const out = setOptOut(DEFAULT_VISIBILITY, true)
	const own = recapFor(data(), { viewer: "owner", visibility: out, twinVisible: true })
	assert.ok(own && own.cards.length > 3)
	assert.equal(own?.canShare, false)
	assert.equal(recapFor(data(), { viewer: "member", visibility: out, twinVisible: true }), null)
	assert.equal(recapFor(data(), { viewer: "guest", visibility: out, twinVisible: true }), null)
	assert.equal(
		recapFor(data(), { viewer: "owner", visibility: DEFAULT_VISIBILITY, twinVisible: true })
			?.canShare,
		true,
	)
})

test("visitors see only the parts the member shares with them, and never the Share button", () => {
	const members = { ...DEFAULT_VISIBILITY, scores: "members" as const }
	assert.equal(recapFor(data(), { viewer: "guest", visibility: members, twinVisible: true }), null)
	const member = recapFor(data(), { viewer: "member", visibility: members, twinVisible: true })
	assert.ok(member)
	assert.equal(member?.canShare, false)
	const hidden = {
		...DEFAULT_VISIBILITY,
		hours: "me" as const,
		shows: "me" as const,
		badges: "members" as const,
	}
	const guest = recapFor(data(), { viewer: "guest", visibility: hidden, twinVisible: false })
	const kinds = guest?.cards.map((c) => c.kind) ?? []
	assert.ok(!kinds.includes("shows"))
	assert.ok(!kinds.includes("badges"))
	assert.ok(!kinds.includes("people"))
	const titles = guest?.cards.find((c) => c.kind === "titles")
	assert.equal(titles?.kind === "titles" && titles.minutes, null)
	// Scores hidden from members: no recap for them, even when other parts are shared.
	assert.equal(
		recapFor(data(), {
			viewer: "member",
			visibility: { ...DEFAULT_VISIBILITY, scores: "me" },
			twinVisible: true,
		}),
		null,
	)
})

test("the solo invitation card is the owner's alone", () => {
	const solo = buildRecap(input({ people: { kind: "solo" } }))
	const own = recapFor(solo, {
		viewer: "owner",
		visibility: DEFAULT_VISIBILITY,
		twinVisible: false,
	})
	assert.ok(own?.cards.some((c) => c.kind === "people"))
	const guest = recapFor(solo, {
		viewer: "guest",
		visibility: DEFAULT_VISIBILITY,
		twinVisible: false,
	})
	assert.ok(!guest?.cards.some((c) => c.kind === "people"))
})

test("a year with nothing scored has no cards", () => {
	const empty = buildRecap(input({ scores: [] }))
	assert.deepEqual(
		recapFor(empty, { viewer: "owner", visibility: DEFAULT_VISIBILITY, twinVisible: false })?.cards,
		[],
	)
})

test("only the owner, or a visitor the scores part reaches without an opt-out, may open a recap at all", () => {
	const out = setOptOut(DEFAULT_VISIBILITY, true)
	const members = { ...DEFAULT_VISIBILITY, scores: "members" as const }
	assert.equal(recapReadable("owner", out), true)
	assert.equal(recapReadable("member", out), false)
	assert.equal(recapReadable("guest", members), false)
	assert.equal(recapReadable("member", members), true)
	assert.equal(recapReadable("guest", DEFAULT_VISIBILITY), true)
})

test("the title most of you scored leaves out follows' imports and bulk minutes, and counts you once", () => {
	const t = Date.UTC(2026, 4, 1)
	const bulk = Array.from({ length: 60 }, (_, i) => ({
		user: "c",
		key: "movie:" + (i + 10),
		at: t,
	}))
	const best = mostScoredTogether(
		new Set(["movie:1", "movie:2", "movie:10"]),
		[
			{ user: "a", key: "movie:1", at: t },
			{ user: "b", key: "movie:1", at: t + 60_000 },
			{ user: "a", key: "movie:2", at: t + 120_000 },
			{ user: "b", key: "movie:2", at: t + 180_000 },
			{ user: "d", key: "movie:2", at: t + 240_000 },
			...bulk,
		],
		new Set(["d|movie:2", "b|movie:2"]),
	)
	// movie:2 has three follows but two came by import; movie:10 only through c's bulk minute.
	assert.deepEqual(best, { key: "movie:1", count: 3 })
	assert.equal(mostScoredTogether(new Set(["movie:9"]), [], new Set()), null)
})

test("Share your year shows only when a signed-out visitor could open the recap, as badge Share", () => {
	const share = (visibility: typeof DEFAULT_VISIBILITY) =>
		recapFor(data(), { viewer: "owner", visibility, twinVisible: false })?.canShare
	assert.equal(share(DEFAULT_VISIBILITY), true)
	assert.equal(share({ ...DEFAULT_VISIBILITY, scores: "members" }), false)
	assert.equal(share({ ...DEFAULT_VISIBILITY, scores: "me" }), false)
	assert.equal(share(setOptOut(DEFAULT_VISIBILITY, true)), false)
	assert.equal(
		recapFor(data(), { viewer: "member", visibility: DEFAULT_VISIBILITY, twinVisible: false })
			?.canShare,
		false,
	)
})

test("the people card says taste twin only at the Taste twins match level", () => {
	assert.deepEqual(peopleWords(93, 40, true), {
		heading: "Your taste twin this year",
		line: "93% match, Taste twins, over 40 titles in common.",
	})
	assert.equal(peopleWords(90, 12, false).heading, "Their taste twin this year")
	assert.deepEqual(peopleWords(82, 1, true), {
		heading: "The most similar taste you follow",
		line: "82% match, Like-minded, over 1 title in common.",
	})
	assert.equal(peopleWords(50, 9, false).heading, "The most similar taste they follow")
})

/** A year with every fun fact: 30 titles with all the catalog facts, watches, a Want to See wait and a 100-episode show. */
function rich(): RecapInput {
	const scores = Array.from({ length: 30 }, (_, i) => ({
		key: "movie:" + (i + 1),
		score: i === 0 ? 10 : (i % 9) + 1,
		at: Date.UTC(2026, i % 12, 3 + (i % 20), 12, i),
	}))
	const facts = new Map<string, TitleFact>(
		scores.map((s, i) => [
			s.key,
			{
				year: 1960 + i * 2,
				genres: ["Drama"],
				countries: [["US"], ["KR"], ["FR"], ["JP"]][i % 4],
				language: ["en", "ko", "fr", "ja"][i % 4],
				runtime: 80 + i * 5,
				everyone: 95 - i,
				everyoneVotes: 50_000,
				// The member sides with the critics every time.
				critics: s.score * 10,
				audience: s.score * 10 >= 50 ? s.score * 10 - 40 : s.score * 10 + 40,
				criticReviews: 40,
				audienceVotes: 9000,
				imdbVotes: 1000 + i * 1000,
				released: Date.UTC(2026, i % 12, 1),
				anime: i % 3 === 0,
				moods: ([["funny"], ["dark", "tense"], ["feelgood"]] as const)[i % 3].slice(),
				budget: (i + 1) * 1e6,
				revenue: i % 5 === 0 ? (i + 1) * 2e5 : (i + 1) * 3e6,
			},
		]),
	)
	facts.set("show:7", { year: 2010, genres: ["Drama"], countries: ["US"], episodes: 120 })
	const watches = [
		...Array.from({ length: 6 }, (_, i) => watch("movie:2", 100, `2026-02-0${i + 1}T20:00:00Z`)),
		watch("show:7", 40, "2026-02-07T21:00:00Z", "1x1"),
	]
	return {
		...input(),
		scores,
		facts,
		watches,
		finished: [{ key: "show:7", at: at("2026-04-01T00:00:00Z") }],
		home: "DE",
		tropes: {
			byTitle: new Map(scores.map((s) => [s.key, ["The Oner"]])),
			share: new Map([["The Oner", 0.01]]),
		},
	}
}

test("every fun fact has its place in the story, and secret cards are the rare ones", () => {
	const r = buildRecap(rich())
	const view = recapFor(r, { viewer: "owner", visibility: DEFAULT_VISIBILITY, twinVisible: false })
	assert.deepEqual(
		view?.cards.map((c) => c.kind),
		[
			"titles",
			"units",
			"months",
			"streak",
			"genre",
			"moods",
			"trope",
			"anime",
			"decade",
			"back",
			"passport",
			"runtime",
			"budget",
			"priciest",
			"boxOffice",
			"cheapGem",
			"blockbuster",
			"personality",
			"critics",
			"hotTake",
			"gem",
			"fast",
			"again",
			"shows",
			"centurion",
			"onlyTen",
			"top",
			"share",
		],
	)
	assert.deepEqual([...SECRET_KINDS].sort(), ["centurion", "onlyTen"])
})

test("visitors see a fun fact only when its part is shared with them", () => {
	const r = buildRecap(rich())
	const hidden = {
		...DEFAULT_VISIBILITY,
		hours: "me" as const,
		activity: "me" as const,
		seen: "me" as const,
		shows: "me" as const,
	}
	const guest = recapFor(r, { viewer: "guest", visibility: hidden, twinVisible: false })
	const kinds: string[] = guest?.cards.map((c) => c.kind) ?? []
	for (const k of ["units", "streak", "fast", "again", "shows", "centurion"])
		assert.ok(!kinds.includes(k), k)
	assert.ok(kinds.includes("personality") && kinds.includes("onlyTen"))
})

test("the saved recap stays far under CrateDB's 32 KB text limit", () => {
	const big = rich()
	const scores = Array.from({ length: 3000 }, (_, i) => ({
		key: "movie:" + (100000 + i),
		score: (i % 10) + 1,
		at: Date.UTC(2026, i % 12, 1 + (i % 27), i % 24, i % 60),
	}))
	const facts = new Map(big.facts)
	const like = big.facts.get("movie:3") as TitleFact
	for (const s of scores) facts.set(s.key, { ...like, countries: ["US", "GB", "FR"] })
	const r = buildRecap({ ...big, scores: [...big.scores, ...scores], facts })
	assert.ok(JSON.stringify(r).length < 8_000, String(JSON.stringify(r).length))
})

test("a recap is built in the version the loader reads back from storage", () => {
	assert.equal(RECAP_VERSION, 5)
	assert.equal(buildRecap(input()).v, RECAP_VERSION)
})

test("the recap's watches keep every year, so a rewatch of last year's film is Again", () => {
	const row = (iso: string | null, origin = "single") => ({
		key: "movie:2",
		show: false,
		season: null,
		episode: null,
		origin,
		at: iso == null ? null : at(iso),
		minutes: 100,
	})
	const watches = recapWatches([
		row("2025-11-01T20:00:00Z"),
		row("2026-03-01T20:00:00Z"),
		row(null),
		{ ...row("2026-04-01T20:00:00Z"), key: "show:9", show: true, season: 1, episode: 3 },
	])
	assert.equal(watches.length, 3)
	assert.equal(watches[2].ep, "1x3")
	const r = buildRecap({ ...rich(), watches })
	assert.deepEqual(r.again, { count: 1, top: { key: "movie:2", times: 2 }, keys: ["movie:2"] })
	// Last year's watch adds no hours to this year.
	assert.equal(r.minutes, 200)
})

test("a visitor's passport never carries the member's home country", () => {
	const r = buildRecap({ ...rich(), home: "KR" })
	const passport = (viewer: "owner" | "member" | "guest") => {
		const card = recapFor(r, {
			viewer,
			visibility: DEFAULT_VISIBILITY,
			twinVisible: false,
		})?.cards.find((c) => c.kind === "passport")
		return card?.kind === "passport" ? card.fact : null
	}
	assert.equal(passport("owner")?.home, "KR")
	assert.equal(passport("owner")?.abroad?.code, "FR")
	for (const viewer of ["member", "guest"] as const) {
		assert.equal(passport(viewer)?.home, null, viewer)
		// Beyond the US alone: skipping an unnamed home would hint at it.
		assert.equal(passport(viewer)?.abroad?.code, "KR", viewer)
		assert.ok(!JSON.stringify(passport(viewer)).includes('"home":"KR"'), viewer)
	}
})

test("the year's catalog facts are read for its scored titles and the shows finished in it, nothing older", () => {
	const keys = factKeys(
		[
			{ key: "movie:1", at: at("2026-02-01T00:00:00Z") },
			{ key: "movie:1", at: at("2026-03-01T00:00:00Z") },
		],
		[
			{ key: "show:2", at: at("2026-05-01T00:00:00Z") },
			{ key: "show:3", at: at("2025-12-31T23:59:59Z") },
			{ key: "show:4", at: at("2027-01-01T00:00:00Z") },
		],
		2026,
	)
	assert.deepEqual(keys, ["movie:1", "show:2"])
})

test("without the catalog's trope counts the trope card is left out and the recap isn't frozen", () => {
	const r = buildRecap({ ...rich(), tropes: null })
	assert.equal(r.trope, null)
	assert.equal(freezable({ own: true, deployed: true, tropesReady: false }), false)
	assert.equal(freezable({ own: true, deployed: true, tropesReady: true }), true)
	// Only the member's own open on a deployed server ever freezes it.
	assert.equal(freezable({ own: false, deployed: true, tropesReady: true }), false)
	assert.equal(freezable({ own: true, deployed: false, tropesReady: true }), false)
	assert.ok(buildRecap(rich()).trope)
})
