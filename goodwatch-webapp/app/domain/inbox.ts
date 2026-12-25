// The Inbox's rules (docs/implementation/community-inbox/README.md): the kinds of line, how a line is gathered, which
// lines a member sees and which count toward the bell's number. Pure and browser-safe; the server reads the rows and
// the live facts (blocks, handles, followers, seen badge steps, Talk posts) and hands them in.

import type { AvatarColor } from "./profile.ts"

/** Every kind of line. `badge-launch` is read from the badge launch row and `available` from Recently landed. */
export const INBOX_KINDS = [
	"follow",
	"reply",
	"reaction",
	"list-comment",
	"badge",
	"badge-launch",
	"available",
] as const
export type InboxKind = (typeof INBOX_KINDS)[number]

/** The kinds kept in `doc.user_inbox`. Talk produces `reply`, `reaction` and `list-comment`. */
export type StoredKind = Exclude<InboxKind, "badge-launch" | "available">
export const STORED_KINDS: readonly StoredKind[] = [
	"follow",
	"reply",
	"reaction",
	"list-comment",
	"badge",
]

/** The kinds that add to the bell's number while new. Newly available titles and the launch line never do. */
export const COUNTED_KINDS: ReadonlySet<InboxKind> = new Set<InboxKind>(STORED_KINDS)

/** Each kind's switch in Settings › Inbox and email. The launch line follows the badge switch. */
export const INBOX_SETTING = {
	follow: "inbox_follow",
	reply: "inbox_reply",
	reaction: "inbox_reaction",
	"list-comment": "inbox_list_comment",
	badge: "inbox_badge",
	"badge-launch": "inbox_badge",
	available: "inbox_available",
} as const satisfies Record<InboxKind, string>
export type InboxSettingKey = (typeof INBOX_SETTING)[InboxKind]
export type InboxSettings = Partial<Record<InboxSettingKey, "on" | "off">>

/** The switches in Settings, in their order, with their words. */
export const INBOX_SWITCHES: { key: InboxSettingKey; label: string; hint: string }[] = [
	{ key: "inbox_follow", label: "New followers", hint: "When someone follows you." },
	{ key: "inbox_reply", label: "Replies", hint: "When someone replies to your comment or review." },
	{
		key: "inbox_reaction",
		label: "Reactions",
		hint: "When someone reacts to your review, comment or share list.",
	},
	{
		key: "inbox_list_comment",
		label: "Comments on your share lists",
		hint: "When someone comments on a share list you made.",
	},
	{ key: "inbox_badge", label: "Badges", hint: "When you reach a badge step." },
	{
		key: "inbox_available",
		label: "Want to See titles on your services",
		hint: "When a title you want to see lands on one of your services. These never add to the bell's number.",
	},
]

/** Every switch is on until the member turns it off. */
export function kindsOn(settings: InboxSettings): Set<InboxKind> {
	return new Set(INBOX_KINDS.filter((kind) => settings[INBOX_SETTING[kind]] !== "off"))
}

/** The Inbox page's kind filter. */
export const KIND_GROUPS = {
	people: ["follow"],
	talk: ["reply", "reaction", "list-comment"],
	badges: ["badge", "badge-launch"],
	wishlist: ["available"],
} as const satisfies Record<string, readonly InboxKind[]>
export type KindGroup = keyof typeof KIND_GROUPS
export const KIND_FILTERS: { key: KindGroup; label: string }[] = [
	{ key: "people", label: "People" },
	{ key: "talk", label: "Talk" },
	{ key: "badges", label: "Badges" },
	{ key: "wishlist", label: "Want to See" },
]
export const groupOf = (kind: InboxKind): KindGroup =>
	(Object.keys(KIND_GROUPS) as KindGroup[]).find((g) =>
		(KIND_GROUPS[g] as readonly InboxKind[]).includes(kind),
	) as KindGroup
export const isKindGroup = (value: unknown): value is KindGroup =>
	typeof value === "string" && value in KIND_GROUPS

export const INBOX_KEEP_DAYS = 365
export const INBOX_BELL_LINES = 15
export const INBOX_PAGE_LINES = 30
export const FOLLOW_REPEAT_DAYS = 30
/** A line has been viewed once at least half of it has been on screen this long (Q91). */
export const VIEWED_AFTER_MS = 1000
export const VIEWED_RATIO = 0.5
/** How many ids one viewed request may carry. */
export const VIEWED_BATCH = 50
const DAY = 86_400_000

