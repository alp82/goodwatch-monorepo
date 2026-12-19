// The /community Overview's week, counted from the guest's Everyone feed (readPublicWeek in activity.server.ts): what
// members rated, loved and finished since Monday, the ratings by score for the header, and one review to quote.
// overview.server.ts reads and caches it; this file is pure, so plain Node runs its tests.
//
// Privacy: only rows a guest may see reach this module, so every face, title and score here is already public on
// Activity. The headline totals come from weekStats (anonymous counts that include private members, each needing ten
// members); without them the headline counts the public rows.
import type { ActivityItem, ActivityKind } from "../../domain/activity.ts"
import type { ProfileShell } from "../../domain/profile.ts"

export type Face = { handle: string; avatar: ProfileShell["avatar"] | null }

/** One event of the public feed, with its member's face. */
export type WeekRow = Face & {
	id: string
	kind: ActivityKind
	at: number
	items: ActivityItem[]
	href?: string
	review?: string | null
	spoiler?: boolean
}

/** A title several members rated or finished this week: their faces, how many, and their average score. */
export type TitleTally = ActivityItem & { members: number; average: number | null; faces: Face[] }

/** One member's rating of one title, for the header's score columns. */
export type RainCard = ActivityItem & Face & { score: number }

export type QuotedReview = Face & {
	at: number
	text: string
	href: string
	title: ActivityItem
	/** The review is about one of the week's most watched titles. */
	mostWatched: boolean
}

export type WeekOverview = {
	/** Monday 00:00 UTC, epoch ms. */
	since: number
	/** The headline: members who did anything this week, and the titles they rated. */
	members: number
	ratings: number
	/** Members whose ratings a guest may see this week. */
	publicRaters: number
	/** Public scores this week: index 0 holds the 1s, index 9 the 10s. */
	scores: number[]
	average: number | null
	/** Public cards by score: index 0 holds the 1s, index 9 the 10s. */
	rain: RainCard[][]
	mostWatched: TitleTally[]
	mostLoved: TitleTally[]
	finished: ActivityItem[]
	/** Reviews written this week. */
	reviews: number
	review: QuotedReview | null
	/** The newest public ratings this week, newest first (the Activity link card reads them). */
	newest: WeekRow[]
}

/** Titles a tally lists, faces a title keeps, cards a score column keeps, shows the finished row keeps. */
export const TOP_TITLES = 8
export const TITLE_FACES = 8
export const RAIN_CARDS = 14
export const FINISHED_SHOWS = 60
/** A title needs this many members to be one "everyone" watched or loved. */
export const TALLY_MEMBERS = 2
/** The score from which a rating counts as loved. */
export const LOVED_SCORE = 8

const round1 = (n: number) => Math.round(n * 10) / 10
const scoreOf = (n: number) => Math.min(10, Math.max(1, Math.round(n)))
const onTitles = (rows: WeekRow[]) =>
	rows.filter((r) => r.kind === "rated" || r.kind === "finished")

/**
 * The titles the most members rated or finished (with `loved`, only ratings of 8 or more), each member once per title,
 * most members first, then most scores; ties keep the newest first.
 */
export function tallyTitles(rows: WeekRow[], loved = false): TitleTally[] {
	const groups = new Map<
		string,
		{ item: ActivityItem; people: Map<string, Face>; scores: Map<string, number> }
	>()
	for (const r of onTitles(rows))
		for (const item of r.items) {
			if (loved && (item.score ?? 0) < LOVED_SCORE) continue
			const group = groups.get(item.href) ?? { item, people: new Map(), scores: new Map() }
			if (!group.people.has(r.handle))
				group.people.set(r.handle, { handle: r.handle, avatar: r.avatar })
			if (item.score != null && !group.scores.has(r.handle)) group.scores.set(r.handle, item.score)
			groups.set(item.href, group)
		}
	return [...groups.values()]
		.filter((g) => g.people.size >= TALLY_MEMBERS)
		.sort((a, b) => b.people.size - a.people.size || b.scores.size - a.scores.size)
		.slice(0, TOP_TITLES)
		.map(({ item, people, scores }) => {
			const all = [...scores.values()]
			return {
				title: item.title,
				href: item.href,
				poster: item.poster,
				score: null,
				members: people.size,
				average: all.length ? round1(all.reduce((a, b) => a + b, 0) / all.length) : null,
				faces: [...people.values()].slice(0, TITLE_FACES),
			}
		})
}

/** This week's public ratings, one per member and title (a re-rating counts once, as the latest score). */
function ratings(rows: WeekRow[]): RainCard[] {
	const seen = new Set<string>()
	const out: RainCard[] = []
	for (const r of rows) {
		if (r.kind !== "rated") continue
		for (const item of r.items) {
			const key = `${item.href}|${r.handle}`
			if (item.score == null || item.score < 1 || seen.has(key)) continue
			seen.add(key)
			out.push({ ...item, score: item.score, handle: r.handle, avatar: r.avatar })
		}
	}
	return out
}

