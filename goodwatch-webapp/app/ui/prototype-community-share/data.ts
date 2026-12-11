// PROTOTYPE - throwaway (2026-12-11). Shareable growth cards (community brief Q16). Real catalog titles (hard-coded
// by the activity prototype), invented members, invented counts. No follow, compare-link, invite or achievement
// tables exist, so nothing here is read from or written to a database.
import type { ProfileShell } from "~/domain/profile"
import { type MatchTier, matchTier } from "~/domain/profile-taste"
import { MEMBERS, type Member, TITLES, type Title } from "~/ui/prototype-community-activity/data"
import type { CardTitle, ThemeKey } from "~/ui/share-card/model"
import type { ShareListSummary } from "~/ui/share-lists/ShareListTile"

export { MEMBERS, TITLES, type Member, type Title }
const T = TITLES

export const PEOPLE = [0, 1, 3, 30] as const
export type People = (typeof PEOPLE)[number]

/** The viewer, as an invented member. On "send" screens they are the sender. */
export const ME: Member = {
	handle: "rosa",
	avatar: { color: "amber", url: null } as ProfileShell["avatar"],
	match: 99,
	shared: 0,
	hides: {},
}

/** The friend who sent the link, on the recipient's screens. */
export const SENDER = ME

/** The recipient after signing up, with the handle they just picked. */
export const FRIEND: Member = {
	handle: "jules",
	avatar: { color: "sky", url: null } as ProfileShell["avatar"],
	match: 92,
	shared: 0,
	hides: {},
}

/** The share link a member sends: their own compare page, open to anyone. */
export const matchLink = (handle: string) => `goodwatch.app/u/${handle}/match`
export const inviteLink = (handle: string) => `goodwatch.app/join/${handle}`

/** The sender's 9s and 10s: the titles the guest rates on the landing, and the card's posters. */
export const SENDER_LOVES: Title[] = [T.wildwood, T.dune2, T.slowHorses, T.hailMary, T.wildRobot]
/** Popular titles the guest might have seen instead, so a guest who hasn't seen the sender's picks isn't stuck. */
export const POPULAR: Title[] = [T.oppenheimer, T.stranger, T.insideOut, T.spiderverse, T.odyssey]

/** Guests rate this many before the match shows (the Compare tastes page needs 5 liked titles a side). */
export const RATE_TARGET = 5

// ---------- Compare results ----------

export const RESULTS = { twins: 92, like: 78, apart: 41 } as const
export type ResultKey = keyof typeof RESULTS
export const RESULT_LABELS: Record<ResultKey, string> = {
	twins: "Taste twins",
	like: "Like-minded",
	apart: "Different worlds",
}

export interface Reveal {
	percent: number
	tier: MatchTier
	/** Both scored 8 or more. */
	both: Title[]
	/** The widest gap: theirs, yours. */
	split: { title: Title; theirs: number; yours: number }
	/** Their 9s you haven't rated. */
	forYou: Title[]
	/** One kind sentence, never a dig, that the card can carry at any tier. */
	line: string
}

export function revealFor(key: ResultKey): Reveal {
	const percent = RESULTS[key]
	const tier = matchTier(percent)
	if (key === "twins")
		return {
			percent,
			tier,
			both: [T.wildwood, T.dune2, T.slowHorses, T.wildRobot],
			split: { title: T.stranger, theirs: 6, yours: 9 },
			forYou: [T.hailMary, T.odyssey, T.coyote],
			line: "Same 9s, same 10s. Movie night is easy.",
		}
	if (key === "like")
		return {
			percent,
			tier,
			both: [T.dune2, T.slowHorses, T.oppenheimer],
			split: { title: T.from, theirs: 9, yours: 5 },
			forYou: [T.wildwood, T.hailMary, T.godzilla],
			line: "Mostly the same shelf, a few arguments.",
		}
	return {
		percent,
		tier,
		both: [T.dune2],
		split: { title: T.stranger, theirs: 4, yours: 10 },
		forYou: [T.wildwood, T.midsomer, T.conan],
		line: "We agree on one thing: Dune: Part Two.",
	}
}

/** Who already compared with the sender's link, best match first. */
export function comparedWith(n: People) {
	return MEMBERS.slice(0, n)
		.map((m) => ({ member: m, tier: matchTier(m.match) }))
		.sort((a, b) => b.member.match - a.member.match)
}

export function tierCounts(n: People) {
	const counts = new Map<MatchTier, number>()
	for (const { tier } of comparedWith(n)) counts.set(tier, (counts.get(tier) ?? 0) + 1)
	return counts
}