/** The UTC day of a moment, "2026-12-13". */
export const utcDay = (at: Date | number) => new Date(at).toISOString().slice(0, 10)

/** One line per kind, object and UTC day: gathering is an upsert on this id. */
export const gatherId = (kind: StoredKind, object: string, at: Date | number) =>
	`${kind}:${object}:${utcDay(at)}`

export const badgeObject = (badge: string, step: number) => `badge:${badge}:${step}`
export function parseBadgeObject(object: string): { badge: string; step: number } | null {
	const match = /^badge:([a-z0-9-]+):(\d+)$/.exec(object)
	return match ? { badge: match[1], step: Number(match[2]) } : null
}

export const DAY_GROUPS = [
	"Today",
	"Yesterday",
	"Earlier this week",
	"Last week",
	"Earlier",
] as const
export type DayGroup = (typeof DAY_GROUPS)[number]
/** Today under 12 hours, Yesterday under 36, then the week, last week and earlier. */
export function dayGroup(at: number, now: number): DayGroup {
	const hours = (now - at) / 3_600_000
	if (hours < 12) return "Today"
	if (hours < 36) return "Yesterday"
	if (hours < 7 * 24) return "Earlier this week"
	if (hours < 14 * 24) return "Last week"
	return "Earlier"
}

/** "12 min", "3 h", "2 d", "3 w", "4 mo". */
export function whenOf(at: number, now: number) {
	const hours = Math.max(0, now - at) / 3_600_000
	if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`
	if (hours < 24) return `${Math.round(hours)} h`
	const days = Math.round(hours / 24)
	if (days < 7) return `${days} d`
	if (days < 60) return `${Math.round(days / 7)} w`
	return `${Math.round(days / 30)} mo`
}

/** "@ana", "@ana and @ben", "@ana, @ben and @cy", "@ana, @ben and 4 others". */
export function namesLine(handles: readonly string[]) {
	const at = handles.map((h) => "@" + h)
	if (at.length <= 1) return at[0] ?? ""
	if (at.length > 3) return `${at[0]}, ${at[1]} and ${at.length - 2} others`
	return `${at.slice(0, -1).join(", ")} and ${at.at(-1)}`
}

/** What a Talk post looks like in a line, for the reader: Talk resolves it at read time. */
export interface InboxObjectView {
	/** The post itself, scrolled into view: the comment, reply or review on its page. */
	href: string
	/** "your comment on", "your review of", "your share list". */
	about: string
	/** The title it is on, with its poster; absent for a share list. */
	title?: { name: string; poster: string | null }
	/** " · S2 E4", or the share list's name. */
	detail?: string
	/** The first line of the reply or comment, when the reader may read it. */
	quote?: string
	/** "Covered until you've watched S2 E4", in place of the quote. */
	covered?: string
}

/** A stored row as read. Times are milliseconds. */
export interface StoredLine {
	id: string
	kind: StoredKind
	object: string
	actor_ids: string[]
	/** Reaction lines: each actor's emoji. */
	reactions: Record<string, string[]> | null
	counts: boolean
	updated_at: number
	read_at: number | null
}

/** The live facts a line is read against. */
export interface ReadContext {
	now: number
	on: ReadonlySet<InboxKind>
	/** Members blocked by or blocking the reader. */
	hidden: ReadonlySet<string>
	/** Actors with a live handle: account deleted or handle gone drops them. */
	handles: ReadonlyMap<string, string>
	/** Who follows the reader now; needed only when a follow line is read. */
	followers: ReadonlySet<string> | null
	/** Badge steps reached and not yet seen, as `badge:step`. */
	unseenSteps: ReadonlySet<string>
	/** Talk posts the reader may still see. A line about a post Talk doesn't return is not shown. */
	objects: ReadonlyMap<string, InboxObjectView>
}

export interface KeptLine {
	row: StoredLine
	/** Visible actors, newest first. */
	actors: string[]
	/** Adds to the bell's number. */
	unread: boolean
	reactions?: [string, number][]
}

/** Each emoji with its count among the visible actors, most used first. */
export function reactionCounts(
	reactions: Record<string, string[]> | null,
	actors: readonly string[],
): [string, number][] {
	const counts = new Map<string, number>()
	for (const actor of actors)
		for (const emoji of reactions?.[actor] ?? []) counts.set(emoji, (counts.get(emoji) ?? 0) + 1)
	return [...counts].sort((a, b) => b[1] - a[1])
}

/** Whether a stored line shows, and with which actors: the rules of section 1 for every line. */
export function keepLine(row: StoredLine, ctx: ReadContext): KeptLine | null {
	if (!ctx.on.has(row.kind)) return null
	if (row.updated_at < ctx.now - INBOX_KEEP_DAYS * DAY) return null
	if (row.kind === "badge") {
		const step = parseBadgeObject(row.object)
		if (!step) return null
		return {
			row,
			actors: [],
			unread: row.counts && ctx.unseenSteps.has(step.badge + ":" + step.step),
		}
	}
	const actors = [...row.actor_ids]
		.reverse()
		.filter(
			(id) =>
				!ctx.hidden.has(id) &&
				ctx.handles.has(id) &&
				(row.kind !== "follow" || (ctx.followers?.has(id) ?? false)),
		)
	if (!actors.length) return null
	const unread = row.counts && row.read_at === null
	if (row.kind === "follow") return { row, actors, unread }
	if (!ctx.objects.has(row.object)) return null
	if (row.kind !== "reaction") return { row, actors, unread }
	const reactions = reactionCounts(row.reactions, actors)
	if (!reactions.length) return null
	return { row, actors: actors.filter((id) => row.reactions?.[id]?.length), unread, reactions }
}

/** The bell's number: the lines that show and are still new. */
export const inboxNumber = (rows: readonly StoredLine[], ctx: ReadContext) =>
	rows.filter((row) => keepLine(row, ctx)?.unread).length

/** The actor ids a set of rows needs handles for. */
export const actorsOf = (rows: readonly StoredLine[]) => [
	...new Set(rows.flatMap((row) => row.actor_ids)),
]

/** A line as the bell and the Inbox page draw it. */
export interface InboxLineView {
	/** The stored id, `badge-launch`, or `available:<media>:<tmdb id>`. */
	id: string
	kind: InboxKind
	/** The newest actor's time, milliseconds. */
	at: number
	/** Counts toward the bell's number and is new: the dot. */
	unread: boolean
	/** Up to two actors to draw, newest first, and how many in all. */
	actors: { handle: string; avatar: { url: string | null; color: AvatarColor } }[]
	handles: string[]
	total: number
	/** Where the line opens: the follower's profile, the post, the badge, the title. */
	href: string
	/** A single follower: whether you follow them, for the Follow button. */
	follow?: "none" | "followsYou" | "following" | "friends"
	badge?: { id?: string; index: number; label: string }
	title?: { name: string; poster: string | null }
	service?: string
	/** The brand of `service`, as one id for all its plans (`familyOf`). */
	serviceId?: number
	/** Recently landed also includes shows being watched or on hold. */
	onWishlist?: boolean
	about?: string
	detail?: string
	quote?: string
	covered?: string
	reactions?: [string, number][]
}

/**
 * Where a page of the Inbox page ends: lines are ordered newest first, then by id, so lines sharing a moment (titles
 * that landed on one day, badge steps from one count) keep a stable place across pages.
 */
export interface InboxCursor {
	at: number
	id: string
}

/** Lines in the Inbox's order: newest first, then by id. */
export const lineOrder = (a: InboxCursor, b: InboxCursor) =>
	b.at - a.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Whether a line comes after the cursor, so on a later page. */
export const isAfter = (line: InboxCursor, cursor: InboxCursor) => lineOrder(cursor, line) < 0

export interface InboxPage {
	lines: InboxLineView[]
	/** Older lines exist: `next` is the next page's `before`. */
	more: boolean
	next: InboxCursor | null
	/** The bell's number. */
	count: number
	/** New lines per filter group, for the Inbox page's kind filter. */
	fresh: Partial<Record<KindGroup, number>>
	/** The groups the member has any line in, for the kind filter. */
	groups: KindGroup[]
}

/** "9+" above nine. */
export const markText = (n: number) => (n > 9 ? "9+" : String(n))
