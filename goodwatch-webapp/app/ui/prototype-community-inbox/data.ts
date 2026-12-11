// PROTOTYPE - throwaway (community inbox exploration, 2026-12-11). Invented inbox entries for invented members, on
// real catalog titles borrowed from the member activity prototype. No follow, comment, reaction, achievement or
// inbox tables exist, so nothing here is read from or written to a database.
import {
	MEMBERS,
	type Member,
	TITLES,
	type Title,
	memberByHandle,
} from "~/ui/prototype-community-activity/data"

export { type Member, type Title, tierOf } from "~/ui/prototype-community-activity/data"

export const PEOPLE = [0, 1, 3, 30] as const
export type People = (typeof PEOPLE)[number]

export type Kind = "follow" | "reaction" | "reply" | "neighbor" | "achievement" | "available"

/** The kinds in the order Settings and the grouped layout list them. */
export const KINDS: { kind: Kind; label: string; hint: string; group: string }[] = [
	{
		kind: "follow",
		label: "New followers",
		hint: "Someone starts following you.",
		group: "People",
	},
	{
		kind: "reply",
		label: "Replies to your comments",
		hint: "Someone answers a comment or review you wrote.",
		group: "Replies and reactions",
	},
	{
		kind: "reaction",
		label: "Reactions",
		hint: "Reactions to your reviews, comments and share lists, gathered per day.",
		group: "Replies and reactions",
	},
	{
		kind: "neighbor",
		label: "Taste neighbors rate your Wishlist",
		hint: "Members close to your taste score a title on your Wishlist.",
		group: "Your Wishlist",
	},
	{
		kind: "available",
		label: "Newly available",
		hint: "A Wishlist title lands on your services. Watch already marks these; this lists them here too.",
		group: "Your Wishlist",
	},
	{
		kind: "achievement",
		label: "Achievements",
		hint: "You earn an achievement for rating, finishing shows or exploring.",
		group: "Achievements",
	},
]

export type ReactionKey = "agree" | "love" | "funny" | "hmm"
export const REACTION_EMOJI: Record<ReactionKey, { emoji: string; label: string }> = {
	agree: { emoji: "👍", label: "Agree" },
	love: { emoji: "❤️", label: "Love this" },
	funny: { emoji: "😂", label: "Funny" },
	hmm: { emoji: "🤔", label: "Not sure" },
}

export interface Entry {
	id: string
	kind: Kind
	/** Hours ago; the newest member in a gathered entry. */
	ago: number
	/** Who did it. Several for gathered follows and reactions; for neighbors, the members behind the scores. */
	who: Member[]
	title?: Title
	/** What of yours it is about: "your review of", "your comment on". */
	about?: string
	/** Words after the title: "· S5 E8", or a share list's name. */
	aboutDetail?: string
	/** What you wrote, quoted small. */
	yours?: string
	/** A reply's words. */
	text?: string
	reactions?: Partial<Record<ReactionKey, number>>
	/** Neighbor scores, one per member in `who`. */
	scores?: number[]
	service?: string
	achievement?: { name: string; line: string; next?: string }
}

const T = TITLES
const who = (...handles: string[]) => handles.map(memberByHandle)
const many = (from: number, n: number) => MEMBERS.slice(from, from + n)

const MY_REVIEW = "Season 4 is the best one yet. Lamb at his worst and his best."
const MY_COMMENT = "Too long, but that ending."
const MY_LIST = "Best of 2026 so far"

const wildwood: Entry = {
	id: "avail-wildwood",
	kind: "available",
	ago: 20,
	who: [],
	title: T.wildwood,
	service: "Netflix",
}

