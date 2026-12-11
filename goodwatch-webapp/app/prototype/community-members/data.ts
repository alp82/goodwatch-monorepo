// PROTOTYPE - throwaway (community: finding members). Real catalog titles, copied once from the catalog so the page
// needs no database, and invented members: follow tables don't exist yet, so every handle here is made up.
import type { ProfileTitle } from "~/domain/profile"
import { titlePath } from "~/utils/helpers"

type Row = [
	mediaType: "movie" | "show",
	tmdbId: number,
	title: string,
	year: number,
	poster: string,
	gw: number,
]

const ROWS: Row[] = [
	["movie", 129, "Spirited Away", 2001, "/jUo8cNmU400WtZiJss45HNXlQ2e.jpg", 92],
	["movie", 496243, "Parasite", 2019, "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", 92],
	["movie", 329865, "Arrival", 2016, "/pEzNVQfdzYDzVK0XqxERIw2x2se.jpg", 84],
	["movie", 238, "The Godfather", 1972, "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg", 95],
	["movie", 680, "Pulp Fiction", 1994, "/vQWk5YBFWF4bZaofAbv0tShwBvQ.jpg", 91],
	["movie", 769, "GoodFellas", 1990, "/9OkCLM73MIU2CrKZbqiT8Ln1wY2.jpg", 91],
	["movie", 406, "La Haine", 1995, "/OHdz4GxlkcdLubyo7bSoIBkibu.jpg", 91],
	["movie", 567, "Rear Window", 1954, "/ILVF0eJxHMddjxeQhswFtpMtqx.jpg", 93],
	["movie", 289, "Casablanca", 1943, "/lGCEKlJo2CnWydQj7aamY7s1S7Q.jpg", 93],
	["movie", 346, "Seven Samurai", 1954, "/lOMGc8bnSwQhS4XyE1S99uH8NXf.jpg", 94],
	["movie", 1417, "Pan's Labyrinth", 2006, "/khBQ6nN5FLfg9XgPXIZDkABJjqo.jpg", 90],
	["movie", 60243, "A Separation", 2011, "/xQadpnoLokxzN3hRpCPbBGpxsiz.jpg", 91],
	["movie", 1092, "The Third Man", 1949, "/vqnFHTx1phgTAsLfxZoejSbMVHA.jpg", 91],
	["movie", 862, "Toy Story", 1995, "/uXDfjJbdP4ijW5hWSBrPrlKpxab.jpg", 91],
	["movie", 120, "The Fellowship of the Ring", 2001, "/6oom5QYQ2yQTMJIbnvbkBL9cHo6.jpg", 90],
	["movie", 12477, "Grave of the Fireflies", 1988, "/k9tv1rXZbOhH7eiCk378x61kNQ1.jpg", 92],
	["movie", 426, "Vertigo", 1958, "/15uOEfqBNTVtDUT7hGBVCka0rZz.jpg", 91],
	["movie", 11645, "Ran", 1985, "/dGgiXMWDcS5aJTBEFu7bmaQPNox.jpg", 91],
	["movie", 147, "The 400 Blows", 1959, "/12PuU23kkDLvTd0nb8hMlE3oShB.jpg", 91],
	["movie", 539, "Psycho", 1960, "/yz4QVqPx3h1hD1DfqqQkCq3rmxW.jpg", 92],
	["show", 246, "Avatar: The Last Airbender", 2005, "/yaGt4GIutpbXHsv48tWceWg6s56.jpg", 96],
	["show", 13916, "Death Note", 2006, "/tCZFfYTIwrR7n94J6G14Y4hAFU6.jpg", 95],
	["show", 31911, "Fullmetal Alchemist: Brotherhood", 2009, "/5ZFUEOULaVml7pQuXxhpR2SmVUw.jpg", 95],
	["show", 40075, "Gravity Falls", 2012, "/qwi3p6PzKfQZ4YXBzv3CP5pO2dE.jpg", 95],
	["show", 30991, "Cowboy Bebop", 1998, "/xDiXDfZwC6XYC6fxHI1jl3A3Ill.jpg", 94],
	["show", 1429, "Attack on Titan", 2013, "/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg", 93],
	["show", 1396, "Breaking Bad", 2008, "/anFx9aTOOYqgS3v7x3R84Kz67ly.jpg", 92],
	["show", 1398, "The Sopranos", 1999, "/rTc7ZXdroqjkKivFPvCPX0Ru7uw.jpg", 92],
	["show", 60059, "Better Call Saul", 2015, "/fC2HDm5t0kHl7mTm7jxMR31b7by.jpg", 91],
	["show", 67070, "Fleabag", 2016, "/vFn0nLPcIggPH5LTWWaJ2hcsGlc.jpg", 91],
	["show", 4613, "Band of Brothers", 2001, "/eLdcio9HBKzsdIJGeD80oObDfkr.jpg", 91],
	["show", 88803, "Vinland Saga", 2019, "/vUHlpA5c1NXkds59reY3HMb4Abs.jpg", 92],
]

