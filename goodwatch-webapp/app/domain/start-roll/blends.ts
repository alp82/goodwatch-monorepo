// The blends the start page's roll pool is made of (server/start-page/roll-pool.server.ts), and the rules for the ones
// nobody wrote. Pure data and small pure rules.
//
// - WRITTEN_BLENDS: blends named by hand, on top of Browse's own curated ones (domain/browse/curated.ts): mostly a
//   trope with a mood, a genre or a decade, named the way a film lover would say it to a friend. Each is a real Browse
//   blend, so it has a page. One that comes out thin is dropped when the pool is built, so a wrong guess costs nothing.
// - FREE_PATTERNS: the pairs and triples of tag families the pool tries every combination of; a combination joins the
//   pool when its Browse page has enough well-known titles (the floors below), and no word takes a pattern over.
import { type Ingredient, type Kind, ing } from "~/domain/browse/address"

export interface WrittenBlend {
	media: Kind
	parts: Ingredient[]
	label: string
}

const m = (slug: string) => ing("mood", slug)
const g = (slug: string) => ing("genre", slug)
const th = (slug: string) => ing("theme", slug)
const st = (slug: string) => ing("style", slug)
const d = (slug: string) => ing("decade", slug)
const c = (slug: string) => ing("country", slug)
const t = (slug: string) => ing("trope", slug)

const blend = (media: Kind, parts: Ingredient[], label: string): WrittenBlend => ({
	media,
	parts,
	label,
})

