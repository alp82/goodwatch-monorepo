// A member's year on GoodWatch as story cards (docs/implementation/community-badges/README.md, Recap). Pure: what the
// recap counts from a member's rows, and which cards a viewer may see. The loader (recap.server.ts) reads the rows,
// freezes the first result and resolves titles for the cards this returns.
import {
	type ProfileViewer,
	type ProfileVisibility,
	canSee,
	isOptedOut,
} from "../../domain/profile.ts"
import { byHand } from "../../domain/hand-counted.ts"
import type { MoodKey } from "../../domain/moods.ts"
import { matchTier } from "../../domain/profile-taste.ts"
import {
	againOf,
	animeOf,
	centurionOf,
	criticsOf,
	decadeOf,
	gemOf,
	hotTakeOf,
	moodsOf,
	onlyTenOf,
	passportOf,
	personalityOf,
	runtimeOf,
	streakOf,
	budgetOf,
	cheapGemOf,
	fastOf,
	littleFilmOf,
	priciestOf,
	boxOfficeOf,
	blockbusterOf,
	tropeOf,
} from "./fun-facts.ts"

/** The first recap is 2026's, opening 2027-01-01: earlier years lack the follows and member activity it tells. */
export const FIRST_RECAP_YEAR = 2026
/** Fewer titles than this in a year get the short recap (titles, top 5, share). */
export const SHORT_BELOW = 20
/** The happy surprise: a match below 60% (the Outside your usual band) that got an 8 or more. */
export const SURPRISE_BELOW = 60
export const SURPRISE_SCORE = 8
/** A top genre needs at least this many titles to be "your genre". */
const GENRE_MIN = 3

const yearStart = (year: number) => Date.UTC(year, 0, 1)
const inYear = (at: number, year: number) => at >= yearStart(year) && at < yearStart(year + 1)

/**
 * A year's recap opens on January 1 UTC of the next year and covers the whole year. A local preview (never in
 * production) opens the current year early, counted up to now and never stored.
 */
export function recapOpen(
	year: number,
	now: number,
	preview: boolean,
): "open" | "preview" | "closed" {
	if (!Number.isInteger(year) || year < FIRST_RECAP_YEAR) return "closed"
	if (now >= yearStart(year + 1)) return "open"
	if (preview && now >= yearStart(year)) return "preview"
	return "closed"
}

/** What the recap knows of a title. The optional facts are read for the year's titles only (fun-facts.ts). */
export type TitleFact = {
	year: number | null
	genres: string[]
	countries: string[]
	/** Film runtime in minutes. */
	runtime?: number | null
	language?: string | null
	/** Everyone: the GoodWatch score, 0-100, and the votes behind it. */
	everyone?: number | null
	everyoneVotes?: number | null
	/** The critics' and audiences' scores, 0-100, and the reviews and ratings behind them. */
	critics?: number | null
	audience?: number | null
	criticReviews?: number | null
	audienceVotes?: number | null
	imdbVotes?: number | null
	/** Release (film) or first air date (show). */
	released?: number | null
	anime?: boolean
	/** The moods the title analysis puts it in (domain/moods.ts). */
	moods?: MoodKey[]
	/** A show's episode count. */
	episodes?: number | null
	/** A film's budget and worldwide box office in US dollars (TMDB), when known. */
	budget?: number | null
	revenue?: number | null
}

/** A dated watch, imports already left out. `origin` "seen" is a one-press Seen; `ep` is "1x3" for an episode. */
export type RecapWatch = {
	key: string
	minutes: number
	at: number
	episode: boolean
	origin: string
	ep: string | null
}

/** A watch log row as the loader reads it: `at` is its watched date (null when undated), `minutes` its length. */
export type WatchRow = {
	key: string
	show: boolean
	season: number | null
	episode: number | null
	origin: string
	at: number | null
	minutes: number
}

/** The recap's watches: every dated one, of any year, since Again counts a rewatch of an earlier year's watch. */
export function recapWatches(rows: WatchRow[]): RecapWatch[] {
	return rows.flatMap((w) =>
		w.at == null
			? []
			: [
					{
						key: w.key,
						origin: w.origin,
						at: w.at,
						episode: w.show,
						minutes: w.minutes,
						ep: w.show && w.season != null && w.episode != null ? `${w.season}x${w.episode}` : null,
					},
				],
	)
}
export type People =
	| {
			kind: "twin"
			userId: string
			percent: number
			shared: number
			together: { key: string; count: number } | null
	  }
	| { kind: "solo" }

