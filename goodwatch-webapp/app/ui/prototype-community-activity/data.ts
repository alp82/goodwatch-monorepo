// PROTOTYPE - throwaway (community activity exploration, 2026-12-11). Real catalog titles (read once from the
// GoodWatch catalog, hard-coded here), invented members and invented activity. No follow, comment or achievement
// tables exist yet, so nothing here is read from or written to a database.
import type { ProfileShell } from "~/domain/profile"
import { matchTier } from "~/domain/profile-taste"
import type { CardTitle } from "~/ui/share-card/model"
import type { ThemeKey } from "~/ui/share-card/model"

export interface Title {
	key: string
	tmdbId: number
	mediaType: "movie" | "show"
	title: string
	year: number
	poster: string
	gw: number
}

const t = (
	key: string,
	mediaType: Title["mediaType"],
	tmdbId: number,
	title: string,
	year: number,
	poster: string,
	gw: number,
): Title => ({ key, tmdbId, mediaType, title, year, poster, gw })

export const TITLES = {
	odyssey: t(
		"odyssey",
		"movie",
		1368337,
		"The Odyssey",
		2026,
		"/5rhTDKUhPYvpdQIijFIs5VoWsON.jpg",
		85,
	),
	spidey: t(
		"spidey",
		"movie",
		969681,
		"Spider-Man: Brand New Day",
		2026,
		"/bjiS5ipwxb9JFy3XRRN4OAilSeX.jpg",
		80,
	),
	wildwood: t(
		"wildwood",
		"movie",
		791523,
		"Wildwood",
		2026,
		"/snFM00mpNAfUzUtkdEW0uDEvXA0.jpg",
		89,
	),
	dune2: t(
		"dune2",
		"movie",
		693134,
		"Dune: Part Two",
		2024,
		"/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg",
		85,
	),
	hailMary: t(
		"hailMary",
		"movie",
		687163,
		"Project Hail Mary",
		2026,
		"/iOb2fjXLbpJgyQXe46n1WtGCnaa.jpg",
		85,
	),
	oppenheimer: t(
		"oppenheimer",
		"movie",
		872585,
		"Oppenheimer",
		2023,
		"/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
		87,
	),
	godzilla: t(
		"godzilla",
		"movie",
		1381071,
		"Godzilla Minus Zero",
		2026,
		"/hSmIJluOJmTWvJs4d7kHRxjc8s8.jpg",
		82,
	),
	spiderverse: t(
		"spiderverse",
		"movie",
		569094,
		"Spider-Man: Across the Spider-Verse",
		2023,
		"/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg",
		88,
	),
	zootopia: t(
		"zootopia",
		"movie",
		1084242,
		"Zootopia 2",
		2025,
		"/oJ7g2CifqpStmoYQyaLQgEU32qO.jpg",
		80,
	),
	toyStory: t(
		"toyStory",
		"movie",
		1084244,
		"Toy Story 5",
		2026,
		"/sfQtVlIHljToOwYjhe21KPGzZWK.jpg",
		80,
	),
	coyote: t(
		"coyote",
		"movie",
		1204680,
		"Coyote vs. Acme",
		2026,
		"/kYDCl2y0VPvhT5eYWbMRInPoB03.jpg",
		83,
	),
	insideOut: t(
		"insideOut",
		"movie",
		1022789,
		"Inside Out 2",
		2024,
		"/vpnVM9B6NMmQpWeZvzLvDESb2QY.jpg",
		79,
	),
	wildRobot: t(
		"wildRobot",
		"movie",
		1184918,
		"The Wild Robot",
		2024,
		"/wTnV3PCVW5O92JMrFvvrRcV39RU.jpg",
		88,
	),
	chainsaw: t(
		"chainsaw",
		"movie",
		1218925,
		"Chainsaw Man – The Movie: Reze Arc",
		2025,
		"/jRCu8F0nypHTj9O2ofVZ42FcPER.jpg",
		85,
	),
	demonSlayer: t(
		"demonSlayer",
		"movie",
		1311031,
		"Demon Slayer: Infinity Castle",
		2025,
		"/fWVSwgjpT2D78VUh6X8UBd2rorW.jpg",
		84,
	),
	hunger: t(
		"hunger",
		"movie",
		1300968,
		"The Hunger Games: Sunrise on the Reaping",
		2026,
		"/5ffVOGY3x3Sn3jovzvycJeizpks.jpg",
		69,
	),
	clayface: t(
		"clayface",
		"movie",
		1400940,
		"Clayface",
		2026,
		"/9l1NuFjel2j89hiuiJbsxfblqjy.jpg",
		72,
	),
	wicker: t("wicker", "movie", 1195803, "Wicker", 2026, "/6FcBZOKvyrLCKGCyBG0ySCR4okt.jpg", 78),
	slowHorses: t(
		"slowHorses",
		"show",
		95480,
		"Slow Horses",
		2022,
		"/AdYr4DjOgXvDUMwu6vEhZy1Rnxk.jpg",
		85,
	),
	stranger: t(
		"stranger",
		"show",
		66732,
		"Stranger Things",
		2016,
		"/uOOtwVbSr4QDjAGIifLDwpb2Pdl.jpg",
		82,
	),
	from: t("from", "show", 124364, "FROM", 2022, "/pRtJagIxpfODzzb0T0NAvZSzErC.jpg", 77),
	mobland: t("mobland", "show", 247718, "MobLand", 2025, "/5Xc7WpWsgflfgEMoBlf9TmWhfbH.jpg", 77),
	tulsa: t("tulsa", "show", 153312, "Tulsa King", 2022, "/y13WOeZ2rz2Ezpws0RJ0I8sQpG4.jpg", 76),
	conan: t("conan", "show", 30983, "Detective Conan", 1996, "/iHfA63x7rFaWbP2C832uCe2r0zy.jpg", 82),
	midsomer: t(
		"midsomer",
		"show",
		764,
		"Midsomer Murders",
		1997,
		"/pz7tsWxe0TTdfJnWPjZAEnrSl5M.jpg",
		81,
	),
	ringsOfPower: t(
		"ringsOfPower",
		"show",
		84773,
		"The Rings of Power",
		2022,
		"/bMXWXKM9ydUmMTNvDnYo9QtCBRt.jpg",
		66,
	),
} satisfies Record<string, Title>