export const WRITTEN_BLENDS: readonly WrittenBlend[] = [
	blend("movie", [t("belligerent-sexual-tension"), m("funny")], "Enemies to lovers, but funny"),
	blend("movie", [t("unreliable-narrator"), m("trippy")], "Don't trust the narrator"),
	blend("movie", [t("final-girl"), d("1980s")], "80s final girls"),
	blend("movie", [t("time-travel"), m("funny")], "Time travel, played for laughs"),
	blend("movie", [t("time-travel"), m("romantic")], "Love across time"),
	blend("movie", [t("after-the-end"), m("adventurous")], "Road trips after the end of the world"),
	blend("movie", [t("zombie-apocalypse"), m("funny")], "Zombies, but funny"),
	blend("movie", [t("haunted-house"), m("mysterious")], "Haunted houses with a secret"),
	blend("movie", [t("fish-out-of-water"), m("cozy")], "Lovable fish out of water"),
	blend("movie", [t("one-man-army"), d("1980s")], "One-man armies of the 80s"),
	blend("movie", [t("cool-car"), m("thrilling")], "Fast cars, big chases"),
	blend("movie", [t("anti-hero"), g("crime")], "Anti-heroes on the wrong side of the law"),
	blend("movie", [t("affably-evil"), g("thriller")], "Thrillers with a charming villain"),
	blend("movie", [t("mac-guffin"), m("adventurous")], "Everyone is chasing the same thing"),
	blend("movie", [t("red-herring"), g("mystery")], "Whodunits full of false leads"),
	blend("movie", [t("true-companions"), st("animated")], "Animated found families"),
	blend("movie", [t("true-companions"), g("science-fiction")], "Found family in space"),
	blend("movie", [t("body-horror"), d("1980s")], "80s body horror"),
	blend("movie", [t("nothing-is-scarier"), st("slow-burn")], "Slow horror that shows you nothing"),
	blend("movie", [t("breaking-the-fourth-wall"), m("funny")], "Comedies that talk to you"),
	blend("movie", [t("meet-cute"), d("1990s")], "90s meet-cutes"),
	blend("movie", [t("love-triangle"), m("growing-up")], "First loves and love triangles"),
	blend("movie", [t("alien-invasion"), m("funny")], "Aliens land, chaos follows"),
	blend("movie", [t("our-vampires-are-different"), m("romantic")], "Vampires in love"),
	blend("movie", [t("deadpan-snarker"), g("action")], "Action heroes with a dry one-liner"),
	blend("movie", [t("mama-bear"), g("thriller")], "Don't touch her kid"),
	blend(
		"movie",
		[t("well-intentioned-extremist"), g("science-fiction")],
		"Sci-fi villains who have a point",
	),
	blend("movie", [t("chekhovs-gun"), g("comedy")], "Comedies where every setup pays off"),
	blend("movie", [t("improvised-weapon"), m("funny")], "Fights with whatever is lying around"),
	blend("movie", [t("large-ham"), g("fantasy")], "Fantasy with gloriously hammy villains"),
	blend("movie", [t("jerk-with-a-heart-of-gold"), m("cozy")], "Grumps with a heart of gold"),
	blend(
		"movie",
		[t("big-damn-heroes"), m("otherworldly")],
		"The cavalry arrives, in another world",
	),
	blend("movie", [t("papa-wolf"), g("action")], "Dads you should not have crossed"),
	blend("show", [t("true-companions"), g("comedy")], "Sitcoms about friends who are family"),
	blend("show", [t("belligerent-sexual-tension"), g("comedy")], "Will-they-won't-they comedies"),
	blend("show", [t("anti-hero"), g("crime")], "TV's great anti-heroes"),
	blend("show", [t("time-travel"), g("sci-fi-fantasy")], "Time-travel shows"),
	blend("show", [t("deadpan-snarker"), g("comedy")], "Comedies with a very dry wit"),
	blend("movie", [m("tense"), st("slow-burn"), d("1970s")], "Slow, eerie 70s paranoia"),
	blend("movie", [m("cozy"), g("crime")], "Cozy crime capers"),
	blend("movie", [m("trippy"), g("science-fiction")], "Sci-fi that bends your brain"),
	blend("movie", [m("quirky"), m("romantic")], "Odd little love stories"),
	blend("movie", [m("magical"), d("1980s")], "80s movie magic"),
	blend("movie", [m("dark"), g("comedy")], "Pitch-black comedies"),
	blend("movie", [m("sad"), st("animated")], "Animated movies that will make you cry"),
	blend("movie", [m("thrilling"), th("money")], "Heists and big scores"),
	blend("movie", [m("scary"), c("japan")], "Japanese horror"),
	blend("movie", [m("deep"), g("science-fiction"), st("slow-burn")], "Quiet, thoughtful sci-fi"),
	blend("movie", [m("funny"), th("sports")], "Underdog sports comedies"),
	blend("movie", [m("mysterious"), st("stylized"), g("crime")], "Stylish neo-noir"),
	blend("show", [m("mysterious"), th("the-mind")], "Puzzle-box shows"),
	blend("show", [m("cozy"), st("animated")], "Gentle animated shows"),
	blend("show", [m("dark"), c("united-kingdom"), g("crime")], "Bleak British crime"),
]

/**
 * Catalog tropes whose names mean little to a newcomer, or whose titles are too scattered to make a shelf: never in
 * a dealt roll, and last in the tag menu's trope list. (Ending and death tropes are left out by the catalog's own
 * `spoilersOff`, crude names by domain/tropes/crude.ts.)
 */
export const OBSCURE_TROPES: ReadonlySet<string> = new Set([
	"ButtMonkey",
	"Jerkass",
	"ManipulativeBastard",
	"HeterosexualLifePartners",
	"PrecisionFStrike",
	"HeroicBSOD",
	"TheWorfEffect",
	"NoNameGiven",
	"ShoutOut",
	"TitleDrop",
	"MeaningfulName",
	"ActorAllusion",
	"CastingGag",
	"BilingualBonus",
	"LeaningOnTheFourthWall",
	"SequelHook",
	"Foreshadowing",
	"BigBad",
	"TheDragon",
	"KickTheDog",
	"PetTheDog",
	"AxCrazy",
	"TooDumbToLive",
	"OfficialCouple",
	"RelationshipUpgrade",
	"ShipTease",
	"TheCameo",
	"CreatorCameo",
	"InMediasRes",
	"DeusExMachina",
	"MyGodWhatHaveIDone",
	"TookALevelInBadass",
	"BadassBoast",
	"CurbStompBattle",
	"BaitAndSwitch",
	"HypocriticalHumor",
	"GilliganCut",
	"OverlyLongGag",
	"ParentalAbandonment",
	"SmugSnake",
	"FauxAffablyEvil",
	"TemptingFate",
	"HopeSpot",
	"NiceJobBreakingItHero",
	"DisproportionateRetribution",
	"BigBrotherInstinct",
	"TheStoic",
	"ActionGirl",
])