/** How many public ratings got each score: index 0 holds the 1s, index 9 the 10s. */
export function scoreSpread(rows: WeekRow[]): number[] {
	const spread = Array.from({ length: 10 }, () => 0)
	for (const card of ratings(rows)) spread[scoreOf(card.score) - 1]++
	return spread
}

/** Puts a card as late in the column as it can go without a title next to itself; false when no place is free. */
function place(list: RainCard[], card: RainCard) {
	for (let at = list.length; at >= 0; at--)
		if (list[at - 1]?.href !== card.href && list[at]?.href !== card.href) {
			list.splice(at, 0, card)
			return true
		}
	return false
}

/**
 * The header's score columns: per score, the posters members gave it, members taking turns so no column runs one face
 * after another. The members with the fewest ratings of a score go first in each round, so a single rating is never
 * pushed out of view, and a title never follows itself. Index 0 holds the 1s, index 9 the 10s.
 */
export function rainByScore(rows: WeekRow[]): RainCard[][] {
	const cards = ratings(rows).filter((c) => c.poster)
	return Array.from({ length: 10 }, (_, i) => {
		const members = new Map<string, RainCard[]>()
		for (const c of cards)
			if (scoreOf(c.score) === i + 1) members.set(c.handle, [...(members.get(c.handle) ?? []), c])
		const queues = [...members.values()].sort((a, b) => a.length - b.length)
		const list: RainCard[] = []
		// A card with no free place waits for the next one to make room, and goes at the end if none does.
		const waiting: RainCard[] = []
		for (let round = 0; queues.some((q) => q.length > round); round++)
			for (const q of queues) {
				const card = q[round]
				if (!card) continue
				if (!place(list, card)) waiting.push(card)
				else
					for (let i = 0; i < waiting.length; i++)
						if (place(list, waiting[i])) waiting.splice(i--, 1)
			}
		return [...list, ...waiting].slice(0, RAIN_CARDS)
	})
}

/**
 * The review to quote: never one hidden behind a spoiler warning; one about a title of the week's most watched when
 * there is one, else the newest.
 */
export function pickReview(rows: WeekRow[], mostWatched: TitleTally[]): QuotedReview | null {
	const watched = new Set(mostWatched.map((t) => t.href))
	const quotable = rows.filter((r) => r.kind === "review" && r.review && !r.spoiler && r.items[0])
	const pick = quotable.find((r) => watched.has(r.items[0].href)) ?? quotable[0]
	if (!pick?.review) return null
	const title = pick.items[0]
	return {
		handle: pick.handle,
		avatar: pick.avatar,
		at: pick.at,
		text: pick.review,
		href: pick.href ?? title.href,
		title,
		mostWatched: watched.has(title.href),
	}
}

/** The shows members finished this week, each once, newest first. */
export function finishedShows(rows: WeekRow[]): ActivityItem[] {
	const seen = new Set<string>()
	const out: ActivityItem[] = []
	for (const r of rows) {
		if (r.kind !== "finished") continue
		for (const item of r.items) {
			if (seen.has(item.href)) continue
			seen.add(item.href)
			out.push(item)
		}
	}
	return out.slice(0, FINISHED_SHOWS)
}

/**
 * The week from the public feed. `rows` may hold reviews from before `since` (the quote falls back to a recent one);
 * everything else counts from `since` on.
 */
export function weekOverview(
	rows: WeekRow[],
	since: number,
	totals: { members?: number; ratings?: number },
): WeekOverview {
	const week = rows.filter((r) => r.at >= since)
	const scores = scoreSpread(week)
	const scored = scores.reduce((a, b) => a + b, 0)
	const mostWatched = tallyTitles(week)
	const raters = new Set(week.filter((r) => r.kind === "rated").map((r) => r.handle))
	return {
		since,
		members: totals.members ?? new Set(week.map((r) => r.handle)).size,
		ratings: totals.ratings ?? scored,
		publicRaters: raters.size,
		scores,
		average: scored ? round1(scores.reduce((a, n, i) => a + n * (i + 1), 0) / scored) : null,
		rain: rainByScore(week),
		mostWatched,
		mostLoved: tallyTitles(week, true),
		finished: finishedShows(week),
		reviews: week.filter((r) => r.kind === "review").length,
		review: pickReview(rows, mostWatched),
		newest: newestRated(week),
	}
}

/** How many members' newest ratings the week keeps for the Activity card. */
const NEWEST = 10

/** Each member's newest public rating this week, newest first, for the NEWEST most recent members. */
export function newestRated(rows: WeekRow[]): WeekRow[] {
	const seen = new Set<string>()
	const out: WeekRow[] = []
	for (const r of rows.filter((r) => r.kind === "rated").sort((a, b) => b.at - a.at)) {
		if (seen.has(r.handle)) continue
		seen.add(r.handle)
		out.push(r)
		if (out.length >= NEWEST) break
	}
	return out
}

/** Share lists made this week. A card's date is its UTC day ("Dec 18, 2026"), and the week starts at a UTC midnight. */
export function listsThisWeek<T extends { list: { date: string } }>(
	lists: T[],
	since: number,
): T[] {
	return lists.filter((l) => Date.parse(`${l.list.date} 00:00 UTC`) >= since)
}