export const TITLES: Record<string, ProfileTitle> = Object.fromEntries(
	ROWS.map(([mediaType, tmdbId, title, year, poster, gw]) => {
		const key = `${mediaType}-${tmdbId}`
		return [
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
			} satisfies ProfileTitle,
		]
	}),
)

export const t = (key: string) => TITLES[key]

/** The title page variant's title. */
export const FOCUS = {
	title: TITLES["movie-129"],
	backdrop: "/mSDsSDwaP3E7dEfUPWy4J0djt4O.jpg",
	line: "A girl wanders into a bathhouse for spirits and has to work her way back to her parents.",
}

export type AvatarColor = "amber" | "rose" | "violet" | "sky" | "emerald" | "slate"

export interface Member {
	handle: string
	color: AvatarColor
	/** The Compare tastes match with you, 1 to 99. */
	percent: number
	/** Titles you both scored. Below 30 the match is too early to trust. */
	shared: number
	/** Titles you both scored 8 or more. */
	bothLoved: string[]
	/** One of their 9s or 10s you haven't seen, and the side of your taste it fits. */
	pick: { key: string; why: string } | null
	/** Your follow state with them. */
	youFollow: boolean
	followsYou: boolean
	/** Rated this month. */
	ratedThisMonth: number
	/** Shows finished this month. */
	finishedThisMonth: number
	/** Played together in a YepWatch room or with Discord /together. */
	played: { where: "YepWatch" | "Discord"; when: string; picked: string } | null
	/** Their score for the title page variant's title, when they rated it. */
	focusScore: number | null
	/** Their review line on that title, when they wrote one. */
	focusReview: string | null
	/** A share list they made. */
	list: { name: string; keys: string[]; count: number } | null
	/** Movies and shows seen, for the profile header. */
	seen: number
	since: string
}

// Ordered by how a neighbor list would rank them, best first; the crowd switch takes the first N.
export const MEMBERS: Member[] = [
	{
		handle: "mara.k",
		color: "violet",
		percent: 93,
		shared: 212,
		bothLoved: ["movie-129", "movie-496243", "show-67070", "movie-60243"],
		pick: { key: "movie-147", why: "coming of age" },
		youFollow: true,
		followsYou: true,
		ratedThisMonth: 41,
		finishedThisMonth: 3,
		played: { where: "YepWatch", when: "Saturday", picked: "movie-496243" },
		focusScore: 10,
		focusReview: "Still finds something new on every rewatch. The train scene is the whole film.",
		list: {
			name: "Films that feel like a long walk",
			keys: ["movie-129", "movie-147", "movie-60243", "movie-12477"],
			count: 12,
		},
		seen: 1840,
		since: "March 2025",
	},
	{
		handle: "slowcinema",
		color: "emerald",
		percent: 91,
		shared: 148,
		bothLoved: ["movie-11645", "movie-346", "movie-129"],
		pick: { key: "movie-1092", why: "slow burns" },
		youFollow: true,
		followsYou: false,
		ratedThisMonth: 27,
		finishedThisMonth: 0,
		played: null,
		focusScore: 9,
		focusReview: null,
		list: {
			name: "Kurosawa, ranked by rain",
			keys: ["movie-346", "movie-11645", "movie-1092"],
			count: 8,
		},
		seen: 2310,
		since: "January 2025",
	},
	{
		handle: "kenji_watches",
		color: "sky",
		percent: 86,
		shared: 96,
		bothLoved: ["show-31911", "show-30991", "movie-129"],
		pick: { key: "show-88803", why: "big journeys" },
		youFollow: false,
		followsYou: true,
		ratedThisMonth: 33,
		finishedThisMonth: 2,
		played: { where: "Discord", when: "last week", picked: "show-30991" },
		focusScore: 10,
		focusReview: "No-Face is every awkward kid at a party. I mean that kindly.",
		list: {
			name: "Anime for people who say they don't like anime",
			keys: ["show-31911", "show-30991", "movie-129", "show-88803"],
			count: 10,
		},
		seen: 960,
		since: "June 2025",
	},
	{
		handle: "nightowl_reels",
		color: "rose",
		percent: 82,
		shared: 74,
		bothLoved: ["movie-567", "movie-426", "movie-539"],
		pick: { key: "movie-1092", why: "suspense" },
		youFollow: false,
		followsYou: false,
		ratedThisMonth: 52,
		finishedThisMonth: 1,
		played: null,
		focusScore: 8,
		focusReview: null,
		list: {
			name: "Hitchcock after midnight",
			keys: ["movie-567", "movie-426", "movie-539"],
			count: 7,
		},
		seen: 1520,
		since: "August 2025",
	},
	{
		handle: "popcornpaula",
		color: "amber",
		percent: 78,
		shared: 61,
		bothLoved: ["movie-862", "show-40075", "show-246"],
		pick: { key: "show-246", why: "warmth" },
		youFollow: false,
		followsYou: false,
		ratedThisMonth: 19,
		finishedThisMonth: 4,
		played: { where: "YepWatch", when: "in November", picked: "movie-862" },
		focusScore: 9,
		focusReview: null,
		list: null,
		seen: 640,
		since: "September 2025",
	},
	{
		handle: "theo",
		color: "slate",
		percent: 76,
		shared: 44,
		bothLoved: ["show-1396", "show-60059", "show-1398"],
		pick: { key: "show-1398", why: "moral grey" },
		youFollow: true,
		followsYou: true,
		ratedThisMonth: 12,
		finishedThisMonth: 2,
		played: { where: "YepWatch", when: "yesterday", picked: "show-60059" },
		focusScore: null,
		focusReview: null,
		list: {
			name: "Shows that earn their finale",
			keys: ["show-1396", "show-60059", "show-4613"],
			count: 6,
		},
		seen: 410,
		since: "April 2025",
	},
	{
		handle: "aurelia_v",
		color: "violet",
		percent: 71,
		shared: 58,
		bothLoved: ["movie-1417", "movie-129", "movie-12477"],
		pick: { key: "movie-12477", why: "fairy tales" },
		youFollow: false,
		followsYou: false,
		ratedThisMonth: 9,
		finishedThisMonth: 0,
		played: null,
		focusScore: 10,
		focusReview: "Pan's Labyrinth's gentler cousin.",
		list: null,
		seen: 780,
		since: "May 2025",
	},
	{
		handle: "frame_by_frame",
		color: "sky",
		percent: 68,
		shared: 39,
		bothLoved: ["movie-406", "movie-680"],
		pick: { key: "movie-769", why: "fast talk" },
		youFollow: false,
		followsYou: false,
		ratedThisMonth: 24,
		finishedThisMonth: 1,
		played: null,
		focusScore: 7,
		focusReview: null,
		list: {
			name: "Ninety minutes, no wasted shots",
			keys: ["movie-406", "movie-680", "movie-769"],
			count: 9,
		},
		seen: 1105,
		since: "February 2025",
	},
	{
		handle: "wren",
		color: "emerald",
		percent: 92,
		shared: 14,
		bothLoved: ["movie-129", "show-67070"],
		pick: { key: "show-40075", why: "wit" },
		youFollow: false,
		followsYou: false,
		ratedThisMonth: 31,
		finishedThisMonth: 0,
		played: null,
		focusScore: 9,
		focusReview: null,
		list: null,
		seen: 120,
		since: "November 2025",
	},
	{
		handle: "oskar_b",
		color: "amber",
		percent: 64,
		shared: 22,
		bothLoved: ["movie-238"],
		pick: { key: "movie-769", why: "family sagas" },
		youFollow: false,
		followsYou: false,
		ratedThisMonth: 6,
		finishedThisMonth: 0,
		played: { where: "Discord", when: "in October", picked: "movie-238" },
		focusScore: null,
		focusReview: null,
		list: null,
		seen: 230,
		since: "October 2025",
	},
]