/**
 * The tropes a blend nobody named is dealt with: the ones whose name says itself in a sentence ("with a final girl",
 * "set in a haunted house"). The rest ("with a brick joke") read like a catalog without a written label; they stay in
 * the written blends and as tags a visitor can choose.
 */
export const SPOKEN_TROPES: ReadonlySet<string> = new Set([
	"after-the-end",
	"affably-evil",
	"alien-invasion",
	"anti-hero",
	"belligerent-sexual-tension",
	"big-damn-heroes",
	"body-horror",
	"cool-car",
	"final-girl",
	"fish-out-of-water",
	"haunted-house",
	"jump-scare",
	"love-at-first-sight",
	"love-triangle",
	"meet-cute",
	"one-man-army",
	"our-vampires-are-different",
	"red-herring",
	"the-one-that-got-away",
	"time-travel",
	"true-companions",
	"unreliable-narrator",
	"zombie-apocalypse",
])

/** Genres, styles and themes that make no shelf of their own, or that a genre already says ("Animated movies" twice). */
export const SKIPPED_GENRES: ReadonlySet<string> = new Set([
	"tv-movie",
	"news",
	"talk",
	"soap",
	"reality",
])
export const SKIPPED_STYLES: ReadonlySet<string> = new Set([
	"graphic",
	"talky",
	"music",
	"animated",
	"documentary",
	"fast-paced",
	"stylized",
])
export const SKIPPED_THEMES: ReadonlySet<string> = new Set([
	"crime",
	"mystery",
	"war",
	"history",
	"family",
	"fantasy",
	"growing-up",
])
/** The countries whose films travel: a place's shelf leads with titles a newcomer may know. */
export const TRAVELLED_COUNTRIES: ReadonlySet<string> = new Set([
	"GB",
	"FR",
	"JP",
	"KR",
	"IT",
	"DE",
	"ES",
	"IN",
	"HK",
	"MX",
	"SE",
	"DK",
	"AU",
	"CN",
])
/** The first decade a kind's rolls reach back to. */
export const FIRST_DECADE: Record<"movie" | "show", number> = {
	movie: 1940,
	show: 1960,
}