export type TitleKey = keyof typeof TITLES
const T = TITLES

// ---------- Members ----------

export interface Hides {
	scores?: boolean
	seen?: boolean
	wishlist?: boolean
	activity?: boolean
}

export interface Member {
	handle: string
	avatar: ProfileShell["avatar"]
	/** Taste match with the viewer, 50-99. */
	match: number
	/** Scored titles shared with the viewer: below ~30 the match is shaky. */
	shared: number
	/** What this member keeps to themselves (Q9 opt-out). */
	hides: Hides
}

const COLORS: ProfileShell["avatar"]["color"][] = [
	"amber",
	"rose",
	"violet",
	"sky",
	"emerald",
	"slate",
]
const m = (
	handle: string,
	i: number,
	match: number,
	shared: number,
	hides: Hides = {},
): Member => ({
	handle,
	avatar: { color: COLORS[i % COLORS.length], url: null } as ProfileShell["avatar"],
	match,
	shared,
	hides,
})

// The first three carry the richest stories: with "1 person" or "3 people" picked, these are the ones involved.
export const MEMBERS: Member[] = [
	m("ana", 0, 91, 142),
	m("lou", 1, 78, 96),
	m("mika", 2, 64, 51),
	m("theo", 3, 83, 77),
	m("juno", 4, 72, 60),
	m("noor", 5, 88, 110, { scores: true }),
	m("ravi", 6, 69, 44),
	m("sam", 7, 57, 38),
	m("ines", 8, 81, 90),
	m("bo", 9, 74, 33),
	m("kit", 10, 66, 58, { wishlist: true }),
	m("yara", 11, 93, 61),
	m("felix", 12, 61, 47),
	m("oona", 13, 77, 82),
	m("dev", 14, 70, 35),
	m("lena", 15, 85, 120),
	m("marco", 16, 59, 41),
	m("pia", 17, 79, 66),
	m("tomas", 18, 68, 52),
	m("zoe", 19, 76, 74),
	m("hugo", 20, 63, 39),
	m("ida", 21, 87, 101),
	m("kai", 22, 71, 45),
	m("mara", 23, 65, 57),
	m("nils", 24, 80, 88),
	m("olu", 25, 73, 62),
	m("ren", 26, 82, 93, { activity: true }),
	m("sol", 27, 75, 70, { seen: true }),
	m("vic", 28, 62, 36),
	m("wren", 29, 90, 115),
]

