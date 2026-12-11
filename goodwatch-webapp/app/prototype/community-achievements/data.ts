// PROTOTYPE - throwaway (community: achievements, levels, yearly recap, leaderboards; brief Q14, 2026-12-11).
// Real catalog titles, copied once so the page needs no database. Every member, score, badge and count is invented:
// no follow or achievement tables exist yet. Nothing here is read from or written to a database.
import type { ProfileTitle } from "~/domain/profile"
import { posterUrl } from "~/ui/profile/parts"
import type { CardTitle } from "~/ui/share-card/model"
import { titlePath } from "~/utils/helpers"

// ---------------------------------------------------------------- titles

type Row = [
	key: string,
	mediaType: "movie" | "show",
	tmdbId: number,
	title: string,
	year: number,
	poster: string,
	gw: number,
	genre: string,
	country: string,
]

const ROWS: Row[] = [
	[
		"wildwood",
		"movie",
		791523,
		"Wildwood",
		2026,
		"/snFM00mpNAfUzUtkdEW0uDEvXA0.jpg",
		89,
		"Animation",
		"US",
	],
	[
		"hailMary",
		"movie",
		687163,
		"Project Hail Mary",
		2026,
		"/iOb2fjXLbpJgyQXe46n1WtGCnaa.jpg",
		85,
		"Sci-Fi",
		"US",
	],
	[
		"odyssey",
		"movie",
		1368337,
		"The Odyssey",
		2026,
		"/5rhTDKUhPYvpdQIijFIs5VoWsON.jpg",
		85,
		"Adventure",
		"US",
	],
	[
		"dune2",
		"movie",
		693134,
		"Dune: Part Two",
		2024,
		"/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg",
		85,
		"Sci-Fi",
		"US",
	],
	[
		"godzilla",
		"movie",
		1381071,
		"Godzilla Minus Zero",
		2026,
		"/hSmIJluOJmTWvJs4d7kHRxjc8s8.jpg",
		82,
		"Action",
		"Japan",
	],
	[
		"wildRobot",
		"movie",
		1184918,
		"The Wild Robot",
		2024,
		"/wTnV3PCVW5O92JMrFvvrRcV39RU.jpg",
		88,
		"Animation",
		"US",
	],
	[
		"oppenheimer",
		"movie",
		872585,
		"Oppenheimer",
		2023,
		"/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
		87,
		"Drama",
		"UK",
	],
	[
		"coyote",
		"movie",
		1204680,
		"Coyote vs. Acme",
		2026,
		"/kYDCl2y0VPvhT5eYWbMRInPoB03.jpg",
		83,
		"Comedy",
		"US",
	],
	[
		"slowHorses",
		"show",
		95480,
		"Slow Horses",
		2022,
		"/AdYr4DjOgXvDUMwu6vEhZy1Rnxk.jpg",
		85,
		"Crime",
		"UK",
	],
	[
		"stranger",
		"show",
		66732,
		"Stranger Things",
		2016,
		"/uOOtwVbSr4QDjAGIifLDwpb2Pdl.jpg",
		82,
		"Sci-Fi",
		"US",
	],
	["from", "show", 124364, "FROM", 2022, "/pRtJagIxpfODzzb0T0NAvZSzErC.jpg", 77, "Horror", "US"],
	[
		"conan",
		"show",
		30983,
		"Detective Conan",
		1996,
		"/iHfA63x7rFaWbP2C832uCe2r0zy.jpg",
		82,
		"Mystery",
		"Japan",
	],
	[
		"midsomer",
		"show",
		764,
		"Midsomer Murders",
		1997,
		"/pz7tsWxe0TTdfJnWPjZAEnrSl5M.jpg",
		81,
		"Crime",
		"UK",
	],
	[
		"spirited",
		"movie",
		129,
		"Spirited Away",
		2001,
		"/jUo8cNmU400WtZiJss45HNXlQ2e.jpg",
		92,
		"Animation",
		"Japan",
	],
	[
		"parasite",
		"movie",
		496243,
		"Parasite",
		2019,
		"/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
		92,
		"Thriller",
		"South Korea",
	],
	[
		"arrival",
		"movie",
		329865,
		"Arrival",
		2016,
		"/pEzNVQfdzYDzVK0XqxERIw2x2se.jpg",
		84,
		"Sci-Fi",
		"US",
	],
	[
		"godfather",
		"movie",
		238,
		"The Godfather",
		1972,
		"/3bhkrj58Vtu7enYsRolD1fZdja1.jpg",
		95,
		"Crime",
		"US",
	],
	[
		"haine",
		"movie",
		406,
		"La Haine",
		1995,
		"/OHdz4GxlkcdLubyo7bSoIBkibu.jpg",
		91,
		"Drama",
		"France",
	],
	[
		"rearWindow",
		"movie",
		567,
		"Rear Window",
		1954,
		"/ILVF0eJxHMddjxeQhswFtpMtqx.jpg",
		93,
		"Mystery",
		"US",
	],
	[
		"casablanca",
		"movie",
		289,
		"Casablanca",
		1943,
		"/lGCEKlJo2CnWydQj7aamY7s1S7Q.jpg",
		93,
		"Romance",
		"US",
	],
	[
		"samurai",
		"movie",
		346,
		"Seven Samurai",
		1954,
		"/lOMGc8bnSwQhS4XyE1S99uH8NXf.jpg",
		94,
		"Action",
		"Japan",
	],
	[
		"pan",
		"movie",
		1417,
		"Pan's Labyrinth",
		2006,
		"/khBQ6nN5FLfg9XgPXIZDkABJjqo.jpg",
		90,
		"Fantasy",
		"Mexico",
	],
	[
		"separation",
		"movie",
		60243,
		"A Separation",
		2011,
		"/xQadpnoLokxzN3hRpCPbBGpxsiz.jpg",
		91,
		"Drama",
		"Iran",
	],
	[
		"thirdMan",
		"movie",
		1092,
		"The Third Man",
		1949,
		"/vqnFHTx1phgTAsLfxZoejSbMVHA.jpg",
		91,
		"Thriller",
		"UK",
	],
	[
		"fireflies",
		"movie",
		12477,
		"Grave of the Fireflies",
		1988,
		"/k9tv1rXZbOhH7eiCk378x61kNQ1.jpg",
		92,
		"Animation",
		"Japan",
	],
	["ran", "movie", 11645, "Ran", 1985, "/dGgiXMWDcS5aJTBEFu7bmaQPNox.jpg", 91, "Drama", "Japan"],
	[
		"blows",
		"movie",
		147,
		"The 400 Blows",
		1959,
		"/12PuU23kkDLvTd0nb8hMlE3oShB.jpg",
		91,
		"Drama",
		"France",
	],
	["psycho", "movie", 539, "Psycho", 1960, "/yz4QVqPx3h1hD1DfqqQkCq3rmxW.jpg", 92, "Horror", "US"],
	[
		"avatar",
		"show",
		246,
		"Avatar: The Last Airbender",
		2005,
		"/yaGt4GIutpbXHsv48tWceWg6s56.jpg",
		96,
		"Animation",
		"US",
	],
	[
		"fma",
		"show",
		31911,
		"Fullmetal Alchemist: Brotherhood",
		2009,
		"/5ZFUEOULaVml7pQuXxhpR2SmVUw.jpg",
		95,
		"Animation",
		"Japan",
	],
	[
		"breaking",
		"show",
		1396,
		"Breaking Bad",
		2008,
		"/anFx9aTOOYqgS3v7x3R84Kz67ly.jpg",
		92,
		"Crime",
		"US",
	],
	[
		"saul",
		"show",
		60059,
		"Better Call Saul",
		2015,
		"/fC2HDm5t0kHl7mTm7jxMR31b7by.jpg",
		91,
		"Crime",
		"US",
	],
	[
		"fleabag",
		"show",
		67070,
		"Fleabag",
		2016,
		"/vFn0nLPcIggPH5LTWWaJ2hcsGlc.jpg",
		91,
		"Comedy",
		"UK",
	],
	[
		"band",
		"show",
		4613,
		"Band of Brothers",
		2001,
		"/eLdcio9HBKzsdIJGeD80oObDfkr.jpg",
		91,
		"War",
		"US",
	],
	[
		"vinland",
		"show",
		88803,
		"Vinland Saga",
		2019,
		"/vUHlpA5c1NXkds59reY3HMb4Abs.jpg",
		92,
		"Animation",
		"Japan",
	],
]