/** The inbox at a given number of members involved this week (0, 1, 3, 30), newest first. */
export function entriesFor(people: People): Entry[] {
	const list: Entry[] = []
	if (people === 0) list.push(wildwood)
	if (people === 1)
		list.push(
			{ id: "f1", kind: "follow", ago: 3, who: who("ana") },
			wildwood,
			{
				id: "r1",
				kind: "reaction",
				ago: 26,
				who: who("ana"),
				title: T.slowHorses,
				about: "your review of",
				yours: MY_REVIEW,
				reactions: { love: 1 },
			},
			{
				id: "a1",
				kind: "achievement",
				ago: 52,
				who: [],
				achievement: {
					name: "50 ratings",
					line: "You rated 50 titles.",
					next: "Next: 100 ratings",
				},
			},
		)
	if (people === 3)
		list.push(
			{ id: "f1", kind: "follow", ago: 3, who: who("ana") },
			{
				id: "re1",
				kind: "reply",
				ago: 5,
				who: who("lou"),
				title: T.stranger,
				about: "your comment on",
				aboutDetail: "S5 E8",
				yours: MY_COMMENT,
				text: "Agreed on the length, but the last ten minutes earned all of it.",
			},
			{
				id: "r2",
				kind: "reaction",
				ago: 9,
				who: who("ana", "mika"),
				about: "your share list",
				aboutDetail: MY_LIST,
				reactions: { love: 2 },
			},
			wildwood,
			{
				id: "n1",
				kind: "neighbor",
				ago: 30,
				who: who("lou"),
				title: T.hailMary,
				scores: [9],
			},
			{
				id: "r1",
				kind: "reaction",
				ago: 40,
				who: who("ana"),
				title: T.slowHorses,
				about: "your review of",
				yours: MY_REVIEW,
				reactions: { agree: 1 },
			},
			{
				id: "a1",
				kind: "achievement",
				ago: 60,
				who: [],
				achievement: {
					name: "Off the usual path",
					line: "You rated 5 titles outside your usual taste.",
				},
			},
			{ id: "f-old", kind: "follow", ago: 200, who: who("mika") },
		)
	if (people === 30)
		list.push(
			{ id: "f1", kind: "follow", ago: 2, who: many(3, 6) },
			{
				id: "re1",
				kind: "reply",
				ago: 4,
				who: who("lou"),
				title: T.stranger,
				about: "your comment on",
				aboutDetail: "S5 E8",
				yours: MY_COMMENT,
				text: "Agreed on the length, but the last ten minutes earned all of it.",
			},
			{
				id: "re2",
				kind: "reply",
				ago: 7,
				who: who("wren"),
				title: T.slowHorses,
				about: "your review of",
				yours: MY_REVIEW,
				text: "Hard disagree, season 2 was the peak. Still a great show.",
			},
			{
				id: "r1",
				kind: "reaction",
				ago: 8,
				who: [...who("ana", "lou"), ...many(9, 12)],
				title: T.slowHorses,
				about: "your review of",
				yours: MY_REVIEW,
				reactions: { agree: 8, love: 4, funny: 2 },
			},
			{
				id: "n1",
				kind: "neighbor",
				ago: 11,
				who: who("yara", "wren", "lena", "ida", "noor"),
				title: T.hailMary,
				scores: [9, 9, 8, 10, 8],
			},
			{
				id: "a1",
				kind: "achievement",
				ago: 14,
				who: [],
				achievement: {
					name: "100 ratings",
					line: "You rated 100 titles.",
					next: "Next: 250 ratings",
				},
			},
			wildwood,
			{
				id: "r2",
				kind: "reaction",
				ago: 28,
				who: [...who("ana", "mika"), ...many(21, 7)],
				about: "your share list",
				aboutDetail: MY_LIST,
				reactions: { love: 6, agree: 3 },
			},
			{ id: "f2", kind: "follow", ago: 31, who: who("ines", "oona") },
			{
				id: "re3",
				kind: "reply",
				ago: 34,
				who: who("lena"),
				about: "your comment on the share list",
				aboutDetail: "Cozy mysteries for winter",
				yours: "Add Midsomer Murders and this list is perfect.",
				text: "Done! And thanks for the tip about Detective Conan.",
			},
			{
				id: "n2",
				kind: "neighbor",
				ago: 44,
				who: who("theo", "pia", "nils"),
				title: T.wildRobot,
				scores: [8, 8, 7],
			},
			{
				id: "avail-robot",
				kind: "available",
				ago: 50,
				who: [],
				title: T.wildRobot,
				service: "Prime Video",
			},
			{
				id: "r3",
				kind: "reaction",
				ago: 70,
				who: many(14, 5),
				title: T.stranger,
				about: "your comment on",
				aboutDetail: "S5 E8",
				yours: MY_COMMENT,
				reactions: { agree: 3, funny: 2 },
			},
			{
				id: "a2",
				kind: "achievement",
				ago: 96,
				who: [],
				achievement: { name: "10 shows finished", line: "You finished 10 shows." },
			},
			{ id: "f-old", kind: "follow", ago: 190, who: many(24, 4) },
			{
				id: "r-old",
				kind: "reaction",
				ago: 220,
				who: many(16, 6),
				about: "your share list",
				aboutDetail: MY_LIST,
				reactions: { love: 6 },
			},
		)
	return list.sort((a, b) => a.ago - b.ago)
}

/** Newer than your last visit (30 hours ago in this prototype). */
export const NEW_BEFORE = 30
export const THIS_WEEK = 168

/** Whether an entry counts toward the inbox's number. Newly available stays Watch's news. */
export const counts = (e: Entry) => e.kind !== "available"

export function whenOf(ago: number) {
	if (ago < 1) return "just now"
	if (ago < 24) return `${Math.round(ago)} h`
	const days = Math.round(ago / 24)
	return days === 1 ? "yesterday" : `${days} days`
}

/** "3 h ago", "yesterday", "4 days ago". */
export function agoWords(ago: number) {
	const w = whenOf(ago)
	return w === "yesterday" || w === "just now" ? w : `${w} ago`
}

export function dayOf(ago: number) {
	if (ago < 12) return "Today"
	if (ago < 36) return "Yesterday"
	if (ago < THIS_WEEK) return "Earlier this week"
	return "Last week"
}

export const reactionTotal = (e: Entry) =>
	Object.values(e.reactions ?? {}).reduce((sum, n) => sum + (n ?? 0), 0)

/** Wishlist entries gathered per title: a title can land on a service and get neighbor scores in the same week. */
export function wishlistByTitle(list: Entry[]) {
	const out: { title: Title; available?: Entry; neighbor?: Entry; ids: string[] }[] = []
	for (const e of list) {
		if ((e.kind !== "neighbor" && e.kind !== "available") || !e.title) continue
		let row = out.find((r) => r.title.key === e.title?.key)
		if (!row) {
			row = { title: e.title, ids: [] }
			out.push(row)
		}
		row.ids.push(e.id)
		if (e.kind === "available") row.available = e
		else row.neighbor = e
	}
	return out
}