/** Pairs that say one thing twice ("Funny comedies", "Chekhov's Gun with a Chekhov's Gunman"). */
const SAME_THING = new Set(
	[
		"mood:funny+genre:comedy",
		"mood:scary+genre:horror",
		"mood:romantic+genre:romance",
		"mood:mysterious+genre:mystery",
		"mood:thrilling+genre:thriller",
		"mood:thrilling+genre:action",
		"mood:thrilling+genre:action-adventure",
		"mood:adventurous+genre:adventure",
		"mood:adventurous+genre:action-adventure",
		"mood:magical+genre:fantasy",
		"mood:otherworldly+genre:science-fiction",
		"mood:otherworldly+genre:sci-fi-fantasy",
		"mood:otherworldly+genre:fantasy",
		"mood:growing-up+genre:family",
		"mood:growing-up+genre:kids",
		"mood:tense+genre:thriller",
		"mood:dark+mood:sad",
		"mood:thrilling+mood:tense",
		"mood:magical+mood:otherworldly",
		"mood:mysterious+trope:red-herring",
		"mood:scary+trope:jump-scare",
		"mood:scary+trope:nothing-is-scarier",
		"mood:romantic+trope:love-at-first-sight",
		"mood:romantic+trope:meet-cute",
		"mood:funny+trope:running-gag",
		"mood:funny+trope:brick-joke",
		"genre:horror+trope:jump-scare",
		"genre:romance+trope:love-at-first-sight",
		"genre:comedy+trope:running-gag",
		"genre:science-fiction+theme:future",
		"genre:sci-fi-fantasy+theme:future",
		"genre:history+theme:true-stories",
		"genre:documentary+theme:true-stories",
		"genre:music+theme:showbiz",
		"genre:war-politics+theme:politics",
		"trope:chekhovs-gun+trope:chekhovs-gunman",
		"trope:chekhovs-gun+trope:chekhovs-skill",
		"trope:chekhovs-gunman+trope:chekhovs-skill",
		"trope:mama-bear+trope:papa-wolf",
	].flatMap((pair) => {
		const [a, b] = pair.split("+")
		return [`${a}+${b}`, `${b}+${a}`]
	}),
)

/** A part as the rules name it: "mood:cozy". */
export const wordOf = (part: Ingredient) => `${part.family}:${part.slug}`

/** Whether a blend says one thing twice, or reads wrong as Browse names it. */
export function saysTwice(parts: readonly Ingredient[]): boolean {
	return (
		parts.some((a, i) =>
			parts.some((b, j) => i < j && SAME_THING.has(`${wordOf(a)}+${wordOf(b)}`)),
		) ||
		// Browse says both after the noun: "Shows about growing up about the mind".
		(parts.some((part) => part.family === "mood" && part.slug === "growing-up") &&
			parts.some((part) => part.family === "theme"))
	)
}

/**
 * Whether a tag of this family may join the tags that stay. Two moods blend ("Cozy and romantic movies") and two
 * tropes are said as one phrase; two genres, decades, countries, themes or styles only make a clumsy name.
 */
export function mayJoin(keep: readonly Ingredient[], word: Ingredient): boolean {
	if (keep.some((part) => part.family === word.family && part.slug === word.slug)) return false
	if (
		word.family !== "mood" &&
		word.family !== "trope" &&
		keep.some((part) => part.family === word.family)
	)
		return false
	return !saysTwice([...keep, word])
}

/** How many well-known titles a blend needs (`titles`), and how many of them most people have heard of (`known`). */
export type Floor = { titles: number; known: number }
/** A blend somebody named. */
export const WRITTEN_FLOOR: Floor = { titles: 12, known: 6 }
/** A dealt blend of two tags that nobody named, and one of three. */
export const PAIR_FLOOR: Floor = { titles: 24, known: 10 }
export const TRIPLE_FLOOR: Floor = { titles: 20, known: 8 }
/**
 * A full roll: it fills the page. What the dice deals (step-deal.ts) and what the tag menu offers, measured the same
 * way (roll-blends.server.ts `fullBlend`).
 */
export const CHOICE_FLOOR: Floor = { titles: 20, known: 6 }
/** A word the dice may start a roll on has this much alone (and many full partners, step-deal.ts MIN_PARTNERS). */
export const FIRST_WORD_FLOOR: Floor = { titles: 100, known: 20 }
/** A blend with a trope a visitor searched for: what a roll needs to answer at all. */
export const SEARCH_FLOOR: Floor = WRITTEN_FLOOR
/** A roll of the pool shows at least this many titles once its cards are read; a blend somebody named may be a little shorter. */
export const MIN_SHOWN = 12
export const WRITTEN_MIN_SHOWN = 10

/**
 * "Heard of", then "has an audience": rating counts (all sources together, so a hit has millions) on the movie scale;
 * movies and shows together put a show's count on it (server/browse/rows.server.ts `votesOf`).
 */