export interface Title extends ProfileTitle {
	genre: string
	country: string
}

export const TITLES: Record<string, Title> = Object.fromEntries(
	ROWS.map(([key, mediaType, tmdbId, title, year, poster, gw, genre, country]) => [
		key,
		{
			key,
			mediaType,
			tmdbId,
			title,
			year,
			poster,
			backdrop: null,
			href: titlePath(mediaType, tmdbId, title),
			score: null,
			gw,
			date: null,
			genre,
			country,
		} satisfies Title,
	]),
)

export const t = (key: string): Title => TITLES[key]

/** A title as a share card prints it, with the owner's score. */
export const cardTitle = (key: string, score: number | null = null): CardTitle => {
	const x = t(key)
	return {
		key: `${x.mediaType}:${x.tmdbId}`,
		type: x.mediaType,
		title: x.title,
		year: x.year,
		poster: posterUrl(x.poster, "w500"),
		backdrop: null,
		genre: x.genre,
		score,
	}
}

// ---------------------------------------------------------------- people

/** People you follow, the switcher's count: nobody yet, one friend, a few, a lot (for today's ~68 active members). */
export const PEOPLE = [0, 1, 3, 30] as const
export type People = (typeof PEOPLE)[number]
export const peopleLabel = (n: People) => (n === 0 ? "Nobody" : String(n))

