// The Weekly email's rules (docs/implementation/community-inbox/README.md, section 5): which week an email covers,
// which of the week's Inbox lines go in and in which part, the subject and the preheader, and when there is nothing
// worth sending. Pure; the server reads the lines through the Inbox reader, so the email follows the bell's filters
// (blocks, deleted actors, ended follows, switched-off kinds, covered text).
import type { InboxLineView } from "./inbox.ts"

/** Wednesdays at 14:00 in the owner's time zone, until members have their own (Q94). */
export const WEEKLY_TIME_ZONE = "Europe/Berlin"
export const WEEKLY_SEND_WEEKDAY = 3
export const WEEKLY_SEND_HOUR = 14

const DAY = 86_400_000

/** The moments an email covers: from `start` (inclusive) to `end` (exclusive), milliseconds. */
export interface WeekWindow {
	start: number
	end: number
}

const wallFormat = new Intl.DateTimeFormat("en-US", {
	timeZone: WEEKLY_TIME_ZONE,
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "numeric",
	minute: "numeric",
	hourCycle: "h23",
})

/** The Berlin calendar date and time of a moment. */
function wall(at: number) {
	const p = Object.fromEntries(
		wallFormat.formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]),
	) as Record<"year" | "month" | "day" | "hour" | "minute", number>
	return p
}

/** Berlin midnight at the start of a calendar date (the clocks change on Sunday nights, never at midnight). */
function berlinMidnight(year: number, month: number, day: number) {
	const utc = Date.UTC(year, month - 1, day)
	const w = wall(utc)
	const offset = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute) - utc
	return utc - offset
}

const pad = (n: number) => String(n).padStart(2, "0")

/** The ISO week of a calendar date, "2026-W51". */
function isoWeek(year: number, month: number, day: number) {
	const date = new Date(Date.UTC(year, month - 1, day))
	const weekday = date.getUTCDay() || 7
	date.setUTCDate(date.getUTCDate() + 4 - weekday)
	const isoYear = date.getUTCFullYear()
	const week = Math.ceil(((+date - Date.UTC(isoYear, 0, 1)) / DAY + 1) / 7)
	return `${isoYear}-W${pad(week)}`
}

/** The ISO week a moment falls in, in Berlin: the key of the email sent on that week's Wednesday. */
export function weekKey(at: number) {
	const w = wall(at)
	return isoWeek(w.year, w.month, w.day)
}

/** The week the email of ISO week `week` covers: the Wednesday before its Wednesday to the Tuesday before it. */
export function weekWindow(week: string): WeekWindow | null {
	const match = /^(\d{4})-W(\d{2})$/.exec(week)
	if (!match) return null
	const [year, n] = [Number(match[1]), Number(match[2])]
	const jan4 = Date.UTC(year, 0, 4)
	const monday = jan4 - ((new Date(jan4).getUTCDay() || 7) - 1) * DAY + (n - 1) * 7 * DAY
	const wednesday = new Date(monday + 2 * DAY)
	const [y, m, d] = [
		wednesday.getUTCFullYear(),
		wednesday.getUTCMonth() + 1,
		wednesday.getUTCDate(),
	]
	if (n < 1 || isoWeek(y, m, d) !== week) return null
	const before = new Date(+wednesday - 7 * DAY)
	return {
		start: berlinMidnight(before.getUTCFullYear(), before.getUTCMonth() + 1, before.getUTCDate()),
		end: berlinMidnight(y, m, d),
	}
}

/** The next scheduled Wednesday, including today until the Berlin send hour. */
export function nextSendWeek(now: number) {
	const week = weekKey(now)
	return now < weekWindow(week)!.end + WEEKLY_SEND_HOUR * 3600000 ? week : weekKey(now + 7 * DAY)
}

/** The last `days` days up to now: what the owner's test sends and the dry run show by default. */
export const lastDays = (now: number, days = 7): WeekWindow => ({
	start: now - days * DAY,
	end: now,
})