export interface RecapInput {
	year: number
	/** Every current score of the member, any year; `key` is "movie:603", `at` when it was first scored. */
	scores: { key: string; score: number; at: number }[]
	/** Title keys an import wrote. */
	imported: ReadonlySet<string>
	facts: ReadonlyMap<string, TitleFact>
	/** The match when the title was scored (member activity), else today's; null without one. */
	matches: ReadonlyMap<string, number | null>
	/** Watches with a date in any year, imports already left out, with their length in minutes. */
	watches: RecapWatch[]
	/** Shows that reached Seen by rule 2 (domain/hand-counted.ts), with when. */
	finished: { key: string; at: number }[]
	/** Badge steps; `backfilled`: credited silently from history at the badges launch, not reached that day. */
	steps: { badge: string; step: number; at: number; byImport: boolean; backfilled: boolean }[]
	/** The person you follow with the closest taste, "solo" without follows, null when no match could be made. */
	people: People | null
	/** The member's country (their streaming country), for the passport. */
	home: string | null
	/** Tropes of the year's 8+ titles, and each trope's share of catalog titles with tropes. */
	tropes: {
		byTitle: ReadonlyMap<string, readonly string[]>
		share: ReadonlyMap<string, number>
	} | null
}

/** The stored recap's shape version: a stored value of another version is counted again (and never stored over). */
export const RECAP_VERSION = 6

/** What is stored on first open (user_setting `recap:<year>`) and never recomputed. Keys only; titles resolve on view. */
export interface RecapData {
	v: typeof RECAP_VERSION
	year: number
	short: boolean
	scored: number
	minutes: number
	episodes: number
	months: number[]
	genre: { name: string; count: number; last: number; keys: string[] } | null
	back: { oldest: { key: string; year: number }; decades: number[]; countries: string[] } | null
	surprise: { key: string; match: number; score: number } | null
	top5: { key: string; score: number }[]
	shows: { count: number; keys: string[] }
	people: People | null
	/** One per badge: the highest step reached in the year, and how many steps of it were. */
	badges: { badge: string; step: number; steps: number }[]
	// Fun facts (fun-facts.ts): null when the year's data is too thin for the card.
	personality: ReturnType<typeof personalityOf>
	hotTake: ReturnType<typeof hotTakeOf>
	decade: ReturnType<typeof decadeOf>
	passport: ReturnType<typeof passportOf>
	trope: ReturnType<typeof tropeOf>
	gem: ReturnType<typeof gemOf>
	fast: ReturnType<typeof fastOf>
	streak: ReturnType<typeof streakOf>
	onlyTen: ReturnType<typeof onlyTenOf>
	centurion: ReturnType<typeof centurionOf>
	again: ReturnType<typeof againOf>
	runtime: ReturnType<typeof runtimeOf>
	critics: ReturnType<typeof criticsOf>
	moods: ReturnType<typeof moodsOf>
	anime: ReturnType<typeof animeOf>
	budget: ReturnType<typeof budgetOf>
	cheapGem: ReturnType<typeof cheapGemOf>
	priciest: ReturnType<typeof priciestOf>
	boxOffice: ReturnType<typeof boxOfficeOf>
	littleFilm: ReturnType<typeof littleFilmOf>
	blockbuster: ReturnType<typeof blockbusterOf>
}

function topCount(counts: Map<string, number>) {
	return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? null
}

function badgesOf(steps: RecapInput["steps"]) {
	const out = new Map<string, { badge: string; step: number; steps: number; at: number }>()
	for (const s of [...steps].sort((a, b) => a.at - b.at)) {
		const prior = out.get(s.badge)
		out.set(s.badge, {
			badge: s.badge,
			step: Math.max(s.step, prior?.step ?? 0),
			steps: (prior?.steps ?? 0) + 1,
			at: s.at,
		})
	}
	return [...out.values()].map(({ badge, step, steps }) => ({ badge, step, steps }))
}