export type AvatarColor = "amber" | "rose" | "violet" | "sky" | "emerald" | "slate"

export interface Member {
	handle: string
	color: AvatarColor
	/** This month: firsts (a new genre, decade or country scored for the first time). */
	firsts: number
	/** This month: shows finished. */
	finished: number
	/** This month: titles outside their usual (match 50–59) scored. */
	chances: number
	/** This month: reviews written (the text on a score). */
	reviews: number
	/** Level, for the levels variant. */
	level: number
	/** Badges earned in total. */
	badges: number
	/** Whether they follow you back (friends). */
	friend?: boolean
}

const FOLLOWED: Member[] = [
	{
		handle: "kenji_watches",
		color: "sky",
		firsts: 9,
		finished: 2,
		chances: 6,
		reviews: 1,
		level: 9,
		badges: 17,
		friend: true,
	},
	{
		handle: "noor.reels",
		color: "rose",
		firsts: 4,
		finished: 3,
		chances: 2,
		reviews: 4,
		level: 6,
		badges: 11,
		friend: true,
	},
	{
		handle: "tomasz",
		color: "emerald",
		firsts: 12,
		finished: 0,
		chances: 9,
		reviews: 0,
		level: 11,
		badges: 21,
	},
	{
		handle: "ines_after_dark",
		color: "violet",
		firsts: 2,
		finished: 4,
		chances: 1,
		reviews: 2,
		level: 5,
		badges: 9,
	},
	{
		handle: "bo_sees_all",
		color: "amber",
		firsts: 7,
		finished: 1,
		chances: 3,
		reviews: 0,
		level: 8,
		badges: 14,
	},
	{
		handle: "marisol",
		color: "slate",
		firsts: 1,
		finished: 2,
		chances: 0,
		reviews: 3,
		level: 4,
		badges: 7,
	},
]
const MORE = [
	"quietcinema",
	"ada_k",
	"filmfrog",
	"reelrosa",
	"midnight_mo",
	"the_otto",
	"juno.frames",
	"big_pete",
	"lumi",
	"cass_n",
	"harpo",
	"wren_watches",
	"dex",
	"saoirse_m",
	"yuki.s",
	"ozzie",
	"fen",
	"priya_pix",
	"gus",
	"ilse",
	"kofi",
	"nell_on_film",
	"rafa",
	"sunny_d",
]
const COLORS: AvatarColor[] = ["rose", "sky", "emerald", "amber", "violet", "slate"]
const ALL_FOLLOWED: Member[] = [
	...FOLLOWED,
	...MORE.map((handle, i) => ({
		handle,
		color: COLORS[i % COLORS.length],
		firsts: (i * 7) % 11,
		finished: (i * 3) % 5,
		chances: (i * 5) % 8,
		reviews: i % 4 === 0 ? 1 : 0,
		level: 2 + ((i * 5) % 9),
		badges: 3 + ((i * 7) % 15),
		friend: i % 5 === 0,
	})),
]

