// Leaderboards (docs/implementation/community-badges/README.md, Leaderboards): what each category counts over a UTC
// week, month or season, and who a viewer may see on a board. Pure, so browser code can import the ranges and
// categories, and the counting and privacy rules run in tests.
import { MIN_TITLE_MEMBERS } from "../server/stats/members.ts"
import { MONTH_NAMES } from "./calendar.ts"
import {
	type AiredEpisode,
	FINISHING_ORIGINS,
	type ShowWatch,
	byHand,
	finishes,
} from "./hand-counted.ts"
import { type ProfilePart, type ProfileVisibility, canSee, isOptedOut } from "./profile.ts"
import { isHelpful } from "./talk.ts"

// ---------- ranges ----------

export const RANGES = ["week", "month", "season"] as const
export type Range = (typeof RANGES)[number]
/** Boards open on This month. */
export const DEFAULT_RANGE: Range = "month"

/** How often a deployed server counts the boards (snapshot.server.ts); its timer runs at this interval. */
export const REFRESH_MS = 60 * 60 * 1000
/**
 * A snapshot this old is due again. Each process's hourly timer has its own phase, and the one that built the last
 * snapshot fires a little before it turns an hour old, so waiting for a full hour would skip that turn and leave a
 * quiet site's boards (and saved history) two hours apart.
 */
export const SNAPSHOT_DUE_MS = 55 * 60 * 1000
export const snapshotDue = (builtAt: number, now: number) => now - builtAt >= SNAPSHOT_DUE_MS
export const RANGE_LABELS: Record<Range, string> = {
	week: "This week",
	month: "This month",
	season: "This season",
}
const SEASONS = ["Winter", "Spring", "Summer", "Autumn"]

/** A range around `now`, in UTC: weeks start on Monday, seasons on December, March, June and September 1. */
export function rangeOf(range: Range, now: number) {
	const d = new Date(now)
	const y = d.getUTCFullYear()
	const m = d.getUTCMonth()
	if (range === "week") {
		const day = Date.UTC(y, m, d.getUTCDate())
		const start = day - ((d.getUTCDay() + 6) % 7) * 86_400_000
		return {
			start,
			end: start + 7 * 86_400_000,
			title: "This week",
			resets: "Starts over on Monday.",
		}
	}
	if (range === "month") {
		const next = new Date(Date.UTC(y, m + 1, 1))
		return {
			start: Date.UTC(y, m, 1),
			end: +next,
			title: MONTH_NAMES[m],
			resets: `Starts over on ${MONTH_NAMES[next.getUTCMonth()]} 1.`,
		}
	}
	// Seasons: December to February is winter, so January's season began the December before.
	const first = m === 11 ? 11 : Math.floor((m + 1) / 3) * 3 - 1
	const start = Date.UTC(m === 11 || first >= 0 ? y : y - 1, first < 0 ? 11 : first, 1)
	const s = new Date(start)
	const end = Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 3, 1)
	const last = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 2, 1))
	return {
		start,
		end,
		title: SEASONS[((s.getUTCMonth() + 1) % 12) / 3],
		resets: `${MONTH_NAMES[s.getUTCMonth()]} to ${MONTH_NAMES[last.getUTCMonth()]}. Starts over on ${MONTH_NAMES[new Date(end).getUTCMonth()]} 1.`,
	}
}

// ---------- categories ----------

export type CategoryKey =
	| "reviews"
	| "helpful"
	| "calls"
	| "lists"
	| "finished"
	| "seasons"
	| "gems"
export interface Category {
	key: CategoryKey
	tab: string
	line: string
	unit: [string, string]
	/** The profile part a member must share for this board (Shows or Lists); null for boards of scores, which always
	 * show (Q97). */
	part: ProfilePart | null
}
export const CATEGORIES: Category[] = [
	{
		key: "reviews",
		tab: "Reviews",
		line: "Reviews of a full sentence or more.",
		unit: ["review", "reviews"],
		part: null,
	},
	{
		key: "helpful",
		tab: "Helpful",
		line: "Helpful reactions other members left on their reviews.",
		unit: ["helpful reaction", "helpful reactions"],
		part: null,
	},
	{
		key: "calls",
		tab: "Good calls",
		line: "Titles scored 8 or more that someone who follows them then scored 6 or more.",
		unit: ["good call", "good calls"],
		part: null,
	},
	{
		key: "lists",
		tab: "Lists",
		line: "Public share lists made.",
		unit: ["list", "lists"],
		part: "lists",
	},
	{
		key: "finished",
		tab: "Shows finished",
		line: "Shows watched to their last aired episode.",
		unit: ["show", "shows"],
		part: "shows",
	},
	{
		key: "seasons",
		tab: "Seasons",
		line: "Seasons watched to their last aired episode.",
		unit: ["season", "seasons"],
		part: "shows",
	},
	{
		key: "gems",
		tab: "Hidden gems",
		line: "Titles scored 8 or more that fewer than 10,000 people have rated on any one site.",
		unit: ["gem", "gems"],
		part: null,
	},
]
export const amount = (c: Pick<Category, "unit">, n: number) =>
	`${n.toLocaleString("en-US")} ${n === 1 ? c.unit[0] : c.unit[1]}`