export const AUDIENCE: Record<Kind, { heard: number; some: number }> = {
	movie: { heard: 200_000, some: 20_000 },
	show: { heard: 40_000, some: 4_000 },
	all: { heard: 200_000, some: 20_000 },
}

/** The free pairs and triples tried, with how many of each a kind's pool takes at most. */
export const FREE_PATTERNS: readonly {
	families: Ingredient["family"][]
	movie: number
	show: number
}[] = [
	{ families: ["mood", "genre"], movie: 60, show: 34 },
	{ families: ["mood", "trope"], movie: 44, show: 18 },
	{ families: ["genre", "trope"], movie: 50, show: 22 },
	{ families: ["trope", "decade"], movie: 28, show: 6 },
	{ families: ["trope", "country"], movie: 12, show: 4 },
	{ families: ["trope", "theme"], movie: 8, show: 3 },
	{ families: ["mood", "decade"], movie: 30, show: 8 },
	{ families: ["mood", "country"], movie: 32, show: 12 },
	{ families: ["mood", "theme"], movie: 26, show: 12 },
	{ families: ["mood", "style"], movie: 14, show: 6 },
	{ families: ["mood", "mood"], movie: 16, show: 8 },
	{ families: ["theme", "genre"], movie: 16, show: 6 },
	{ families: ["theme", "decade"], movie: 12, show: 0 },
	{ families: ["theme", "country"], movie: 14, show: 4 },
	{ families: ["style", "genre"], movie: 10, show: 4 },
	{ families: ["style", "country"], movie: 8, show: 0 },
	{ families: ["mood", "genre", "decade"], movie: 30, show: 6 },
	{ families: ["mood", "genre", "country"], movie: 24, show: 8 },
	{ families: ["mood", "genre", "trope"], movie: 26, show: 10 },
	{ families: ["mood", "theme", "genre"], movie: 12, show: 4 },
	{ families: ["mood", "genre", "style"], movie: 8, show: 2 },
]

/** Every combination of one word per family (the same family twice: two different words, once). */
export function* combinationsOf(
	vocabulary: Partial<Record<Ingredient["family"], readonly string[]>>,
	families: readonly Ingredient["family"][],
): Generator<Ingredient[]> {
	const lists = families.map((family) =>
		(vocabulary[family] ?? []).map((slug) => ({ family, slug })),
	)
	const walk = function* (at: number, picked: Ingredient[]): Generator<Ingredient[]> {
		if (at === lists.length) {
			yield picked
			return
		}
		for (const next of lists[at]) {
			const twin = picked.find((part) => part.family === next.family)
			if (twin && twin.slug >= next.slug) continue
			yield* walk(at + 1, [...picked, next])
		}
	}
	yield* walk(0, [])
}

/**
 * From the valid combinations of one pattern (already in a seeded order), at most `quota`, with each word holding at
 * most its share of the places, so sixteen moods all show up instead of the biggest three.
 */
export function fairSample<T extends { parts: readonly Ingredient[] }>(
	valid: readonly T[],
	quota: number,
): T[] {
	const used = new Map<string, number>()
	for (const candidate of valid) for (const part of candidate.parts) used.set(wordOf(part), 0)
	const perFamily = new Map<string, number>()
	for (const word of used.keys()) {
		const family = word.slice(0, word.indexOf(":"))
		perFamily.set(family, (perFamily.get(family) ?? 0) + 1)
	}
	const share = (part: Ingredient) =>
		Math.ceil(quota / Math.max(1, perFamily.get(part.family) ?? 1)) + 1
	const out: T[] = []
	for (const candidate of valid) {
		if (out.length >= quota) break
		if (candidate.parts.some((part) => (used.get(wordOf(part)) ?? 0) >= share(part))) continue
		for (const part of candidate.parts) used.set(wordOf(part), (used.get(wordOf(part)) ?? 0) + 1)
		out.push(candidate)
	}
	return out
}