export const followed = (n: People): Member[] => ALL_FOLLOWED.slice(0, n)

/** Members who aren't followed: the Everyone board at today's size (~68 active this month). */
const EVERYONE_EXTRA: Member[] = [
	{
		handle: "cinephile_ana",
		color: "violet",
		firsts: 14,
		finished: 1,
		chances: 11,
		reviews: 2,
		level: 13,
		badges: 24,
	},
	{
		handle: "vhs_vik",
		color: "amber",
		firsts: 11,
		finished: 3,
		chances: 4,
		reviews: 0,
		level: 10,
		badges: 19,
	},
	{
		handle: "sofa_sam",
		color: "sky",
		firsts: 3,
		finished: 6,
		chances: 1,
		reviews: 1,
		level: 7,
		badges: 12,
	},
	{
		handle: "greta.g",
		color: "emerald",
		firsts: 8,
		finished: 2,
		chances: 7,
		reviews: 5,
		level: 9,
		badges: 16,
	},
]
export const EVERYONE: Member[] = [...EVERYONE_EXTRA, ...ALL_FOLLOWED]
/** Members active this month, the Everyone board's total (from the size study: ~68). */
export const ACTIVE_THIS_MONTH = 68

// ---------------------------------------------------------------- you

/** You: the viewer, on their own profile. Invented. */
export const YOU = {
	handle: "lena_frames",
	color: "amber" as AvatarColor,
	since: "March 2025",
	scored: 486,
	seen: 512,
	firsts: 6,
	finished: 2,
	chances: 4,
	reviews: 1,
	level: 7,
	xp: 2310,
	levelFrom: 2100,
	levelTo: 2800,
}

// ---------------------------------------------------------------- badges

export type Family = "scores" | "exploring" | "finishing" | "sharing"

export const FAMILIES: { key: Family; name: string; line: string }[] = [
	{ key: "scores", name: "Scoring", line: "Every score teaches GoodWatch your taste." },
	{
		key: "exploring",
		name: "Exploring",
		line: "Titles outside your usual, other decades, other countries.",
	},
	{ key: "finishing", name: "Finishing shows", line: "Seeing a show through to its last episode." },
	{ key: "sharing", name: "Words and lists", line: "Reviews, share lists and comparing tastes." },
]

export type BadgeIcon =
	| "star"
	| "fingerprint"
	| "scale"
	| "compass"
	| "sparkles"
	| "clock"
	| "globe"
	| "squares"
	| "check"
	| "trophy"
	| "arrowPath"
	| "pencil"
	| "list"
	| "users"

export interface Badge {
	key: string
	family: Family
	icon: BadgeIcon
	name: string
	/** What it asks, in plain words. */
	asks: string
	/** Tiers: the counts that light the next step. One tier = a one-off badge. */
	tiers: number[]
	/** Your progress toward the tiers. */
	have: number
	/** The unit for progress words ("12 more scores"). */
	unit: [string, string]
	/** When you reached your latest tier, if any. */
	earned?: string
	/** Members who have its first tier (invented, out of 68 active). */
	members: number
	/** The titles that earned it, for the achievement card. */
	titles?: string[]
	/** How it counts, when that's not obvious: the guardrail against junk volume. */
	counts?: string
}

