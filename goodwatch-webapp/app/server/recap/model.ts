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
import { matchTier } from "../../domain/profile-taste.ts"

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
 * A year's recap opens on January 1 UTC of the next year and covers the whole year (Q34). A local preview (never in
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

export type TitleFact = { year: number | null; genres: string[]; countries: string[] }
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
	/** The match when the title was scored (member activity), else today's (Q33); null without one. */
	matches: ReadonlyMap<string, number | null>
	/** Watches with a date in any year, imports already left out, with their length in minutes. */
	watches: { minutes: number; at: number; episode: boolean }[]
	/** Shows that reached Seen by rule 2 (domain/hand-counted.ts), with when. */
	finished: { key: string; at: number }[]
	/** Badge steps; `backfilled`: credited silently from history at the badges launch, not reached that day. */
	steps: { badge: string; step: number; at: number; byImport: boolean; backfilled: boolean }[]
	/** The person you follow with the closest taste, "solo" without follows, null when no match could be made. */
	people: People | null
}

/** What is stored on first open (user_setting `recap:<year>`) and never recomputed. Keys only; titles resolve on view. */
export interface RecapData {
	v: 1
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
	const watched = input.watches.filter((w) => inYear(w.at, year))

	return {
		v: 1,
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
	}
}

export type RecapCard =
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
	| Exclude<RecapCard, { kind: "people" }>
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
 * Whether a viewer may open a member's recap at all: the owner always, opted out or not; others need the scores part and
 * no opt-out. Checked before anything is counted or stored, so a visitor who can't see it never freezes it.
 */
export function recapReadable(viewer: ProfileViewer, visibility: ProfileVisibility) {
	return viewer === "owner" || (!isOptedOut(visibility) && canSee(visibility, "scores", viewer))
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
	const cards: (RecapCard | null)[] = [
		{
			kind: "titles",
			scored: data.scored,
			minutes: hours ? data.minutes : null,
			episodes: hours ? data.episodes : null,
		},
	]
	if (!data.short)
		cards.push(
			{ kind: "months", months: data.months },
			data.genre && { kind: "genre", genre: data.genre },
			data.back && { kind: "back", back: data.back },
			data.surprise && { kind: "surprise", surprise: data.surprise },
		)
	cards.push(data.top5.length ? { kind: "top", top5: data.top5 } : null)
	if (!data.short) {
		const people = data.people
		cards.push(
			see("shows") && data.shows.count
				? { kind: "shows", count: data.shows.count, keys: data.shows.keys }
				: null,
			people &&
				((people.kind === "twin" && access.twinVisible) || (people.kind === "solo" && owner))
				? { kind: "people", people }
				: null,
			see("badges") && data.badges.length ? { kind: "badges", badges: data.badges } : null,
		)
	}
	cards.push({ kind: "share", top5: data.top5 })
	return { cards: cards.filter((c): c is RecapCard => !!c), canShare }
}