export const memberByHandle = (handle: string) => MEMBERS.find((x) => x.handle === handle) as Member

/** The tier word the Compare tastes page uses, e.g. "Taste twins". */
export const tierOf = (member: Member) => matchTier(member.match)

// ---------- Events ----------

export type EventKind = "rated" | "finished" | "list" | "achievement" | "wishlist" | "episode"

export interface ActivityEvent {
	id: string
	who: string
	kind: EventKind
	/** Hours before now. */
	ago: number
	title?: Title
	score?: number
	/** The optional text on a rating (user_score.review): a review. */
	review?: string
	list?: { id: string; title: string; design: string; theme: ThemeKey; items: Title[] }
	achievement?: { name: string; line: string }
	episode?: { season: number; number: number; name: string }
}

let seq = 0
const ev = (
	who: string,
	kind: EventKind,
	ago: number,
	rest: Partial<ActivityEvent> = {},
): ActivityEvent => ({
	id: `e${++seq}`,
	who,
	kind,
	ago,
	...rest,
})
const rate = (who: string, ago: number, title: Title, score: number, review?: string) =>
	ev(who, "rated", ago, { title, score, review })

// Hand-written stories for the first members; generated quieter activity for everyone else.
const STORIES: ActivityEvent[] = [
	// ana: a burst of six ratings last night, one review, a share list, a milestone.
	rate(
		"ana",
		2,
		T.odyssey,
		9,
		"Nolan finally made the long voyage feel long in the best way. The sea storm alone is worth a big screen.",
	),
	rate("ana", 2.2, T.dune2, 9),
	rate("ana", 2.4, T.oppenheimer, 8),
	rate("ana", 2.5, T.hailMary, 10),
	rate("ana", 2.7, T.wildRobot, 8),
	rate("ana", 2.9, T.godzilla, 7),
	ev("ana", "achievement", 3, { achievement: { name: "100 ratings", line: "Rated 100 titles" } }),
	ev("ana", "list", 26, {
		list: {
			id: "proto-ana-1",
			title: "Big screen this year",
			design: "podium",
			theme: "ember",
			items: [T.odyssey, T.hailMary, T.dune2, T.godzilla, T.spidey],
		},
	}),
	ev("ana", "wishlist", 30, { title: T.wildwood }),
	ev("ana", "episode", 31, {
		title: T.slowHorses,
		episode: { season: 5, number: 3, name: "Hello Goodbye" },
	}),
	// lou: finished a show, reviewed it, added to Wishlist.
	ev("lou", "finished", 5, { title: T.slowHorses, score: 9 }),
	rate(
		"lou",
		5.1,
		T.slowHorses,
		9,
		"Five seasons and Lamb still gets the best lines. Season four is the one to beat.",
	),
	rate("lou", 20, T.coyote, 8),
	ev("lou", "wishlist", 21, { title: T.odyssey }),
	rate("lou", 52, T.wicker, 6),
	ev("lou", "achievement", 54, {
		achievement: { name: "Off the usual path", line: "Rated 5 titles outside their usual taste" },
	}),
	// mika: anime week.
	rate("mika", 8, T.chainsaw, 9),
	rate("mika", 8.3, T.demonSlayer, 8),
	rate("mika", 8.5, T.conan, 7),
	ev("mika", "finished", 30, { title: T.from, score: 8 }),
	ev("mika", "list", 60, {
		list: {
			id: "proto-mika-1",
			title: "Anime for people who think they don't like anime",
			design: "tickets",
			theme: "neon",
			items: [T.chainsaw, T.demonSlayer, T.spiderverse, T.conan],
		},
	}),
	ev("mika", "episode", 9, {
		title: T.from,
		episode: { season: 3, number: 10, name: "Thresholds" },
	}),
	// noor hides scores: her ratings never show; her share list does.
	rate("noor", 4, T.odyssey, 10, "Hidden from everyone: Noor keeps scores private."),
	ev("noor", "list", 12, {
		list: {
			id: "proto-noor-1",
			title: "Comfort rewatches",
			design: "filmstrip",
			theme: "rose",
			items: [T.insideOut, T.zootopia, T.toyStory, T.wildRobot],
		},
	}),
	// ren hides activity: nothing of ren's shows anywhere.
	rate("ren", 1, T.spidey, 8),
	// sol hides seen titles: no finished shows from sol.
	ev("sol", "finished", 6, { title: T.stranger, score: 8 }),
	rate("sol", 6.2, T.mobland, 7),
]