export const BADGES: Badge[] = [
	{
		key: "taste-ready",
		family: "scores",
		icon: "fingerprint",
		name: "Taste ready",
		asks: "Like 5 titles, so GoodWatch can match titles to you",
		tiers: [5],
		have: 5,
		unit: ["liked title", "liked titles"],
		earned: "March 2025",
		members: 61,
	},
	{
		key: "scores",
		family: "scores",
		icon: "star",
		name: "Scores",
		asks: "Score titles you've seen",
		tiers: [10, 50, 100, 250, 500, 1000],
		have: 486,
		unit: ["score", "scores"],
		earned: "August 2026",
		members: 52,
		counts:
			"Each title counts once: changing a score doesn't count again. Imported scores count too, but don't bring a moment or move a leaderboard. The last step is 1,000.",
	},
	{
		key: "full-range",
		family: "scores",
		icon: "scale",
		name: "Full range",
		asks: "Use at least 8 different scores, from low to high",
		tiers: [8],
		have: 8,
		unit: ["different score", "different scores"],
		earned: "May 2025",
		members: 23,
		counts:
			"Rewards honest scores: a 3 teaches GoodWatch as much as a 10. It never asks for a particular score.",
	},
	{
		key: "chances",
		family: "exploring",
		icon: "compass",
		name: "Took a chance",
		asks: "Score titles outside your usual (a 50–59% match)",
		tiers: [5, 25, 100],
		have: 31,
		unit: ["title outside your usual", "titles outside your usual"],
		earned: "October 2026",
		members: 14,
		titles: ["separation", "conan", "from", "midsomer", "blows"],
		counts:
			"Only titles you've seen and scored. Low scores count just as much: trying is the point.",
	},
	{
		key: "surprise",
		family: "exploring",
		icon: "sparkles",
		name: "Happy surprise",
		asks: "Love a title (8 or more) that was outside your usual",
		tiers: [1, 5],
		have: 3,
		unit: ["happy surprise", "happy surprises"],
		earned: "June 2026",
		members: 9,
		titles: ["separation"],
	},
	{
		key: "decades",
		family: "exploring",
		icon: "clock",
		name: "Time traveler",
		asks: "Score titles from different decades",
		tiers: [4, 6, 8],
		have: 7,
		unit: ["decade", "decades"],
		earned: "November 2026",
		members: 18,
		titles: ["casablanca", "thirdMan", "rearWindow", "psycho", "godfather"],
	},
	{
		key: "countries",
		family: "exploring",
		icon: "globe",
		name: "Around the world",
		asks: "Score titles made in different countries",
		tiers: [5, 10, 20],
		have: 9,
		unit: ["country", "countries"],
		earned: "April 2026",
		members: 20,
		titles: ["samurai", "separation", "pan", "haine", "parasite"],
	},
	{
		key: "genres",
		family: "exploring",
		icon: "squares",
		name: "Genre hopper",
		asks: "Like something in different genres",
		tiers: [6, 10, 15],
		have: 11,
		unit: ["genre", "genres"],
		earned: "September 2026",
		members: 26,
	},
	{
		key: "finished",
		family: "finishing",
		icon: "check",
		name: "Saw it through",
		asks: "Finish shows to their last episode",
		tiers: [1, 5, 25, 50],
		have: 22,
		unit: ["show finished", "shows finished"],
		earned: "February 2026",
		members: 33,
		counts:
			"A show counts when its last aired episode is watched, not when it's marked finished in one go.",
	},
	{
		key: "long-haul",
		family: "finishing",
		icon: "trophy",
		name: "The long haul",
		asks: "Finish a show with 100 or more episodes",
		tiers: [1],
		have: 0,
		unit: ["long show", "long shows"],
		members: 4,
	},
	{
		key: "back-on",
		family: "finishing",
		icon: "arrowPath",
		name: "Back on track",
		asks: "Finish a show you had put on hold",
		tiers: [1],
		have: 1,
		unit: ["show", "shows"],
		earned: "July 2026",
		members: 7,
	},
	{
		key: "review",
		family: "sharing",
		icon: "pencil",
		name: "In your words",
		asks: "Write reviews (the text on your score)",
		tiers: [1, 10, 50],
		have: 3,
		unit: ["review", "reviews"],
		earned: "November 2026",
		members: 4,
		counts: "A review counts from a full sentence (about 60 characters) and once per title.",
	},
	{
		key: "list",
		family: "sharing",
		icon: "list",
		name: "Top 5",
		asks: "Make a share list",
		tiers: [1, 5],
		have: 1,
		unit: ["share list", "share lists"],
		earned: "January 2026",
		members: 12,
	},
	{
		key: "compare",
		family: "sharing",
		icon: "users",
		name: "Compared tastes",
		asks: "Compare tastes with another member",
		tiers: [1],
		have: 0,
		unit: ["comparison", "comparisons"],
		members: 3,
	},
]