export function buildRecap(input: RecapInput): RecapData {
	const { year } = input
	const imported = new Set([...input.imported].map((key) => "me|" + key))
	const hand = byHand(
		input.scores.map((s) => ({ ...s, user: "me" })),
		imported,
	)
	const mine = hand.filter((s) => inYear(s.at, year))
	const before = input.scores.filter((s) => s.at < yearStart(year))
	const lastYear = hand.filter((s) => inYear(s.at, year - 1))

	const months = Array.from({ length: 12 }, () => 0)
	for (const s of mine) months[new Date(s.at).getUTCMonth()]++

	const genres = (rows: { key: string }[]) => {
		const counts = new Map<string, number>()
		for (const r of rows)
			for (const g of input.facts.get(r.key)?.genres ?? []) counts.set(g, (counts.get(g) ?? 0) + 1)
		return counts
	}
	const top = topCount(genres(mine))
	const genre =
		top && top[1] >= GENRE_MIN
			? {
					name: top[0],
					count: top[1],
					last: genres(lastYear).get(top[0]) ?? 0,
					keys: mine
						.filter((s) => input.facts.get(s.key)?.genres.includes(top[0]))
						.sort((a, b) => b.score - a.score || b.at - a.at)
						.slice(0, 3)
						.map((s) => s.key),
				}
			: null

	let oldest: { key: string; year: number } | null = null
	for (const s of mine) {
		const y = input.facts.get(s.key)?.year
		if (y && (!oldest || y < oldest.year)) oldest = { key: s.key, year: y }
	}
	const decade = (y: number) => Math.floor(y / 10) * 10
	const earlierDecades = new Set<number>()
	const earlierCountries = new Set<string>()
	for (const s of before) {
		const f = input.facts.get(s.key)
		if (f?.year) earlierDecades.add(decade(f.year))
		for (const c of f?.countries ?? []) earlierCountries.add(c)
	}
	const decades = new Set<number>()
	const countries = new Map<string, number>()
	for (const s of mine) {
		const f = input.facts.get(s.key)
		if (f?.year && !earlierDecades.has(decade(f.year))) decades.add(decade(f.year))
		for (const c of f?.countries ?? [])
			if (!earlierCountries.has(c)) countries.set(c, (countries.get(c) ?? 0) + 1)
	}

	let surprise: RecapData["surprise"] = null
	for (const s of [...mine].sort((a, b) => b.at - a.at)) {
		const match = input.matches.get(s.key)
		if (s.score < SURPRISE_SCORE || match == null || match >= SURPRISE_BELOW) continue
		if (!surprise || match < surprise.match) surprise = { key: s.key, match, score: s.score }
	}

	const shows = new Map<string, number>()
	for (const f of input.finished) if (inYear(f.at, year)) shows.set(f.key, f.at)
	// A one-press Seen marks a whole show watched at once: no hours from it.
	const watched = input.watches.filter((w) => inYear(w.at, year) && w.origin !== "seen")

	return {
		v: RECAP_VERSION,
		year,
		short: mine.length < SHORT_BELOW,
		scored: mine.length,
		minutes: watched.reduce((sum, w) => sum + w.minutes, 0),
		episodes: watched.filter((w) => w.episode).length,
		months,
		genre,
		back: oldest
			? {
					oldest,
					decades: [...decades].sort((a, b) => a - b),
					countries: [...countries]
						.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
						.slice(0, 3)
						.map(([c]) => c),
				}
			: null,
		surprise,
		top5: [...mine]
			.sort((a, b) => b.score - a.score || b.at - a.at)
			.slice(0, 5)
			.map(({ key, score }) => ({ key, score })),
		shows: {
			count: shows.size,
			keys: [...shows]
				.sort((a, b) => b[1] - a[1])
				.slice(0, 5)
				.map(([key]) => key),
		},
		people: input.people,
		badges: badgesOf(input.steps.filter((s) => !s.byImport && !s.backfilled && inYear(s.at, year))),
		personality: personalityOf(mine, input.facts),
		hotTake: hotTakeOf(mine, input.facts),
		decade: decadeOf(mine, input.facts),
		passport: passportOf(mine, input.facts, input.home),
		trope: input.tropes ? tropeOf(mine, input.tropes) : null,
		gem: gemOf(mine, input.facts),
		fast: fastOf(mine, input.watches, input.facts, year),
		streak: streakOf(mine, input.watches, year),
		onlyTen: onlyTenOf(mine, input.facts),
		centurion: centurionOf(input.finished, input.facts, year),
		again: againOf(input.watches, year),
		runtime: runtimeOf(mine, input.facts),
		critics: criticsOf(mine, input.facts),
		moods: moodsOf(mine, input.facts),
		anime: animeOf(mine, input.facts),
		budget: budgetOf(mine, input.facts),
		cheapGem: cheapGemOf(mine, input.facts),
		priciest: priciestOf(mine, input.facts),
		boxOffice: boxOfficeOf(mine, input.facts),
		littleFilm: littleFilmOf(mine, input.facts),
		blockbuster: blockbusterOf(mine, input.facts),
	}
}

