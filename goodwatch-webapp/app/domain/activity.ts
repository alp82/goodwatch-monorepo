// Community activity events (community-page spec, sections 1 and 2): what members rate, finish, share, review and
// reach, recorded once in doc.member_event. The id is the "counts once per" rule, so every write is idempotent and
// re-scoring a title never records a second Rated event. No score, text or visibility is part of an event: the reader
// looks those up fresh, so a privacy change or a removed score shows on the next read.

export const ACTIVITY_KINDS = ["rated", "finished", "list", "review", "badge"] as const
export type ActivityKind = (typeof ACTIVITY_KINDS)[number]

/** How far back Activity reaches, and how far back the launch backfill goes. */
export const ACTIVITY_DAYS = 30
/** Rows older than this are deleted by the nightly job. */
export const ACTIVITY_KEEP_DAYS = 90

export type MemberEvent = {
	id: string
	kind: ActivityKind
	mediaType: "movie" | "show" | null
	tmdbId: number | null
	/** The list id, or badge:<badge>:<step>. */
	subject: string | null
	occurredAt: number
}

/** A first score of a whole movie or show: once per member and title. */
export const ratedEvent = (
	mediaType: "movie" | "show",
	tmdbId: number,
	at: number,
): MemberEvent => ({
	id: `rated:${mediaType}:${tmdbId}`,
	kind: "rated",
	mediaType,
	tmdbId,
	subject: null,
	occurredAt: at,
})

/** A rule-2 finish of a show: once per member, show and pass. */
export const finishedEvent = (tmdbId: number, pass: number, at: number): MemberEvent => ({
	id: `finished:show:${tmdbId}:${pass}`,
	kind: "finished",
	mediaType: "show",
	tmdbId,
	subject: null,
	occurredAt: at,
})

/** A share card created public or made public later: once per list. */
export const listEvent = (listId: string, at: number): MemberEvent => ({
	id: `list:${listId}`,
	kind: "list",
	mediaType: null,
	tmdbId: null,
	subject: listId,
	occurredAt: at,
})

/** A live badge step: once per step. The subject matches the Inbox's badge object. */
export const badgeEvent = (badge: string, step: number, at: number): MemberEvent => ({
	id: `badge:${badge}:${step}`,
	kind: "badge",
	mediaType: null,
	tmdbId: null,
	subject: `badge:${badge}:${step}`,
	occurredAt: at,
})

/** A share list is activity when it's a public share card; AI-app collections never are. */
export const isActivityList = (list: { visibility: string; collection?: unknown }) =>
	list.visibility === "public" && !list.collection

/**
 * Whether a share-list write makes the list newly visible as activity: created public, or turned public from
 * unlisted or private. Editing a list that was already public records nothing, so an old list never shows as new.
 */
export const listBecamePublic = (
	before: { visibility: string } | null,
	after: { visibility: string; collection?: unknown },
) => isActivityList(after) && before?.visibility !== "public"

export const ACTIVITY_FILTERS = [
	{ key: "all", label: "Everything", kind: undefined },
	{ key: "ratings", label: "Ratings", kind: "rated" },
	{ key: "finished", label: "Finished shows", kind: "finished" },
	{ key: "lists", label: "Share lists", kind: "list" },
	{ key: "reviews", label: "Reviews", kind: "review" },
	{ key: "badges", label: "Badges", kind: "badge" },
] as const
export const activityFilter = (show: string | null) =>
	ACTIVITY_FILTERS.find((f) => f.key === show)?.kind
export type ActivityScope = "following" | "everyone"
export function activityScope(
	scope: string | null | undefined,
	follows: number,
	member: boolean,
): ActivityScope {
	return member && (scope === "following" || (scope !== "everyone" && follows > 0))
		? "following"
		: "everyone"
}
export type ActivityItem = {
	title: string
	href: string
	poster: string | null
	score: number | null
}
export type ActivityRow = {
	handle: string
	id: string
	kind: ActivityKind
	at: number
	items: ActivityItem[]
	hasReview?: boolean
	review?: string | null
	spoiler?: boolean
	label?: string
	href?: string
	color?: string
}
const DAY = 86400000
export function monday(now: number) {
	return Math.floor(now / DAY) * DAY - ((new Date(now).getUTCDay() + 6) % 7) * DAY
}
/** Where the last seven days start: today and the six days before it, from 00:00 UTC. */
export function lastSevenDays(now: number) {
	return Math.floor(now / DAY) * DAY - 6 * DAY
}
export function activityDay(at: number, now: number) {
	const today = Math.floor(now / DAY) * DAY
	if (at >= today) return "Today"
	if (at >= today - DAY) return "Yesterday"
	if (at >= monday(now)) return "Earlier this week"
	return new Date(at).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	})
}

export const BURST_MS = 6 * 3600000

/** Input is newest first. Anchor each burst to its newest rating so chained ratings cannot span days. */
export function combineBursts(rows: ActivityRow[]) {
	const finishes = new Map<string, number[]>()
	const key = (row: ActivityRow) => row.handle + ":" + row.items[0]?.href
	for (const row of rows)
		if (row.kind === "finished") finishes.set(key(row), [...(finishes.get(key(row)) ?? []), row.at])
	const open = new Map<string, ActivityRow>()
	const out: ActivityRow[] = []
	for (const row of rows) {
		if (row.kind !== "rated") {
			out.push(row)
			continue
		}
		if (finishes.get(key(row))?.some((at) => Math.abs(at - row.at) <= BURST_MS)) continue
		if (row.hasReview) {
			out.push(row)
			continue
		}
		const burst = open.get(row.handle)
		if (burst && burst.at - row.at <= BURST_MS) {
			burst.items.push(...row.items)
			continue
		}
		const next = { ...row, items: [...row.items] }
		open.set(row.handle, next)
		out.push(next)
	}
	return out
}

export const SESSION_MS = 3 * 3600000
const SESSION_KINDS: ActivityKind[] = ["rated", "finished", "badge"]
type SessionRow = Pick<ActivityRow, "handle" | "kind" | "at" | "id">

/**
 * Input is newest first. A member's ratings, finished shows and badges within SESSION_MS of each other, on one feed
 * day, become one session at its newest row, even when someone else's row lands in between. Reviews and share lists
 * stay on their own.
 */
export function activitySessions<T extends SessionRow>(rows: T[], now: number) {
	const out: T[][] = []
	const open = new Map<string, T[]>()
	for (const row of rows) {
		if (!SESSION_KINDS.includes(row.kind)) {
			out.push([row])
			continue
		}
		const session = open.get(row.handle)
		const last = session?.[session.length - 1]
		if (
			session &&
			last &&
			last.at - row.at <= SESSION_MS &&
			activityDay(last.at, now) === activityDay(row.at, now)
		) {
			session.push(row)
			continue
		}
		const next = [row]
		open.set(row.handle, next)
		out.push(next)
	}
	return out
}

/** One row per badge (ids are `badge:<badge>:<step>`), keeping the newest step: 10 titles hides 5 and 1. */
export function newestBadgeSteps<T extends SessionRow>(rows: T[]) {
	const seen = new Set<string>()
	return rows.filter((row) => {
		if (row.kind !== "badge") return false
		const badge = row.id.split(":")[1] ?? row.id
		if (seen.has(badge)) return false
		seen.add(badge)
		return true
	})
}