// Quieter generated activity so 30 members feel like a real week, not a firehose.
const POOL: Title[] = [
	T.odyssey,
	T.slowHorses,
	T.hailMary,
	T.spidey,
	T.wildwood,
	T.odyssey,
	T.zootopia,
	T.toyStory,
	T.slowHorses,
	T.coyote,
	T.mobland,
	T.tulsa,
	T.hunger,
	T.clayface,
	T.odyssey,
	T.hailMary,
	T.midsomer,
	T.stranger,
	T.ringsOfPower,
	T.insideOut,
]
const GENERATED: ActivityEvent[] = MEMBERS.slice(3).flatMap((member, i) => {
	if (["noor", "ren", "sol"].includes(member.handle)) return []
	const a = POOL[(i * 3) % POOL.length]
	const b = POOL[(i * 7 + 2) % POOL.length]
	const base = 10 + ((i * 13) % 140)
	const out: ActivityEvent[] = [rate(member.handle, base, a, 6 + ((i * 5) % 5))]
	if (b !== a) out.push(rate(member.handle, base + 0.4, b, 7 + ((i * 3) % 4)))
	if (i % 4 === 1)
		out.push(ev(member.handle, "finished", base + 30, { title: T.slowHorses, score: 8 + (i % 3) }))
	if (i === 5)
		out.push(
			ev(member.handle, "list", base + 4, {
				list: {
					id: "proto-ines-1",
					title: "Best of 2026 so far",
					design: "marquee",
					theme: "ice",
					items: [T.hailMary, T.wildwood, T.odyssey, T.coyote, T.godzilla],
				},
			}),
		)
	if (i === 8)
		out.push(
			ev(member.handle, "achievement", base + 2, {
				achievement: { name: "10 shows finished", line: "Finished 10 shows" },
			}),
		)
	if (i === 2)
		out[0] = { ...out[0], review: "Slower than the trailer suggests, and better for it." }
	return out
})

export const ALL_EVENTS: ActivityEvent[] = [...STORIES, ...GENERATED].sort((a, b) => a.ago - b.ago)

/** People-count choices in the switcher. */
export const PEOPLE = [0, 1, 3, 30] as const
export type People = (typeof PEOPLE)[number]
export const peopleLabel = (n: People) =>
	n === 0 ? "Nobody" : n === 1 ? "1 person" : `${n} people`