/**
 * The titles whose catalog facts the fun facts read (TitleFact's optional fields): the year's scored titles and the shows
 * finished in the year, each once.
 */
export function factKeys(
	scored: { key: string; at: number }[],
	finished: { key: string; at: number }[],
	year: number,
) {
	return [
		...new Set([
			...scored.filter((s) => inYear(s.at, year)).map((s) => s.key),
			...finished.filter((f) => inYear(f.at, year)).map((f) => f.key),
		]),
	]
}

/**
 * Whether a counted recap is stored for good: only the member's own open on a deployed server, and only once the
 * catalog's trope counts were there (without them the trope card is missing, so a later open counts it again).
 */
export function freezable(open: { own: boolean; deployed: boolean; tropesReady: boolean }) {
	return open.own && open.deployed && open.tropesReady
}

/** The fun facts that make a card of their own, as `{ kind, fact }`. */
export const FACT_KINDS = [
	"personality",
	"hotTake",
	"decade",
	"passport",
	"trope",
	"gem",
	"fast",
	"streak",
	"onlyTen",
	"centurion",
	"again",
	"runtime",
	"critics",
	"moods",
	"anime",
	"budget",
	"cheapGem",
	"priciest",
	"boxOffice",
	"littleFilm",
	"blockbuster",
] as const
export type FactKind = (typeof FACT_KINDS)[number]
export type FactCard = { [K in FactKind]: { kind: K; fact: NonNullable<RecapData[K]> } }[FactKind]
/** Secret cards: they appear only for a rare pattern, and say so. */
export const SECRET_KINDS: ReadonlySet<string> = new Set<FactKind>(["onlyTen", "centurion"])
/** Hours in other units need 10 hours of dated watches. */
export const UNITS_MINUTES = 600

export type RecapCard =
	| FactCard
	| { kind: "units"; minutes: number }
	| { kind: "titles"; scored: number; minutes: number | null; episodes: number | null }
	| { kind: "months"; months: number[] }
	| { kind: "genre"; genre: NonNullable<RecapData["genre"]> }
	| { kind: "back"; back: NonNullable<RecapData["back"]> }
	| { kind: "surprise"; surprise: NonNullable<RecapData["surprise"]> }
	| { kind: "top"; top5: RecapData["top5"] }
	| { kind: "shows"; count: number; keys: string[] }
	| { kind: "people"; people: People }
	| { kind: "badges"; badges: RecapData["badges"] }
	| { kind: "share"; top5: RecapData["top5"] }

/** A card as the page gets it: the people card names its person by handle (loaded apart), never by internal id. */
export type RecapPageCard =
	| Exclude<RecapCard, { kind: "people" | "trope" }>
	| { kind: "trope"; fact: NonNullable<RecapData["trope"]>; about: string | null }
	| {
			kind: "people"
			people: Exclude<People, { kind: "twin" }> | Omit<Extract<People, { kind: "twin" }>, "userId">
	  }

export interface RecapAccess {
	viewer: ProfileViewer
	visibility: ProfileVisibility
	/** The person in the people card still shares scores with this viewer and neither has blocked the other. */
	twinVisible: boolean
}

/**
 * Whether a viewer may open a member's recap at all: the owner always, opted out or not; others need no opt-out (scores
 * show wherever the profile does, Q97). Checked before anything is counted or stored, so a visitor who can't see it
 * never freezes it.
 */
export function recapReadable(viewer: ProfileViewer, visibility: ProfileVisibility) {
	return viewer === "owner" || !isOptedOut(visibility)
}

/**
 * The title most of you scored in the year: each person you follow who scored one of your titles by hand adds one to
 * it, you count once. `scores` are the follows' scores in the year, `imported` holds "user|key" an import wrote.
 */
export function mostScoredTogether(
	mine: ReadonlySet<string>,
	scores: { user: string; key: string; at: number }[],
	imported: ReadonlySet<string>,
): { key: string; count: number } | null {
	const counts = new Map<string, number>()
	for (const s of byHand(scores, imported))
		if (mine.has(s.key)) counts.set(s.key, (counts.get(s.key) ?? 1) + 1)
	const best = topCount(counts)
	return best ? { key: best[0], count: best[1] } : null
}