const monthName = (month: number) =>
	new Date(Date.UTC(2000, month - 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" })

/** "December 9 to 15", "November 25 to December 1": the days in Berlin. */
export function rangeLabel({ start, end }: WeekWindow) {
	const a = wall(start)
	const b = wall(end - 1)
	return a.month === b.month
		? `${monthName(a.month)} ${a.day} to ${b.day}`
		: `${monthName(a.month)} ${a.day} to ${monthName(b.month)} ${b.day}`
}

export type Face = InboxLineView["actors"][number]

/** One week's email, part by part; each part is newest first. */
export interface WeeklyContent {
	window: WeekWindow
	/** Wishlist titles that landed on the member's services. */
	arrivals: InboxLineView[]
	/** Everyone who followed, gathered across the week's follow lines, and up to three faces to draw. */
	followers: { handles: string[]; faces: Face[] }
	/** Replies to the member's comments and comments on their share lists. */
	replies: InboxLineView[]
	reactions: InboxLineView[]
	/** The week's emoji over every reaction line, most used first. */
	emoji: [string, number][]
	/** Badge steps reached, and the badges launch line if it fell in the week. */
	badges: InboxLineView[]
	/** How many lines are about other members: none makes it a quiet week. */
	memberLines: number
}

const FACES = 3

/** The week's email, or null when nothing in it is worth sending. */
export function weeklyContent(
	lines: readonly InboxLineView[],
	window: WeekWindow,
): WeeklyContent | null {
	const week = lines
		.filter((l) => l.at >= window.start && l.at < window.end)
		.sort((a, b) => b.at - a.at)
	if (!week.length) return null
	const of = (...kinds: InboxLineView["kind"][]) => week.filter((l) => kinds.includes(l.kind))
	const follows = of("follow")
	const handles = [...new Set(follows.flatMap((l) => l.handles))]
	const faces: Face[] = []
	for (const f of follows.flatMap((l) => l.actors))
		if (faces.length < FACES && !faces.some((x) => x.handle === f.handle)) faces.push(f)
	const replies = of("reply", "list-comment")
	const reactions = of("reaction")
	const emoji = new Map<string, number>()
	for (const l of reactions)
		for (const [e, n] of l.reactions ?? []) emoji.set(e, (emoji.get(e) ?? 0) + n)
	return {
		window,
		arrivals: of("available"),
		followers: { handles, faces },
		replies,
		reactions,
		emoji: [...emoji].sort((a, b) => b[1] - a[1]),
		badges: of("badge", "badge-launch"),
		memberLines: follows.length + replies.length + reactions.length,
	}
}

/** The first handle of a line and how many more: "ana", "ana and 2 others". */
function who(handles: readonly string[]) {
	const [first] = handles
	return handles.length > 1
		? `${first} and ${handles.length - 1} ${handles.length === 2 ? "other" : "others"}`
		: first
}

/** "your review of" → "your review"; "your share list" stays. */
const postWord = (about = "") => about.replace(/\s+(of|on)$/, "") || "post"

/** The most personal line first, then what landed (spec, Content). Handles without "@", as people write them. */
export function weeklySubject(c: WeeklyContent) {
	const reply = c.replies[0]
	const reaction = c.reactions[0]
	const personal = reply
		? `${who(reply.handles)} ${reply.kind === "list-comment" ? "commented on" : "replied to"} ${postWord(reply.about)}`
		: c.followers.handles.length
			? `${who(c.followers.handles)} followed you`
			: reaction
				? `${who(reaction.handles)} reacted to ${postWord(reaction.about)}`
				: null
	const [first, ...more] = c.arrivals
	const landed = first
		? more.length
			? `${first.title?.name} and ${more.length} more Wishlist ${more.length === 1 ? "title" : "titles"} landed on your services`
			: `${first.title?.name} is on ${first.service} now`
		: null
	if (personal && landed)
		return `${personal}, and ${landed.replace(/ landed on your services$/, " landed")}`
	const badge = c.badges.find((l) => l.kind === "badge")
	return (
		personal ??
		landed ??
		(badge?.badge ? `You reached ${badge.badge.label}` : "Your week on GoodWatch")
	)
}

export const QUIET_WEEK =
	"A quiet week among members, but something you wanted landed on your services."

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** The line a mail app shows after the subject. */
export function weeklyPreheader(c: WeeklyContent) {
	if (!c.memberLines && c.arrivals.length) return QUIET_WEEK
	const steps = c.badges.filter((l) => l.kind === "badge").length
	const reactions = c.emoji.reduce((n, [, k]) => n + k, 0)
	const bits = [
		c.followers.handles.length && count(c.followers.handles.length, "new follower"),
		c.replies.length && count(c.replies.length, "reply", "replies"),
		reactions && count(reactions, "reaction"),
		steps && count(steps, "badge step"),
		c.arrivals.length && `${count(c.arrivals.length, "Wishlist title")} landed`,
	].filter(Boolean) as string[]
	if (!bits.length) return "Your badges are here."
	return bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits.at(-1)}.` : `${bits[0]}.`
}