const MORE_HANDLES = [
	"juno88",
	"quietfrank",
	"lumen",
	"bingebeard",
	"tilly.films",
	"deltafox",
	"hollis",
	"pixelpriya",
	"grainy",
	"lowkey_lou",
	"esme",
	"vhs_vic",
	"brightside_ben",
	"noor",
	"saturn_sue",
	"otto",
	"mossy",
	"ruthless_rewind",
	"nadir",
	"cinephile_sam",
]
const COLORS: AvatarColor[] = ["rose", "sky", "emerald", "amber", "violet", "slate"]
const LOVED_POOL = [
	"movie-496243",
	"movie-238",
	"show-1396",
	"movie-680",
	"show-246",
	"movie-120",
	"show-13916",
	"movie-567",
]

// Twenty quieter members fill the crowd of 30: lower matches, fewer titles in common, a few rated Spirited Away.
for (const [i, handle] of MORE_HANDLES.entries()) {
	const percent = 66 - i * 2
	MEMBERS.push({
		handle,
		color: COLORS[i % COLORS.length],
		percent: Math.max(24, percent),
		shared: [52, 47, 35, 31, 28, 19, 12, 8, 6, 3][i % 10],
		bothLoved: [LOVED_POOL[i % LOVED_POOL.length], LOVED_POOL[(i + 3) % LOVED_POOL.length]],
		pick: null,
		youFollow: i === 2 || i === 7,
		followsYou: i === 7 || i === 11,
		ratedThisMonth: [14, 8, 22, 3, 17, 5, 11, 2, 9, 7][i % 10],
		finishedThisMonth: i % 4 === 0 ? 1 : 0,
		played: null,
		focusScore: i % 3 === 0 ? [8, 9, 6, 10, 7, 8, 9][i % 7] : null,
		focusReview: null,
		list: null,
		seen: 80 + i * 37,
		since: "2025",
	})
}

export const CROWDS = [0, 1, 3, 30] as const
export type Crowd = (typeof CROWDS)[number]

/** From this many titles in common a member gets a match (owner, round 2: "5 matches are already a good metric"). */
export const MIN_SHARED = 5

/**
 * How much a match rests on, in four steps by titles in common: 5-14, 15-29, 30-49, 50 and more. The meter fills one
 * step per band; the tier words stay the same at every count (owner, Q27: bar only).
 */
export const BASIS_STEPS = [5, 15, 30, 50] as const
export const basisStep = (shared: number) => BASIS_STEPS.filter((n) => shared >= n).length