/** About one full sentence. */
export const REVIEW_MIN_CHARS = 60
export const CALL_MIN_SCORE = 8
export const CALL_FOLLOWER_MIN_SCORE = 6
export const GEM_MIN_SCORE = 8
export const GEM_MAX_VOTES = 10_000
/** A member leaving this many reactions in one minute is tapping through, not reading: none of that minute counts. */
export const BULK_REACTIONS_PER_MINUTE = 20
/** An Everyone board names members, so it follows the /stats minimum. */
export const MIN_BOARD_MEMBERS = MIN_TITLE_MEMBERS
export const BOARD_SIZE = 10

// ---------- counting ----------

export interface Facts {
	/** Current scores; `at` first scored, `maxVotes` the largest per-source vote count when scored (or now). */
	scores: {
		user: string
		key: string
		score: number
		at: number
		updatedAt: number
		maxVotes: number | null
	}[]
	/**
	 * Live reviews by their publication time (talk_review.published_at, set once, #826), so an edit never moves one
	 * into another period. `length` is the words' length; `source` is web, or the import that brought the words.
	 */
	reviews: { user: string; key: string; publishedAt: number; length: number; source: string }[]
	/**
	 * Every reaction in the range: `author` wrote what was reacted to, `reactor` reacted, `at` when, `source` the
	 * review's (web, or the import that brought its words) when it's on a review still live, else null. Only web ones
	 * can count; all of them tell a bulk minute.
	 */
	reactions: { author: string; reactor: string; at: number; emoji: string; source: string | null }[]
	/** "a|b": a blocked b. Either way keeps a reaction off the board. */
	blocks: ReadonlySet<string>
	/** "user|key" of scores an import wrote. */
	imported: ReadonlySet<string>
	/** Share lists not deleted. */
	lists: { user: string; at: number; visibility: string }[]
	/** Show watches (imports left out), `at` when logged. */
	watches: (ShowWatch & { user: string })[]
	episodes: ReadonlyMap<number, AiredEpisode[]>
	/** Who follows whom, and since when. */
	follows: { follower: string; followee: string; at: number }[]
	/** Every score of the members someone follows, any time: the calls they could have made. */
	followeeScores: { user: string; key: string; score: number; at: number }[]
}
export type Tally = Record<CategoryKey, Record<string, number>>

function groupBy<T>(rows: T[], key: (r: T) => string) {
	const out = new Map<string, T[]>()
	for (const r of rows) {
		const k = key(r)
		const list = out.get(k)
		if (list) list.push(r)
		else out.set(k, [r])
	}
	return out
}