/** The members involved at this size, in story order. */
export const involved = (n: People) => MEMBERS.slice(0, n)

/** Kinds shown by default in a feed (Wishlist adds and single episodes are off). */
export const DEFAULT_KINDS: EventKind[] = ["rated", "finished", "list", "achievement"]

/**
 * The Q9 rule: a member who hides scores, seen titles or Wishlist simply doesn't appear in those events, and a member
 * who hides activity appears in none. A finished show keeps its event without the score when only scores are hidden.
 */
export function visibleEvent(e: ActivityEvent): ActivityEvent | null {
	const hides = memberByHandle(e.who).hides
	if (hides.activity) return null
	if (e.kind === "rated" && hides.scores) return null
	if (e.kind === "finished" && hides.seen) return null
	if (e.kind === "finished" && hides.scores) return { ...e, score: undefined }
	if (e.kind === "episode" && hides.seen) return null
	if (e.kind === "wishlist" && hides.wishlist) return null
	return e
}

export function eventsFor(handles: string[], kinds: EventKind[] = DEFAULT_KINDS) {
	const set = new Set(handles)
	return ALL_EVENTS.filter((e) => set.has(e.who) && kinds.includes(e.kind))
		.map(visibleEvent)
		.filter((e): e is ActivityEvent => e !== null)
}

// ---------- Bursts ----------

export type FeedItem =
	| { type: "single"; event: ActivityEvent }
	| { type: "burst"; who: string; ago: number; events: ActivityEvent[] }

/**
 * Ratings by one member within six hours of each other become one "rated 6 titles" item. A rating with a review
 * stays its own item (the text is the point), and so does a rating that repeats a finished show just above it.
 */
export function combineBursts(events: ActivityEvent[]): FeedItem[] {
	const out: FeedItem[] = []
	// A finished show and its rating are one item: the review (if any) moves onto the finished event.
	const finished = new Set(
		events.filter((e) => e.kind === "finished").map((e) => `${e.who}:${e.title?.key}`),
	)
	const reviews = new Map(
		events
			.filter((e) => e.kind === "rated" && e.review)
			.map((e) => [`${e.who}:${e.title?.key}`, e.review]),
	)
	for (const raw of events) {
		const key = `${raw.who}:${raw.title?.key}`
		if (raw.kind === "rated" && finished.has(key)) continue
		const e =
			raw.kind === "finished" && reviews.has(key) ? { ...raw, review: reviews.get(key) } : raw
		const last = out[out.length - 1]
		const burstable = e.kind === "rated" && !e.review
		if (burstable && last) {
			if (
				last.type === "burst" &&
				last.who === e.who &&
				e.ago - last.events[last.events.length - 1].ago < 6
			) {
				last.events.push(e)
				continue
			}
			if (
				last.type === "single" &&
				last.event.kind === "rated" &&
				!last.event.review &&
				last.event.who === e.who &&
				e.ago - last.event.ago < 6
			) {
				out[out.length - 1] = {
					type: "burst",
					who: e.who,
					ago: last.event.ago,
					events: [last.event, e],
				}
				continue
			}
		}
		out.push({ type: "single", event: e })
	}
	return out
}

/** The newest item of each person, for calm summaries that shouldn't be one busy member's evening. */
export function onePerPerson(items: FeedItem[], max: number) {
	const seen = new Set<string>()
	const out: FeedItem[] = []
	for (const item of items) {
		const who = item.type === "burst" ? item.who : item.event.who
		if (seen.has(who)) continue
		seen.add(who)
		out.push(item)
		if (out.length === max) break
	}
	return out
}

export function dayOf(ago: number) {
	if (ago < 12) return "Today"
	if (ago < 36) return "Yesterday"
	return "Earlier this week"
}

