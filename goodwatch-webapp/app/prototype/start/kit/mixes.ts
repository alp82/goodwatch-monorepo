// PROTOTYPE (start page, round 1) - throwaway, never merge.
// Hand-written mixes on top of Browse's own curated blends (domain/browse/curated.ts): mostly a trope with a mood, a
// genre or a decade, named and pitched the way a film lover would say it to a friend. Each is a real Browse blend, so
// it has a page. One that comes out thin (under MIN_TITLES well-known titles) is dropped when the pool is built, so a
// wrong guess here costs nothing.
import { type Ingredient, type Kind, ing } from "~/domain/browse/address"

export interface HandMix {
	media: Kind
	parts: Ingredient[]
	label: string
	line: string
}

const m = (slug: string) => ing("mood", slug)
const g = (slug: string) => ing("genre", slug)
const th = (slug: string) => ing("theme", slug)
const st = (slug: string) => ing("style", slug)
const d = (slug: string) => ing("decade", slug)
const c = (slug: string) => ing("country", slug)
const t = (slug: string) => ing("trope", slug)

const mix = (media: Kind, parts: Ingredient[], label: string, line: string): HandMix => ({
	media,
	parts,
	label,
	line,
})

export const HAND_MIXES: readonly HandMix[] = [
	// Tropes with a twist
	mix(
		"movie",
		[t("belligerent-sexual-tension"), m("funny")],
		"Enemies to lovers, but funny",
		"They can't stand each other. Give it ninety minutes.",
	),
	mix(
		"movie",
		[t("unreliable-narrator"), m("trippy")],
		"Don't trust the narrator",
		"Someone is telling you this story, and they're leaving things out.",
	),
	mix(
		"movie",
		[t("final-girl"), d("1980s")],
		"80s final girls",
		"Summer camps, masked killers, and the one who makes it to morning.",
	),
	mix(
		"movie",
		[t("time-travel"), m("funny")],
		"Time travel, played for laughs",
		"Meddling with the past, mostly by accident.",
	),
	mix(
		"movie",
		[t("time-travel"), m("romantic")],
		"Love across time",
		"Right person, wrong decade.",
	),
	mix(
		"movie",
		[t("after-the-end"), m("adventurous")],
		"Road trips after the end of the world",
		"Everything is gone except the road and whoever is left on it.",
	),
	mix(
		"movie",
		[t("zombie-apocalypse"), m("funny")],
		"Zombies, but funny",
		"The dead are walking and somebody still has a joke ready.",
	),
	mix(
		"movie",
		[t("haunted-house"), m("mysterious")],
		"Haunted houses with a secret",
		"Something is wrong with this house, and it isn't only the ghosts.",
	),
	mix(
		"movie",
		[t("fish-out-of-water"), m("cozy")],
		"Lovable fish out of water",
		"Dropped somewhere new, and slowly winning everyone over.",
	),
	mix(
		"movie",
		[t("one-man-army"), d("1980s")],
		"One-man armies of the 80s",
		"One guy, no backup, an unreasonable amount of ammunition.",
	),
	mix(
		"movie",
		[t("cool-car"), m("thrilling")],
		"Fast cars, big chases",
		"The car is the star and the brakes are optional.",
	),
	mix(
		"movie",
		[t("anti-hero"), g("crime")],
		"Anti-heroes on the wrong side of the law",
		"You know they're trouble. You root for them anyway.",
	),
	mix(
		"movie",
		[t("affably-evil"), g("thriller")],
		"Thrillers with a charming villain",
		"Polite, well dressed, and by far the most dangerous person in the room.",
	),
	mix(
		"movie",
		[t("mac-guffin"), m("adventurous")],
		"Everyone is chasing the same thing",
		"A briefcase, a map, a statue. What matters is the chase.",
	),
	mix(
		"movie",
		[t("red-herring"), g("mystery")],
		"Whodunits full of false leads",
		"You will suspect the wrong person. That's the fun.",
	),
	mix(
		"movie",
		[t("true-companions"), st("animated")],
		"Animated found families",
		"A crew of misfits who end up being each other's home.",
	),
	mix(
		"movie",
		[t("true-companions"), g("science-fiction")],
		"Found family in space",
		"Strangers on a ship who would now die for each other.",
	),
	mix(
		"movie",
		[t("body-horror"), d("1980s")],
		"80s body horror",
		"Practical effects, melting faces, and nothing you can unsee.",
	),
	mix(
		"movie",
		[t("nothing-is-scarier"), st("slow-burn")],
		"Slow horror that shows you nothing",
		"The door stays closed, and that's what gets you.",
	),
	mix(
		"movie",
		[t("breaking-the-fourth-wall"), m("funny")],
		"Comedies that talk to you",
		"They know you're watching, and they have notes.",
	),
	mix(
		"movie",
		[t("meet-cute"), d("1990s")],
		"90s meet-cutes",
		"Bookshops, spilled coffee, and a look held one second too long.",
	),
	mix(
		"movie",
		[t("love-triangle"), m("growing-up")],
		"First loves and love triangles",
		"Being seventeen is hard enough without having to choose.",
	),
	mix(
		"movie",
		[t("alien-invasion"), m("funny")],
		"Aliens land, chaos follows",
		"They came from the sky. Nobody down here was ready.",
	),
	mix(
		"movie",
		[t("our-vampires-are-different"), m("romantic")],
		"Vampires in love",
		"Eternal life, complicated relationships.",
	),
	mix(
		"movie",
		[t("deadpan-snarker"), g("action")],
		"Action heroes with a dry one-liner",
		"Explosions behind them, a remark at the ready.",
	),
	mix(
		"movie",
		[t("mama-bear"), g("thriller")],
		"Don't touch her kid",
		"She was having a normal day until someone threatened her child.",
	),
	mix(
		"movie",
		[t("well-intentioned-extremist"), g("science-fiction")],
		"Sci-fi villains who have a point",
		"Right about the problem. Terrifying about the solution.",
	),
	mix(
		"movie",
		[t("chekhovs-gun"), g("comedy")],
		"Comedies where every setup pays off",
		"That odd detail in the first ten minutes? Remember it.",
	),
	mix(
		"movie",
		[t("improvised-weapon"), m("funny")],
		"Fights with whatever is lying around",
		"A ladder, a frying pan, a shopping cart. Anything works.",
	),
	mix(
		"movie",
		[t("large-ham"), g("fantasy")],
		"Fantasy with gloriously hammy villains",
		"Every line delivered to the back row, cape included.",
	),
	mix(
		"movie",
		[t("jerk-with-a-heart-of-gold"), m("cozy")],
		"Grumps with a heart of gold",
		"Rude for an hour, then they do the kindest thing in the film.",
	),
	mix(
		"movie",
		[t("big-damn-heroes"), m("otherworldly")],
		"The cavalry arrives, in another world",
		"All seems lost, a horn sounds, and you cheer every single time.",
	),
	mix(
		"movie",
		[t("papa-wolf"), g("action")],
		"Dads you should not have crossed",
		"He has a particular set of skills, and you took his kid.",
	),
	mix(
		"show",
		[t("true-companions"), g("comedy")],
		"Sitcoms about friends who are family",
		"You'd pull up a chair at their table in a heartbeat.",
	),
	mix(
		"show",
		[t("belligerent-sexual-tension"), g("comedy")],
		"Will-they-won't-they comedies",
		"They bicker for seasons. Everyone else already knows.",
	),
	mix(
		"show",
		[t("anti-hero"), g("crime")],
		"TV's great anti-heroes",
		"Terrible people you can't stop watching.",
	),
	mix(
		"show",
		[t("time-travel"), g("sci-fi-fantasy")],
		"Time-travel shows",
		"Paradoxes, loops, and whiteboards full of timelines.",
	),
	mix(
		"show",
		[t("deadpan-snarker"), g("comedy")],
		"Comedies with a very dry wit",
		"Every crisis met with a raised eyebrow.",
	),

	// Moods, styles and eras that belong together
	mix(
		"movie",
		[m("tense"), st("slow-burn"), d("1970s")],
		"Slow, eerie 70s paranoia",
		"Long silences, a tape recorder, and the feeling you're being followed.",
	),
	mix(
		"movie",
		[m("cozy"), g("crime")],
		"Cozy crime capers",
		"Charming crooks, clever plans, and nobody really gets hurt.",
	),
	mix(
		"movie",
		[m("trippy"), g("science-fiction")],
		"Sci-fi that bends your brain",
		"You'll want to talk about it for an hour afterwards.",
	),
	mix(
		"movie",
		[m("quirky"), m("romantic")],
		"Odd little love stories",
		"Two strange people find each other. It shouldn't work. It does.",
	),
	mix(
		"movie",
		[m("magical"), d("1980s")],
		"80s movie magic",
		"Bikes in the night sky, puppets, and a synth score to match.",
	),
	mix(
		"movie",
		[m("dark"), g("comedy")],
		"Pitch-black comedies",
		"You'll laugh, and then wonder if you should have.",
	),
	mix(
		"movie",
		[m("sad"), st("animated")],
		"Animated movies that will make you cry",
		"Drawn by hand, aimed straight at the heart.",
	),
	mix(
		"movie",
		[m("thrilling"), th("money")],
		"Heists and big scores",
		"A crew, a plan, and the one thing nobody planned for.",
	),
	mix(
		"movie",
		[m("scary"), c("japan")],
		"Japanese horror",
		"Long black hair, a ringing phone, and dread that follows you home.",
	),
	mix(
		"movie",
		[m("deep"), g("science-fiction"), st("slow-burn")],
		"Quiet, thoughtful sci-fi",
		"Fewer lasers, bigger questions.",
	),
	mix(
		"movie",
		[m("funny"), th("sports")],
		"Underdog sports comedies",
		"The worst team in the league and a coach with nothing to lose.",
	),
	mix(
		"movie",
		[m("mysterious"), st("stylized"), g("crime")],
		"Stylish neo-noir",
		"Neon, rain, and a detective who should have gone home.",
	),
	mix(
		"show",
		[m("mysterious"), th("the-mind")],
		"Puzzle-box shows",
		"Every answer opens two more questions. Bring a notebook.",
	),
	mix(
		"show",
		[m("cozy"), st("animated")],
		"Gentle animated shows",
		"Soft colors, kind people, and episodes that feel like a nap in the sun.",
	),
	mix(
		"show",
		[m("dark"), c("united-kingdom"), g("crime")],
		"Bleak British crime",
		"Grey skies, a small town, and a detective with problems of their own.",
	),
]

/**
 * Tropes left out of the single-trope sparks: names that mean little to a newcomer, that read crude, or whose titles
 * are too scattered to make a shelf. (Ending and death tropes are left out by the catalog's own `spoilersOff`.)
 */
export const DULL_TROPES: ReadonlySet<string> = new Set([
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