/** Each member's value per category for [start, end). Imports, bulk writes and one-press Seen never count. */
export function tally(facts: Facts, start: number, end: number): Tally {
	const t: Tally = {
		reviews: {},
		helpful: {},
		calls: {},
		lists: {},
		finished: {},
		seasons: {},
		gems: {},
	}
	const add = (cat: CategoryKey, user: string) => {
		t[cat][user] = (t[cat][user] ?? 0) + 1
	}
	const within = (at: number) => at >= start && at < end
	// Reviews: written here (an import's words were written elsewhere), one per title, by publication time.
	for (const r of facts.reviews)
		if (
			r.source === "web" &&
			r.length >= REVIEW_MIN_CHARS &&
			within(r.publishedAt) &&
			!facts.imported.has(r.user + "|" + r.key)
		)
			add("reviews", r.user)
	// Helpful: another member's helpful reaction on a review written here, in the range, never across a block, never
	// from a minute in which that member reacted in bulk.
	const perMinute = new Map<string, number>()
	for (const r of facts.reactions) {
		const k = r.reactor + "|" + Math.floor(r.at / 60_000)
		perMinute.set(k, (perMinute.get(k) ?? 0) + 1)
	}
	for (const r of facts.reactions)
		if (
			r.reactor !== r.author &&
			r.source === "web" &&
			isHelpful(r.emoji) &&
			within(r.at) &&
			!facts.blocks.has(r.author + "|" + r.reactor) &&
			!facts.blocks.has(r.reactor + "|" + r.author) &&
			(perMinute.get(r.reactor + "|" + Math.floor(r.at / 60_000)) ?? 0) < BULK_REACTIONS_PER_MINUTE
		)
			add("helpful", r.author)
	for (const s of byHand(facts.scores, facts.imported)) {
		if (
			within(s.at) &&
			s.score >= GEM_MIN_SCORE &&
			s.maxVotes != null &&
			s.maxVotes < GEM_MAX_VOTES
		)
			add("gems", s.user)
	}
	// Good calls: a member's title scored 8+ that a follower scored 6+ afterwards, while following, in the range.
	const called = new Map<string, number>()
	for (const s of byHand(facts.followeeScores, facts.imported))
		if (s.score >= CALL_MIN_SCORE) called.set(s.user + "|" + s.key, s.at)
	const followsOf = groupBy(facts.follows, (f) => f.follower)
	const calls = new Map<string, Set<string>>()
	for (const s of byHand(facts.scores, facts.imported)) {
		if (s.score < CALL_FOLLOWER_MIN_SCORE || !within(s.at)) continue
		for (const f of followsOf.get(s.user) ?? []) {
			const when = called.get(f.followee + "|" + s.key)
			if (f.followee === s.user || when == null || when >= s.at || f.at > s.at) continue
			calls.set(f.followee, (calls.get(f.followee) ?? new Set()).add(s.key))
		}
	}
	for (const [user, keys] of calls) t.calls[user] = keys.size
	for (const l of facts.lists) if (l.visibility === "public" && within(l.at)) add("lists", l.user)
	for (const [user, watches] of groupBy(facts.watches, (w) => w.user)) {
		const shows = new Set(
			finishes(watches, facts.episodes)
				.filter((f) => within(f.at))
				.map((f) => f.show),
		)
		for (const _ of shows) add("finished", user)
		for (const [show, own] of groupBy(watches, (w) => String(w.show))) {
			const first = new Map<string, ShowWatch>()
			for (const w of [...own].sort((a, b) => a.at - b.at)) {
				const k = w.s + ":" + w.e
				if (!first.has(k)) first.set(k, w)
			}
			for (const [, season] of groupBy(
				(facts.episodes.get(Number(show)) ?? []).filter((e) => e.s > 0 && e.air <= end),
				(e) => String(e.s),
			)) {
				const watched = season.map((e) => first.get(e.s + ":" + e.e))
				if (watched.some((w) => !w)) continue
				const last = (watched as ShowWatch[]).reduce((a, b) => (b.at > a.at ? b : a))
				if (within(last.at) && FINISHING_ORIGINS.includes(last.origin)) add("seasons", user)
			}
		}
	}
	return t
}

// ---------- who a viewer sees ----------

export type BoardMember = { id: string; handle: string | null; visibility: ProfileVisibility }
export type Viewer = { id: string | null; kind: "member" | "guest" }
/** A row as the viewer sees it: `handle` null on the viewer's own row ("You"). */
export type BoardRow = { handle: string | null; you: boolean; value: number; rank: number }
export type Board =
	| {
			state: "ok"
			rows: BoardRow[]
			mine: BoardRow | null
			visible: number
			/** The nearest member with more than you, and the nearest with as much or less: named only to you. */
			above: BoardRow | null
			below: BoardRow | null
	  }
	| { state: "small"; visible: number; mine: BoardRow | null }

/** Whether a member may appear by name to this viewer on a board for `part`. */
export function namedOnBoard(
	m: BoardMember | undefined,
	part: ProfilePart | null,
	viewer: Viewer,
	hidden: ReadonlySet<string>,
) {
	return (
		!!m?.handle &&
		m.id !== viewer.id &&
		!hidden.has(m.id) &&
		!isOptedOut(m.visibility) &&
		(part === null || canSee(m.visibility, part, viewer.kind))
	)
}

/** Ranks rows by value, ties sharing a rank (1, 1, 3), the viewer first among equals. */
export function ranked(rows: Omit<BoardRow, "rank">[]): BoardRow[] {
	const sorted = rows
		.filter((r) => r.value > 0)
		.sort(
			(a, b) =>
				b.value - a.value ||
				Number(b.you) - Number(a.you) ||
				(a.handle ?? "").localeCompare(b.handle ?? ""),
		)
	let rank = 0
	return sorted.map((r, i) => {
		if (i === 0 || r.value !== sorted[i - 1].value) rank = i + 1
		return { ...r, rank }
	})
}

/**
 * From a full ranking: your row, the nearest member with more (the one to pass; a tie isn't), the nearest with as
 * much or less, and the gap to the one above (or, leading, your lead over the one below).
 */