/** The tier you have reached (0 = none yet) and the next one, if any. */
export function tierOf(b: Badge) {
	const reached = b.tiers.filter((n) => b.have >= n).length
	const next = b.tiers[reached] ?? null
	return { reached, next, done: next == null }
}

export const isEarned = (b: Badge) => tierOf(b).reached > 0

/** "12 more scores" toward the next tier, or null at the top. */
export function toNext(b: Badge): string | null {
	const { next } = tierOf(b)
	if (next == null) return null
	const left = next - b.have
	return `${left.toLocaleString("en-US")} more ${left === 1 ? b.unit[0] : b.unit[1]}`
}

/** "250 scores" for the tier at index i. */
export const tierWords = (b: Badge, i: number) =>
	`${b.tiers[i].toLocaleString("en-US")} ${b.tiers[i] === 1 ? b.unit[0] : b.unit[1]}`

/** Which followed members have a badge (deterministic, invented). */
export const followedWith = (b: Badge, people: Member[]) =>
	people
		.filter((m, i) => (m.handle.length + i + b.key.length) % 3 !== 0 || b.members > 40)
		.slice(0, 8)

// ---------------------------------------------------------------- levels (variant only)

export const XP_RULES: { action: string; xp: string; cap: string }[] = [
	{
		action: "Score a title you've seen",
		xp: "2",
		cap: "Up to 40 XP a day; imported scores earn none",
	},
	{
		action: "Score your first title in a new genre, decade or country",
		xp: "10",
		cap: "Once per genre, decade, country",
	},
	{ action: "Score a title outside your usual", xp: "5", cap: "Up to 25 XP a day" },
	{ action: "Finish a show", xp: "25", cap: "Last aired episode watched" },
	{ action: "Write a review", xp: "15", cap: "From a full sentence, once per title" },
	{ action: "Make a share list", xp: "20", cap: "Up to 3 lists a week" },
	{ action: "Earn a badge step", xp: "50", cap: "" },
]

export const XP_LATELY: { when: string; what: string; xp: number; title?: string }[] = [
	{ when: "Today", what: "Finished Slow Horses", xp: 25, title: "slowHorses" },
	{ when: "Today", what: "Scored 14 titles", xp: 28 },
	{ when: "Yesterday", what: "First title from Iran: A Separation", xp: 10, title: "separation" },
	{ when: "Yesterday", what: "Took a chance on Detective Conan", xp: 5, title: "conan" },
	{ when: "Tuesday", what: "Badge step: Time traveler, 6 decades", xp: 50 },
	{ when: "Monday", what: "Wrote a review of The Third Man", xp: 15, title: "thirdMan" },
]

// ---------------------------------------------------------------- recap 2026 (you)

export const RECAP = {
	year: 2026,
	scored: 214,
	movies: 151,
	shows: 63,
	finished: 14,
	hours: 418,
	/** Titles seen per month, January to December (December so far). */
	months: [14, 11, 19, 16, 22, 17, 25, 21, 18, 23, 20, 8],
	top5: [
		{ key: "wildwood", score: 10 },
		{ key: "separation", score: 10 },
		{ key: "hailMary", score: 9 },
		{ key: "samurai", score: 9 },
		{ key: "slowHorses", score: 9 },
	],
	/** Genres that grew most against last year. */
	grew: [
		{ genre: "Drama", from: 12, to: 31 },
		{ genre: "Mystery", from: 4, to: 15 },
		{ genre: "Animation", from: 9, to: 18 },
	],
	newDecades: ["1940s", "1950s"],
	newCountries: ["Iran", "Mexico", "France"],
	surprise: { key: "separation", match: 56, score: 10 },
	scoreWords:
		"You score generously but honestly: your middle score is 7, and one title in eight got a 4 or less.",
	finishedShows: ["slowHorses", "fleabag", "band", "vinland", "conan"],
	badgesThisYear: ["chances", "decades", "countries", "review", "list", "finished"],
	/** The title the most people you follow also scored this year. */
	shared: "dune2",
}