/**
 * The people card's words: "taste twin" only at the Taste twins match level, otherwise the most similar taste among the
 * people followed; the line gives the Member match, its level and the titles in common.
 */
export function peopleWords(percent: number, shared: number, owner: boolean) {
	const tier = matchTier(percent)
	const heading =
		tier === "Taste twins"
			? `${owner ? "Your" : "Their"} taste twin this year`
			: `The most similar taste ${owner ? "you" : "they"} follow`
	return {
		heading,
		line: `${percent}% match, ${tier}, over ${shared} ${shared === 1 ? "title" : "titles"} in common.`,
	}
}

/**
 * The cards a viewer may see, checked on every view: the owner sees all of their recap, opted out or not, and may share
 * it when a signed-out visitor could open it. Others need `recapReadable`; each card then needs its own part. Null: not
 * for this viewer.
 */
export function recapFor(
	data: RecapData,
	access: RecapAccess,
): { cards: RecapCard[]; canShare: boolean } | null {
	const { viewer, visibility } = access
	const owner = viewer === "owner"
	const see = (part: Parameters<typeof canSee>[1]) => canSee(visibility, part, viewer)
	if (!recapReadable(viewer, visibility)) return null
	// As badge Share: only a link a signed-out visitor can open, and whose preview shows the top 5.
	const canShare = owner && recapReadable("guest", visibility)
	if (!data.scored) return { cards: [], canShare: false }
	const hours = see("hours")
	// Facts from scores show to everyone who opens the recap; the others need their part.
	const fact = <K extends FactKind>(kind: K, part?: Parameters<typeof canSee>[1]) => {
		const value = data[kind]
		return value != null && (!part || see(part)) ? ({ kind, fact: value } as FactCard) : null
	}
	const titles: RecapCard = {
		kind: "titles",
		scored: data.scored,
		minutes: hours ? data.minutes : null,
		episodes: hours ? data.episodes : null,
	}
	if (data.short) {
		const cards: (RecapCard | null)[] = [
			titles,
			data.top5.length ? { kind: "top", top5: data.top5 } : null,
		]
		cards.push({ kind: "share", top5: data.top5 })
		return { cards: cards.filter((c): c is RecapCard => !!c), canShare }
	}
	// The member's country is their own (a public view drops it): others get the most visited beyond the US alone.
	const passport: RecapCard | null = data.passport
		? {
				kind: "passport",
				fact: owner
					? data.passport
					: {
							...data.passport,
							home: null,
							abroad: data.passport.stamps.find((s) => s.code !== "US") ?? null,
						},
			}
		: null
	const people = data.people
	// The story: how much, when, what kind, from where and when, how you score, what surprised you, how you watch, who
	// with, what you earned, and your best.
	const cards: (RecapCard | null)[] = [
		titles,
		hours && data.minutes >= UNITS_MINUTES ? { kind: "units", minutes: data.minutes } : null,
		{ kind: "months", months: data.months },
		fact("streak", "activity"),
		data.genre && { kind: "genre", genre: data.genre },
		fact("moods"),
		fact("trope"),
		fact("anime"),
		fact("decade"),
		data.back && { kind: "back", back: data.back },
		passport,
		fact("runtime"),
		fact("budget"),
		fact("priciest"),
		fact("boxOffice"),
		fact("littleFilm"),
		fact("cheapGem"),
		fact("blockbuster"),
		fact("personality"),
		fact("critics"),
		fact("hotTake"),
		data.surprise && { kind: "surprise", surprise: data.surprise },
		fact("gem"),
		fact("fast", "seen"),
		fact("again", "seen"),
		see("shows") && data.shows.count
			? { kind: "shows", count: data.shows.count, keys: data.shows.keys }
			: null,
		fact("centurion", "shows"),
		people && ((people.kind === "twin" && access.twinVisible) || (people.kind === "solo" && owner))
			? { kind: "people", people }
			: null,
		see("badges") && data.badges.length ? { kind: "badges", badges: data.badges } : null,
		fact("onlyTen"),
		data.top5.length ? { kind: "top", top5: data.top5 } : null,
	]
	cards.push({ kind: "share", top5: data.top5 })
	return { cards: cards.filter((c): c is RecapCard => !!c), canShare }
}