export function whenOf(ago: number) {
	if (ago < 1) return "just now"
	if (ago < 24) return `${Math.round(ago)} h ago`
	const days = Math.round(ago / 24)
	return days === 1 ? "yesterday" : `${days} days ago`
}

// ---------- Aggregates (the /stats minimum group sizes) ----------

/** A title stat needs 10 members; an average needs 25. */
export const K_TITLE = 10
export const K_AVERAGE = 25

/**
 * Weekly member stats at each size. Counts are invented for the prototype; the rule is real: a title only appears
 * when at least 10 members are behind it, and an average only with 25.
 */
export function weekStats(n: People) {
	const members = n
	const ratings = { 0: 0, 1: 7, 3: 19, 30: 286 }[n]
	const finished = { 0: 0, 1: 1, 3: 3, 30: 21 }[n]
	const watching: { title: Title; members: number }[] =
		n === 30
			? [
					{ title: T.odyssey, members: 14 },
					{ title: T.slowHorses, members: 11 },
					{ title: T.hailMary, members: 10 },
				]
			: []
	const loved: { title: Title; members: number; average: number | null }[] =
		n === 30 ? [{ title: T.wildwood, members: 12, average: null }] : []
	return {
		members,
		ratings,
		finished,
		watching: watching.filter((w) => w.members >= K_TITLE),
		loved,
	}
}

// ---------- Title page ----------

export const TITLE_PAGE = T.odyssey

/** How many of the viewer's taste neighbors scored the title page's title, per size. */
export const neighborsFor = (n: People) => ({ 0: 0, 1: 4, 3: 12, 30: 46 })[n]

/** A histogram of neighbor scores 1-10 for a given count, shaped like a real loved-it title. */
export function neighborHistogram(count: number): number[] {
	const shape = [0, 0, 0.01, 0.02, 0.04, 0.07, 0.14, 0.27, 0.3, 0.15]
	const raw = shape.map((s) => Math.round(s * count))
	const diff = count - raw.reduce((a, b) => a + b, 0)
	raw[8] += diff
	return raw
}

/** What the people you follow said about the title page's title. */
export interface FollowOpinion {
	who: string
	score: number
	review?: string
	ago: number
}

const OPINIONS: FollowOpinion[] = [
	{
		who: "ana",
		score: 9,
		ago: 2,
		review:
			"Nolan finally made the long voyage feel long in the best way. The sea storm alone is worth a big screen.",
	},
	{
		who: "lou",
		score: 7,
		ago: 50,
		review: "Gorgeous and loud. I missed the stranger, quieter parts of the poem.",
	},
	{ who: "mika", score: 8, ago: 120 },
	{ who: "theo", score: 9, ago: 8 },
	{
		who: "juno",
		score: 8,
		ago: 30,
		review: "Saw it on the biggest screen I could find. No regrets.",
	},
	{ who: "ravi", score: 10, ago: 70 },
	{ who: "sam", score: 6, ago: 90 },
	{ who: "ines", score: 9, ago: 14 },
	{ who: "bo", score: 8, ago: 40 },
	{ who: "yara", score: 9, ago: 22 },
	{ who: "felix", score: 7, ago: 140 },
	{ who: "oona", score: 8, ago: 60 },
]

export function followOpinions(n: People): FollowOpinion[] {
	if (n === 0) return []
	if (n === 30) return OPINIONS
	return OPINIONS.slice(0, n)
}

/** A share list for the real tile. */
export function shareListOf(e: ActivityEvent) {
	const list = e.list
	if (!list) return null
	return {
		id: list.id,
		title: list.title,
		design: list.design,
		theme: list.theme,
		date: "Dec 2026",
		items: list.items.map((x): CardTitle => ({
			key: `${x.mediaType}:${x.tmdbId}`,
			type: x.mediaType,
			title: x.title,
			year: x.year,
			poster: `https://image.tmdb.org/t/p/w342${x.poster}`,
			backdrop: null,
			genre: null,
			score: null,
		})),
	}
}