export function chase(ranking: BoardRow[]) {
	const at = ranking.findIndex((r) => r.you)
	if (at < 0) return { you: null, above: null, below: null, gap: 0 }
	const you = ranking[at]
	const above =
		ranking
			.slice(0, at)
			.reverse()
			.find((r) => r.value > you.value) ?? null
	const below = ranking.slice(at + 1).find((r) => r.value <= you.value) ?? null
	const gap = above ? above.value - you.value : below ? you.value - below.value : 0
	return { you, above, below, gap }
}

type EveryoneInput = {
	values: Record<string, number>
	part: ProfilePart | null
	viewer: Viewer
	hidden: ReadonlySet<string>
	members: ReadonlyMap<string, BoardMember>
}

/** Everyone who may be named to this viewer, ranked, plus the viewer's own row: the whole board before it is cut. */
export function everyoneRanking({ values, part, viewer, hidden, members }: EveryoneInput) {
	return ranked(everyoneRows({ values, part, viewer, hidden, members }).rows)
}

function everyoneRows({ values, part, viewer, hidden, members }: EveryoneInput) {
	const rows: Omit<BoardRow, "rank">[] = []
	let visible = 0
	for (const [id, value] of Object.entries(values)) {
		if (value <= 0) continue
		const m = members.get(id)
		if (id === viewer.id) {
			rows.push({ handle: null, you: true, value })
			if (
				m?.handle &&
				!isOptedOut(m.visibility) &&
				(part === null || canSee(m.visibility, part, "member"))
			)
				visible++
			continue
		}
		if (!namedOnBoard(m, part, viewer, hidden)) continue
		visible++
		rows.push({ handle: m?.handle ?? null, you: false, value })
	}
	return { rows, visible }
}

/**
 * The Everyone board for one category and range: members who may be named to this viewer, shown only when at least
 * ten of them have a value; the top ten plus the viewer's own row, which only they see, and the members just above
 * and below the viewer (the next place to reach, which can sit outside the top ten).
 */
export function everyoneBoard(input: EveryoneInput): Board {
	const { rows, visible } = everyoneRows(input)
	const all = ranked(rows)
	const mine = all.find((r) => r.you) ?? null
	if (visible < MIN_BOARD_MEMBERS) return { state: "small", visible, mine }
	const { above, below } = chase(all)
	return { state: "ok", rows: all.slice(0, BOARD_SIZE), mine, visible, above, below }
}

/**
 * The board among the people you follow, for one category: you and your follows, rechecking blocks, the part and the
 * opt-out at read time. Your own row is always there and only you see it. `entries` keeps zeros for the side-by-side
 * with one person; `rows` ranks the values.
 */
export function followingBoard(input: {
	values: Record<string, number>
	part: ProfilePart | null
	viewer: Viewer & { id: string }
	following: ReadonlySet<string>
	hidden: ReadonlySet<string>
	members: ReadonlyMap<string, BoardMember>
}) {
	const { values, part, viewer, following, hidden, members } = input
	const entries: Omit<BoardRow, "rank">[] = [
		{ handle: null, you: true, value: values[viewer.id] ?? 0 },
	]
	for (const id of following) {
		const m = members.get(id)
		if (!namedOnBoard(m, part, viewer, hidden)) continue
		entries.push({ handle: m?.handle ?? null, you: false, value: values[id] ?? 0 })
	}
	return { entries, rows: ranked(entries) }
}

/** Handles of the people you follow whom at least one board may name to you: who the Following tab compares you with. */
export function namedFollows(input: {
	following: ReadonlySet<string>
	viewer: Viewer
	hidden: ReadonlySet<string>
	members: ReadonlyMap<string, BoardMember>
}): string[] {
	const { following, viewer, hidden, members } = input
	return [...following].flatMap((id) => {
		const m = members.get(id)
		return m?.handle && CATEGORIES.some((c) => namedOnBoard(m, c.part, viewer, hidden))
			? [m.handle]
			: []
	})
}

/** The handles a page of boards can show, so their avatars load: every named row of both scopes, and the follows. */
export function shownHandles(
	pages: {
		everyone: Partial<Record<CategoryKey, Board>>
		following: Partial<Record<CategoryKey, { entries: Omit<BoardRow, "rank">[] }>> | null
	}[],
	people: string[],
): string[] {
	const out = new Set(people)
	for (const page of pages) {
		for (const board of Object.values(page.everyone))
			if (board?.state === "ok")
				for (const r of [...board.rows, board.above, board.below]) if (r?.handle) out.add(r.handle)
		for (const board of Object.values(page.following ?? {}))
			for (const r of board?.entries ?? []) if (r.handle) out.add(r.handle)
	}
	return [...out]
}