/** "3rd": the viewer's place among everyone who compared with the sender. */
export const ordinal = (n: number) => {
	const s = ["th", "st", "nd", "rd"]
	const v = n % 100
	return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`
}

// ---------- Recap ----------

export const RECAP = {
	year: 2026,
	rated: 212,
	movies: 148,
	shows: 64,
	finished: 9,
	hours: 486,
	newGenre: "Anime",
	identity: "Slow burns, wit, history",
	topFive: [T.wildwood, T.hailMary, T.slowHorses, T.dune2, T.wildRobot],
	best: T.wildwood,
	bestScore: 10,
	/** The month with the most ratings. */
	month: "March",
	monthCount: 41,
	/** Their score furthest above everyone's. */
	against: { title: T.from, yours: 9, everyone: 77 },
}

// ---------- Achievements ----------

export interface Achievement {
	id: string
	name: string
	line: string
	/** What it rewards, in the taste-useful sense (brief Q14). */
	why: string
	icon: "compass" | "hundred" | "check" | "decades"
	titles: Title[]
	earned: string
}

export const ACHIEVEMENTS: Achievement[] = [
	{
		id: "off-path",
		name: "Took a chance",
		line: "Scored 5 titles outside my usual taste",
		why: "Exploring outside your taste",
		icon: "compass",
		titles: [T.chainsaw, T.demonSlayer, T.conan, T.godzilla, T.midsomer],
		earned: "Dec 11, 2026",
	},
	{
		id: "hundred",
		name: "Scores",
		line: "Scored 250 movies and shows",
		why: "Every rating sharpens your matches",
		icon: "hundred",
		titles: [T.wildwood, T.hailMary, T.slowHorses, T.dune2, T.oppenheimer],
		earned: "Nov 30, 2026",
	},
	{
		id: "finisher",
		name: "Saw it through",
		line: "Watched 5 shows to the last episode",
		why: "Finishing shows",
		icon: "check",
		titles: [T.slowHorses, T.stranger, T.from, T.mobland, T.tulsa],
		earned: "Oct 4, 2026",
	},
	{
		id: "decades",
		name: "Time traveler",
		line: "Scored titles from 6 decades",
		why: "Exploring outside your taste",
		icon: "decades",
		titles: [T.dune2, T.oppenheimer, T.midsomer, T.conan, T.stranger],
		earned: "Aug 19, 2026",
	},
]

/** Members (of about 68 active) holding an achievement, by the People switch. */
export const holdersFor = (n: People) => MEMBERS.slice(0, n)

// ---------- Share-list social proof ----------

export const PROOF_TITLE = T.wildwood

/** Invented share lists that contain the proof title. `rank` is its place in that list (1-5). */
export interface ProofList {
	member: Member
	title: string
	rank: number
	design: string
	theme: ThemeKey
	items: Title[]
}

/** List titles are free text and can be about anything, so the proof says which lists, never "loved". */
const LIST_THEMES: { title: string; fill: Title[] }[] = [
	{
		title: "My top 5 movies of all time",
		fill: [T.wildRobot, T.dune2, T.oppenheimer, T.spiderverse],
	},
	{ title: "Most overrated of 2026", fill: [T.hunger, T.spidey, T.clayface, T.toyStory] },
	{ title: "Animation for grown-ups", fill: [T.wildRobot, T.insideOut, T.spiderverse, T.zootopia] },
	{ title: "Biggest letdowns this year", fill: [T.ringsOfPower, T.hunger, T.wicker, T.clayface] },
	{ title: "Movies that wrecked me", fill: [T.oppenheimer, T.insideOut, T.wildRobot, T.hailMary] },
	{ title: "Fell asleep halfway", fill: [T.ringsOfPower, T.midsomer, T.wicker, T.odyssey] },
]
/** Which theme each invented list gets: the first three differ, the rest lean to the first few. */
const THEME_OF = [0, 1, 2, 0, 3, 1, 0, 2, 4, 1, 5, 0, 3, 2, 1]
const DESIGNS = ["podium", "tickets", "filmstrip", "marquee", "cover", "trading"]
const THEMES: ThemeKey[] = ["ember", "royal", "emerald", "rose", "neon", "ice", "acid"]

export function proofLists(n: People): ProofList[] {
	return MEMBERS.slice(0, n).map((member, i) => {
		const theme = LIST_THEMES[THEME_OF[i % THEME_OF.length]]
		const rank = i % 4 === 0 ? 1 : 1 + (i % 5)
		const items = [...theme.fill]
		items.splice(rank - 1, 0, PROOF_TITLE)
		return {
			member,
			title: theme.title,
			rank,
			design: DESIGNS[i % DESIGNS.length],
			theme: THEMES[i % THEMES.length],
			items: items.slice(0, 5),
		}
	})
}

export interface ProofGroup {
	title: string
	lists: ProofList[]
}

/** The lists grouped by their title (in the real build: by prompt, or by titles that read alike), biggest first. */
export function proofGroups(n: People): ProofGroup[] {
	const groups = new Map<string, ProofList[]>()
	for (const l of proofLists(n)) groups.set(l.title, [...(groups.get(l.title) ?? []), l])
	return [...groups.entries()]
		.map(([title, lists]) => ({ title, lists }))
		.sort((a, b) => b.lists.length - a.lists.length)
}

export const cardTitleOf = (x: Title): CardTitle => ({
	key: `${x.mediaType}:${x.tmdbId}`,
	type: x.mediaType,
	title: x.title,
	year: x.year,
	poster: `https://image.tmdb.org/t/p/w342${x.poster}`,
	backdrop: null,
	genre: null,
	score: x.gw,
})

export const summaryOf = (l: ProofList, i: number): ShareListSummary => ({
	id: `proto-${l.member.handle}-${i}`,
	title: l.title,
	design: l.design,
	theme: l.theme,
	date: "Dec 2026",
	items: l.items.map(cardTitleOf),
})

// ---------- Invites ----------

/** Friends who joined through the viewer's invite link. */
export const joinedFor = (n: People) => MEMBERS.slice(0, n)

export const tmdb = (path: string, size = "w342") => `https://image.tmdb.org/t/p/${size}${path}`

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
