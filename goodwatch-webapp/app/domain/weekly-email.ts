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

/** Sent picks rotate out after eight full weeks. Anchor on Wednesday across clock changes. */
export function previousPickWeeks(week: string) {
	const wednesday = weekWindow(week)!.end
	return Array.from({ length: 8 }, (_, i) => weekKey(wednesday - (i + 1) * 7 * DAY))
}

/** The next scheduled Wednesday, including today until the Berlin send hour. */
export function nextSendWeek(now: number) {
	const week = weekKey(now)
	const wednesday = weekWindow(week)!.end
	return now < wednesday + WEEKLY_SEND_HOUR * 3600000 ? week : weekKey(wednesday + 7 * DAY)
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

/**
 * A Want to See show that premiered on one of the member's services, by a streaming hint (docs/streaming-hints.md).
 * Only the email tells it, in the shape of an arrival: it is never an Inbox line.
 */
export interface WeeklyPremiere extends InboxLineView {
	premiere: true
	/** The ids the service's own offer can arrive under, as `serviceId` has them. */
	serviceIds: readonly number[]
}

export const isPremiere = (line: InboxLineView): line is WeeklyPremiere => "premiere" in line

/** A premiere an earlier email told the member about. */
export type ToldPremiere = Pick<WeeklyPremiere, "id" | "serviceIds">

/** One week's email, part by part; each part is newest first. */
export interface WeeklyContent {
	window: WeekWindow
	/** Wishlist titles that landed on the member's services, and premieres. */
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

/**
 * The week's email, or null when nothing in it is worth sending. A show is told once: a premiere whose offer arrived
 * in the same week is the arrival, and the offer of a premiere that an earlier email told (`told`) is left out.
 */
export function weeklyContent(
	lines: readonly InboxLineView[],
	window: WeekWindow,
	{
		premieres = [],
		told = [],
	}: { premieres?: readonly WeeklyPremiere[]; told?: readonly ToldPremiere[] } = {},
): WeeklyContent | null {
	const news = lines.filter(
		({ id, serviceId }) =>
			serviceId === undefined || !told.some((t) => t.id === id && t.serviceIds.includes(serviceId)),
	)
	const known = new Set(told.map((t) => t.id))
	const week = [
		...news,
		...premieres.filter((p) => !known.has(p.id) && !news.some((l) => l.id === p.id)),
	]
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

export const QUIET_WEEK =
	"A quiet week among members, but something you wanted landed on your services."

const ARRIVALS = 6

/** The arrivals the email names. The rest are counted "in your Inbox", which has no premieres, so those all show. */
export function visibleArrivals(c: WeeklyContent) {
	let room = ARRIVALS - c.arrivals.filter(isPremiere).length
	return c.arrivals.filter((l) => isPremiere(l) || room-- > 0)
}

const PREFIX = "GoodWatch Weekly · "
const fits = (hook: string) => PREFIX.length + hook.length <= 40
const clean = (value?: string | null) => value?.replace(/\s+/g, " ").trim() ?? ""
const headline = (hook: string, preheader: string) => ({ subject: PREFIX + hook, preheader })

export interface WeeklyDetails {
	pick?: { title: string; service: string | null }
	aiRating?: "movie" | "show" | null
}

// Only the already-filtered actors and catalog titles belong in a lock-screen preview.
// Never copy a quote, a list name, episode details or a badge label.
function postWords(line: InboxLineView, includeTitle = true) {
	const title = includeTitle ? clean(line.title?.name) : ""
	const on = title ? ` on ${title}` : ""
	const ofTitle = title ? ` of ${title}` : ""
	switch (line.about) {
		case "your review of":
			return "your review" + ofTitle
		case "your rating of":
			return "your rating" + ofTitle
		case "your activity on":
			return "your activity" + on
		case "your badge":
		case "your share list":
			return line.about
		case "your reply on":
			return "your reply" + on
		default:
			return "your comment" + on
	}
}

function replyWords(line: InboxLineView, also = false, includeTitle = true) {
	const name = clean(line.handles[0]) || "Someone"
	const actor = also ? `${name} also` : name
	if (line.kind === "list-comment") return `${actor} commented on your share list.`
	return `${actor} replied to ${postWords(line, includeTitle)}.`
}

/** One story for the subject and preview, newest first within each group. */
export function weeklyHeadline(c: WeeklyContent, { pick, aiRating }: WeeklyDetails = {}) {
	const [reply] = c.replies
	const [first, second] = c.followers.handles.map(clean)
	const [reaction] = c.reactions
	const arrival = visibleArrivals(c).find(
		(l) =>
			l.onWishlist !== false &&
			clean(l.title?.name) &&
			clean(l.service) &&
			l.service !== "your services",
	)
	if (arrival) {
		const title = clean(arrival.title?.name)
		const service = clean(arrival.service)
		const hook = `${title} is on ${service}`
		if (fits(hook)) {
			const next = reply ? replyWords(reply, true) : first ? `${first} also followed you.` : ""
			return headline(
				hook,
				next
					? `It’s on your Want to See list. ${next}`
					: "It’s ready to watch from your Want to See list.",
			)
		}
		const on = `New on ${service}`
		return fits(on)
			? headline(on, `${title} is ready to watch from your Want to See list.`)
			: headline("From Want to See", `${title} is now on ${service}.`)
	}
	if (reply) {
		if (reply.kind === "list-comment") return headline("A list comment", replyWords(reply))
		const title = clean(reply.title?.name)
		const hook = `A reply on ${title}`
		const named = title && fits(hook)
		return headline(
			named ? hook : "A new reply",
			replyWords(reply, false, !named) + (first ? ` ${first} also followed you.` : ""),
		)
	}
	if (first) {
		if (second)
			return headline(
				"New followers",
				`${first} and ${second} followed you. See their profiles in your Inbox.`,
			)
		const hook = `${first} followed you`
		return fits(hook)
			? headline(hook, `See ${first}’s profile in your Inbox.`)
			: headline("New follower", `${first} followed you. See their profile in your Inbox.`)
	}
	if (reaction) {
		const actor = clean(reaction.handles[0]) || "Someone"
		const title = clean(reaction.title?.name)
		const post = postWords(reaction)
		// Grouped reactions don't identify which member left a particular emoji.
		const heart = reaction.reactions?.length === 1 && /^❤\uFE0F?$/u.test(reaction.reactions[0][0])
		const hook = `A heart on ${title}`
		return headline(
			heart && title && fits(hook) ? hook : "New reaction",
			`${actor} ${heart ? "left a heart on" : "reacted to"} ${post}.`,
		)
	}
	const earned = c.badges.filter((l) => l.kind === "badge")
	if (earned.length) {
		const plural = earned.length > 1
		const hook = plural ? "New badges" : "New badge"
		switch (earned[0].badge?.id) {
			case "apps-in-conversation":
				return headline(
					hook,
					aiRating
						? `You rated a ${aiRating} through an AI app.`
						: "You earned a badge for rating through an AI app.",
				)
			case "apps-ai-connected":
				return headline(hook, "You used GoodWatch through a connected AI app.")
			default:
				return headline(hook, `See which ${plural ? "badges" : "badge"} you earned this week.`)
		}
	}
	if (pick) {
		const title = clean(pick.title)
		const hook = `Try ${title}`
		const service = clean(pick.service)
		return fits(hook)
			? headline(
					hook,
					service
						? `A pick for your taste, streaming on ${service}.`
						: "Picked for you based on your ratings.",
				)
			: headline("A pick for you", `Try ${title}${service ? ` on ${service}` : ""}.`)
	}
	const [landed] = c.arrivals
	if (landed)
		return headline(
			landed.onWishlist === false ? "Now streaming" : "From Want to See",
			`${clean(landed.title?.name)} is now on ${clean(landed.service) || "your services"}.`,
		)
	return headline("Meet your badges", "See how your activity on GoodWatch earns badges.")
}
