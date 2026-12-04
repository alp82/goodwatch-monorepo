// The taste read of the start page (docs/implementation/start-page-redesign.md): what a guest's loved titles are
// like, as two or three diverse traits and one sentence ("You go for witty stories about politics."). Pure: no React,
// no reads, no imports, so the rules run on their own (taste-read.test.ts runs them on real titles' facts).
//
// The facts come from the title snapshot (server/start-page/taste-facts.server.ts): a title's fingerprint scores,
// how far each stands from the average well-known title, and the moods, themes, styles, genres and country the
// title belongs to. The rules:
//
// 1. A title HAS a trait when its own score is 7 of 10 or more, 8 or 9 where most well-known titles score high
//    anyway (so "tense" is only said of titles that stand out for it), or when it belongs to the site's own mood,
//    style or country. Nothing is ever said that no loved title has at that bar.
// 2. The read is a COVER of the loved titles, not what all of them share (a read of what all share shrinks with every
//    loved title). Every trait is scored by how many loved titles have it (strongly), by how far those stand above
//    the average well-known title on it, and by whether the loved titles have it more often than well-known titles do
//    at all.
// 3. Two or three are picked greedily for diversity: one per family (humour, tone, pace, subject, world ...), never
//    two near-synonyms, with a bonus for touching a loved title no picked trait touches yet (two or three loved
//    titles are each touched where they can be), and, from four loved titles on, hardly ever a trait only one of
//    them has. Where a title's scores leave fewer than two things to say, its genre is said as the site files it.
// 4. A trait already in the previous read stays while it still qualifies and is within reach of the best candidate,
//    and a read never starts over: at least one trait of the read before stays (or gives way to one of its own
//    family), so the sentence grows with every loved title instead of reshuffling.
// 5. The sentence says each trait at its own reach: what all have leads ("You go for ..."), what most or half have
//    leads with "mostly" or "often", the rest follows with "mostly", "often", "just as often", "sometimes" or "one
//    of them". Loved titles with little in common still get two or three traits, each with its count ("A mix so
//    far: two dark, two about war, ..."; of two: "Two sides so far: a ... story and a ... story.").

export type TasteFact = { raw: number[]; z: number[]; tags: string[] }
/** As `/api/start/taste-facts` answers. `traits` names the fingerprint keys of every title's `raw` and `z`. */
export type TasteFacts = { traits: string[]; titles: Record<string, TasteFact> }

export type TasteTrait = {
	/** The fingerprint key ("wit_wordplay", "political"), or this table's own for a mood, style or country ("animated"). */
	key: string
	/** Phrase form for the sentence: "witty", "about politics", "with something to say about society". */
	word: string
	/** Short standalone form: "Witty", "Politics". */
	label: string
	/** The trait's color as ink on the dark panel. Never close to another trait's of the same read. */
	hue: string
	/** One trait per family in a read: "humour", "tone", "subject", "world" ... */
	family: string
	/** How many of the loved titles have it. */
	reach: number
	of: number
	/** Keys of the loved titles that have it. */
	titles: string[]
	/** As the sentence qualifies it: had by all, or said with "mostly", "often", "sometimes", "one of them". */
	said: "all" | "mostly" | "often" | "sometimes" | "one"
}

export type TastePart = { text: string; trait?: string }

export type TasteRead = {
	/** ALWAYS two or three once a title is loved and its facts are in. In the sentence's order. */
	traits: TasteTrait[]
	/** Ready to render: a part with `trait` is that trait's words (hue it), the rest is plain. */
	sentence: { text: string; parts: TastePart[] }
	state: "empty" | "loading" | "ready"
}

// ---------------------------------------------------------------------------------------------------------
// The traits, in a film lover's words

/** Where a trait stands in the sentence: before "stories", as the noun itself, or after it as "from", "set in", "about", "with". */
type Role = "adj" | "noun" | "from" | "set" | "about" | "with"

type Def = {
	role: Role
	/** As the sentence says it, without its preposition: "dark", (about) "money and class", (with) "big spectacle". */
	words: string
	/** A noun trait's singular ("comedy" for "comedies"). */
	one?: string
	label: string
	family: string
	/** Ink: hue, saturation, lightness. */
	ink: readonly [number, number, number]
	/** The score a title has it from, where 7 is what most well-known titles reach anyway. */
	from?: number
	/** Had by belonging to one of these (a mood, style, genre or country of the site's own rules), not by a score. */
	tags?: readonly string[]
	/** A tag trait's stand above the average title, on the scores' scale (from how few well-known titles have it). */
	tell?: number
	/** How many of 100 well-known titles of the roll pool have it at its bar (measured 2026-12-04 on 3,185 titles). */
	share: number
	/** Only said when the scores leave fewer than two traits to say. */
	last?: boolean
	/** Only said when this many loved titles have it (where one title's word for it is not to be trusted alone). */
	min?: number
}

/**
 * The phrase table (the fingerprint's labels as a film lover would say them), with a family for every trait, and
 * beside the scores: the moods Adventurous and Cozy, Animated, documentaries, where a title is
 * from, and a title's genre as the last resort. Left out on purpose: Pop Culture and Music Centrality (no
 * natural phrase that says what the score measures) and Nostalgia (the score says a title is fondly remembered,
 * which "nostalgic stories" would misreport). The order is the order adjectives are said in.
 */
const TRAITS: Record<string, Def> = {
	// tone: one of dark and warm
	bleakness: {
		role: "adj",
		words: "dark",
		label: "Dark",
		family: "tone",
		ink: [200, 40, 76],
		from: 8,
		share: 26,
	},
	wholesome: {
		role: "adj",
		words: "warm-hearted",
		label: "Warm-hearted",
		family: "tone",
		ink: [123, 40, 66],
		share: 25,
	},
	cozy: {
		role: "adj",
		words: "cozy",
		label: "Cozy",
		family: "tone",
		ink: [27, 96, 68],
		tags: ["mood-cozy"],
		tell: 1.7,
		share: 16,
	},
	hopefulness: {
		role: "adj",
		words: "hopeful",
		label: "Hopeful",
		family: "tone",
		ink: [123, 40, 66],
		from: 8,
		share: 26,
	},
	// fear
	scare: {
		role: "adj",
		words: "scary",
		label: "Scary",
		family: "fear",
		ink: [0, 73, 72],
		share: 14,
	},
	uncanny: {
		role: "adj",
		words: "eerie",
		label: "Eerie",
		family: "fear",
		ink: [231, 48, 76],
		share: 21,
	},
	// grit
	violence: {
		role: "adj",
		words: "violent",
		label: "Violent",
		family: "grit",
		ink: [1, 83, 72],
		from: 8,
		share: 18,
	},
	grotesque: {
		role: "adj",
		words: "macabre",
		label: "Macabre",
		family: "grit",
		ink: [16, 40, 72],
		share: 12,
	},
	// pace
	adrenaline: {
		role: "adj",
		words: "high-adrenaline",
		label: "High-adrenaline",
		family: "pace",
		ink: [9, 92, 72],
		from: 8,
		share: 20,
	},
	tension: {
		role: "adj",
		words: "tense",
		label: "Tense",
		family: "pace",
		ink: [14, 92, 72],
		from: 9,
		share: 21,
	},
	fast_pace: {
		role: "adj",
		words: "fast-moving",
		label: "Fast-moving",
		family: "pace",
		ink: [14, 92, 72],
		from: 8,
		share: 22,
	},
	slow_burn: {
		role: "adj",
		words: "slow-burning",
		label: "Slow-burning",
		family: "pace",
		ink: [200, 40, 76],
		from: 8,
		share: 19,
	},
	adventurous: {
		role: "adj",
		words: "adventurous",
		label: "Adventurous",
		family: "adventure",
		ink: [30, 53, 68],
		tags: ["mood-adventurous"],
		tell: 1.5,
		share: 19,
	},
	// feeling
	pathos: {
		role: "adj",
		words: "moving",
		label: "Moving",
		family: "feeling",
		ink: [291, 64, 76],
		from: 8,
		share: 26,
	},
	melancholy: {
		role: "adj",
		words: "bittersweet",
		label: "Bittersweet",
		family: "feeling",
		ink: [16, 40, 72],
		from: 8,
		share: 21,
	},
	catharsis: {
		role: "with",
		words: "a big emotional payoff",
		label: "Emotional payoff",
		family: "feeling",
		ink: [262, 52, 76],
		from: 8,
		share: 14,
	},
	// love
	romance: {
		role: "adj",
		words: "romantic",
		label: "Romantic",
		family: "love",
		ink: [340, 82, 72],
		share: 21,
	},
	eroticism: {
		role: "adj",
		words: "steamy",
		label: "Steamy",
		family: "love",
		ink: [340, 92, 72],
		share: 4,
	},
	// humour: the one the loved titles have most of is the one said. "funny" is a comedy's strongest kind of humor.
	humor: {
		role: "adj",
		words: "funny",
		label: "Funny",
		family: "humour",
		ink: [48, 96, 60],
		share: 27,
	},
	wit_wordplay: {
		role: "adj",
		words: "witty",
		label: "Witty",
		family: "humour",
		ink: [50, 92, 66],
		share: 23,
	},
	absurdist_humor: {
		role: "adj",
		words: "absurdly funny",
		label: "Absurd",
		family: "humour",
		ink: [123, 40, 66],
		share: 16,
	},
	satire_parody: {
		role: "adj",
		words: "satirical",
		label: "Satirical",
		family: "humour",
		ink: [165, 82, 66],
		share: 15,
	},
	dark_humor: {
		role: "adj",
		words: "darkly funny",
		label: "Darkly funny",
		family: "humour",
		ink: [199, 40, 66],
		share: 11,
	},
	camp_and_irony: {
		role: "adj",
		words: "tongue-in-cheek",
		label: "Tongue-in-cheek",
		family: "humour",
		ink: [14, 92, 78],
		share: 12,
	},
	physical_comedy: {
		role: "with",
		words: "slapstick",
		label: "Slapstick",
		family: "humour",
		ink: [54, 92, 67],
		share: 16,
	},
	cringe_humor: {
		role: "with",
		words: "cringe comedy",
		label: "Cringe comedy",
		family: "humour",
		ink: [36, 92, 66],
		share: 7,
	},
	// mind
	complexity: {
		role: "adj",
		words: "layered",
		label: "Layered",
		family: "mind",
		ink: [262, 47, 76],
		from: 8,
		share: 13,
	},
	psychological: {
		role: "adj",
		words: "psychological",
		label: "Psychological",
		family: "mind",
		ink: [231, 48, 76],
		from: 9,
		share: 16,
	},
	ambiguity: {
		role: "adj",
		words: "open-ended",
		label: "Open-ended",
		family: "mind",
		ink: [0, 40, 72],
		share: 12,
	},
	philosophical: {
		role: "about",
		words: "the big questions",
		label: "Big questions",
		family: "mind",
		ink: [88, 50, 66],
		share: 18,
	},
	spiritual: {
		role: "about",
		words: "faith and meaning",
		label: "Faith and meaning",
		family: "mind",
		ink: [16, 40, 72],
		share: 10,
	},
	// strange
	surrealism: {
		role: "adj",
		words: "dreamlike",
		label: "Dreamlike",
		family: "strange",
		ink: [291, 47, 76],
		share: 14,
	},
	psychedelic: {
		role: "adj",
		words: "trippy",
		label: "Trippy",
		family: "strange",
		ink: [291, 47, 76],
		share: 3,
	},
	eccentricity: {
		role: "adj",
		words: "offbeat",
		label: "Offbeat",
		family: "strange",
		ink: [340, 82, 76],
		share: 26,
	},
	// world: where and when
	fantasy: {
		role: "adj",
		words: "fantastical",
		label: "Fantasy",
		family: "world",
		ink: [230, 44, 76],
		share: 25,
	},
	futuristic: {
		role: "adj",
		words: "futuristic",
		label: "Futuristic",
		family: "world",
		ink: [199, 92, 66],
		share: 13,
	},
	contemporary_realism: {
		role: "adj",
		words: "true-to-life",
		label: "True to life",
		family: "world",
		ink: [200, 40, 76],
		from: 8,
		share: 27,
	},
	historical: {
		role: "set",
		words: "the past",
		label: "The past",
		family: "world",
		ink: [14, 40, 72],
		share: 25,
	},
	technology_and_humanity: {
		role: "about",
		words: "people versus technology",
		label: "Technology",
		family: "world",
		ink: [187, 92, 66],
		share: 13,
	},
	// form
	animated: {
		role: "adj",
		words: "animated",
		label: "Animated",
		family: "form",
		ink: [331, 60, 76],
		tags: ["style-animated"],
		tell: 1.5,
		share: 20,
	},
	documentary: {
		role: "noun",
		words: "documentaries",
		one: "documentary",
		label: "Documentary",
		family: "genre",
		ink: [210, 18, 76],
		tags: ["style-documentary"],
		tell: 1.8,
		share: 2,
	},
	// place: where a title was made, as the snapshot has it. One title's country can be a co-producer's (Paddington 2
	// is "from France"), so a place is only said of two loved titles or more.
	from_japan: {
		role: "from",
		words: "Japan",
		label: "Japan",
		family: "place",
		ink: [352, 70, 76],
		tags: ["country-jp", "country-ja"],
		tell: 2,
		share: 9,
		min: 2,
	},
	from_korea: {
		role: "from",
		words: "Korea",
		label: "Korea",
		family: "place",
		ink: [215, 70, 76],
		tags: ["country-kr"],
		tell: 2.6,
		share: 2,
		min: 2,
	},
	from_britain: {
		role: "from",
		words: "Britain",
		label: "Britain",
		family: "place",
		ink: [222, 60, 76],
		tags: ["country-gb"],
		tell: 1.1,
		share: 14,
		min: 2,
	},
	from_france: {
		role: "from",
		words: "France",
		label: "France",
		family: "place",
		ink: [226, 70, 76],
		tags: ["country-fr"],
		tell: 2,
		share: 6,
		min: 2,
	},
	from_germany: {
		role: "from",
		words: "Germany",
		label: "Germany",
		family: "place",
		ink: [44, 70, 66],
		tags: ["country-de"],
		tell: 2.2,
		share: 4,
		min: 2,
	},
	from_italy: {
		role: "from",
		words: "Italy",
		label: "Italy",
		family: "place",
		ink: [140, 45, 66],
		tags: ["country-it"],
		tell: 2.4,
		share: 2,
		min: 2,
	},
	from_spain: {
		role: "from",
		words: "Spain",
		label: "Spain",
		family: "place",
		ink: [38, 85, 66],
		tags: ["country-es"],
		tell: 2.4,
		share: 2,
		min: 2,
	},
	from_india: {
		role: "from",
		words: "India",
		label: "India",
		family: "place",
		ink: [28, 90, 68],
		tags: ["country-in"],
		tell: 2.4,
		share: 2,
		min: 2,
	},
	from_china: {
		role: "from",
		words: "China",
		label: "China",
		family: "place",
		ink: [4, 80, 72],
		tags: ["country-cn"],
		tell: 2.4,
		share: 2,
		min: 2,
	},
	from_hong_kong: {
		role: "from",
		words: "Hong Kong",
		label: "Hong Kong",
		family: "place",
		ink: [330, 70, 76],
		tags: ["country-hk"],
		tell: 2.5,
		share: 1,
		min: 2,
	},
	from_the_nordics: {
		role: "from",
		words: "the Nordic countries",
		label: "Nordic",
		family: "place",
		ink: [205, 70, 76],
		tags: ["country-dk", "country-se", "country-no", "country-fi", "country-is"],
		tell: 2.5,
		share: 1,
		min: 2,
	},
	// subject
	crime: {
		role: "about",
		words: "crime",
		label: "Crime",
		family: "subject",
		ink: [0, 73, 72],
		share: 21,
	},
	warfare: {
		role: "about",
		words: "war",
		label: "War",
		family: "subject",
		ink: [4, 90, 72],
		share: 12,
	},
	sports: {
		role: "about",
		words: "sports",
		label: "Sports",
		family: "subject",
		ink: [174, 92, 66],
		share: 4,
	},
	biographical: {
		role: "about",
		words: "real people",
		label: "Real people",
		family: "subject",
		ink: [36, 92, 66],
		share: 8,
	},
	showbiz: {
		role: "about",
		words: "show business",
		label: "Show business",
		family: "subject",
		ink: [291, 47, 76],
		share: 8,
	},
	gaming: {
		role: "about",
		words: "games",
		label: "Games",
		family: "subject",
		ink: [187, 92, 66],
		from: 8,
		share: 2,
	},
	mystery: {
		role: "with",
		words: "a mystery to solve",
		label: "Mystery",
		family: "subject",
		ink: [277, 70, 76],
		share: 22,
	},
	// life
	coming_of_age: {
		role: "about",
		words: "growing up",
		label: "Growing up",
		family: "life",
		ink: [88, 50, 66],
		from: 8,
		share: 18,
	},
	family_dynamics: {
		role: "about",
		words: "family",
		label: "Family",
		family: "life",
		ink: [36, 92, 66],
		from: 9,
		share: 14,
	},
	// society
	political: {
		role: "about",
		words: "politics",
		label: "Politics",
		family: "society",
		ink: [207, 90, 76],
		share: 18,
	},
	class_and_capitalism: {
		role: "about",
		words: "money and class",
		label: "Money and class",
		family: "society",
		ink: [66, 70, 66],
		share: 15,
	},
	social_commentary: {
		role: "with",
		words: "something to say about society",
		label: "Society",
		family: "society",
		ink: [122, 40, 66],
		from: 8,
		share: 23,
	},
	// style
	wonder: {
		role: "with",
		words: "a sense of wonder",
		label: "Wonder",
		family: "style",
		ink: [207, 90, 76],
		from: 8,
		share: 18,
	},
	spectacle: {
		role: "with",
		words: "big spectacle",
		label: "Spectacle",
		family: "style",
		ink: [0, 92, 72],
		from: 8,
		share: 25,
	},
	visual_stylization: {
		role: "with",
		words: "a strong visual style",
		label: "Visual style",
		family: "style",
		ink: [340, 82, 76],
		from: 9,
		share: 16,
	},
	// genre: only when a title has too little else to say
	genre_comedy: {
		role: "noun",
		words: "comedies",
		one: "comedy",
		label: "Comedy",
		family: "genre",
		ink: [48, 60, 70],
		tags: ["genre-comedy"],
		tell: 1.5,
		share: 33,
		last: true,
	},
	genre_thriller: {
		role: "noun",
		words: "thrillers",
		one: "thriller",
		label: "Thriller",
		family: "genre",
		ink: [14, 50, 72],
		tags: ["genre-thriller"],
		tell: 1.4,
		share: 16,
		last: true,
	},
	genre_horror: {
		role: "noun",
		words: "horror stories",
		one: "horror story",
		label: "Horror",
		family: "genre",
		ink: [84, 50, 66],
		tags: ["genre-horror"],
		tell: 1.5,
		share: 12,
		last: true,
	},
	genre_western: {
		role: "noun",
		words: "westerns",
		one: "western",
		label: "Western",
		family: "genre",
		ink: [30, 45, 68],
		tags: ["genre-western"],
		tell: 2.4,
		share: 2,
		last: true,
	},
	genre_scifi: {
		role: "noun",
		words: "science fiction stories",
		one: "science fiction story",
		label: "Science fiction",
		family: "genre",
		ink: [187, 60, 68],
		tags: ["genre-science-fiction", "genre-sci-fi-fantasy"],
		tell: 1.3,
		share: 20,
		last: true,
	},
	genre_fantasy: {
		role: "noun",
		words: "fantasy stories",
		one: "fantasy story",
		label: "Fantasy",
		family: "genre",
		ink: [230, 44, 76],
		tags: ["genre-fantasy"],
		tell: 1.2,
		share: 13,
		last: true,
	},
	genre_mystery: {
		role: "noun",
		words: "mysteries",
		one: "mystery",
		label: "Mystery",
		family: "genre",
		ink: [277, 50, 76],
		tags: ["genre-mystery"],
		tell: 1.1,
		share: 12,
		last: true,
	},
	genre_crime: {
		role: "noun",
		words: "crime stories",
		one: "crime story",
		label: "Crime",
		family: "genre",
		ink: [0, 50, 72],
		tags: ["genre-crime"],
		tell: 1.1,
		share: 14,
		last: true,
	},
	genre_romance: {
		role: "noun",
		words: "love stories",
		one: "love story",
		label: "Romance",
		family: "genre",
		ink: [340, 60, 76],
		tags: ["genre-romance"],
		tell: 1.3,
		share: 13,
		last: true,
	},
	genre_war: {
		role: "noun",
		words: "war stories",
		one: "war story",
		label: "War",
		family: "genre",
		ink: [56, 30, 66],
		tags: ["genre-war", "genre-war-politics"],
		tell: 2.2,
		share: 4,
		last: true,
	},
	genre_adventure: {
		role: "noun",
		words: "adventures",
		one: "adventure",
		label: "Adventure",
		family: "genre",
		ink: [30, 53, 68],
		tags: ["genre-adventure", "genre-action-adventure"],
		tell: 0.9,
		share: 25,
		last: true,
	},
	genre_action: {
		role: "noun",
		words: "action stories",
		one: "action story",
		label: "Action",
		family: "genre",
		ink: [9, 60, 72],
		tags: ["genre-action"],
		tell: 1.0,
		share: 17,
		last: true,
	},
	genre_family: {
		role: "noun",
		words: "family stories",
		one: "family story",
		label: "Family",
		family: "genre",
		ink: [100, 40, 68],
		tags: ["genre-family", "genre-kids"],
		tell: 1.0,
		share: 13,
		last: true,
	},
	genre_history: {
		role: "noun",
		words: "period pieces",
		one: "period piece",
		label: "Period piece",
		family: "genre",
		ink: [14, 40, 72],
		tags: ["genre-history"],
		tell: 1.6,
		share: 5,
		last: true,
	},
	genre_music: {
		role: "noun",
		words: "music stories",
		one: "music story",
		label: "Music",
		family: "genre",
		ink: [52, 60, 68],
		tags: ["genre-music"],
		tell: 1.6,
		share: 3,
		last: true,
	},
	genre_drama: {
		role: "noun",
		words: "dramas",
		one: "drama",
		label: "Drama",
		family: "genre",
		ink: [215, 16, 76],
		tags: ["genre-drama"],
		tell: 0.8,
		share: 46,
		last: true,
	},
}

const KEYS = Object.keys(TRAITS)
const ORDER = new Map(KEYS.map((key, i) => [key, i]))

/** The kinds of humor behind the plain "funny" (dark humor is its own thing). */
const HUMOR = [
	"situational_comedy",
	"wit_wordplay",
	"physical_comedy",
	"cringe_humor",
	"absurdist_humor",
	"satire_parody",
]

/**
 * Near-synonyms across families: never both in one read. ("dark" and "hopeful", "fast-moving" and "slow-burning",
 * "dark" and "bleak" are kept apart by their family.)
 */
const KIN: readonly (readonly [string, string])[] = [
	["absurdist_humor", "eccentricity"],
	["camp_and_irony", "eccentricity"],
	["absurdist_humor", "surrealism"],
	["scare", "tension"],
	["uncanny", "surrealism"],
	["uncanny", "mystery"],
	["grotesque", "scare"],
	["fantasy", "wonder"],
	["fantasy", "genre_fantasy"],
	["futuristic", "genre_scifi"],
	["technology_and_humanity", "genre_scifi"],
	["adventurous", "wonder"],
	["adventurous", "genre_adventure"],
	["adrenaline", "genre_action"],
	["fast_pace", "genre_action"],
	["cozy", "genre_family"],
	["wholesome", "genre_family"],
	["romance", "genre_romance"],
	["crime", "genre_crime"],
	["crime", "genre_mystery"],
	["mystery", "genre_mystery"],
	["mystery", "genre_crime"],
	["warfare", "genre_war"],
	["historical", "genre_history"],
	["historical", "genre_western"],
	["scare", "genre_horror"],
	["uncanny", "genre_horror"],
	["tension", "genre_thriller"],
	["humor", "genre_comedy"],
	["biographical", "documentary"],
	["contemporary_realism", "documentary"],
	["contemporary_realism", "biographical"],
	["melancholy", "bleakness"],
	["pathos", "catharsis"],
	["philosophical", "social_commentary"],
	["psychological", "bleakness"],
	["adrenaline", "spectacle"],
	["adrenaline", "violence"],
]
const kin = new Set(KIN.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]))

/** A title has a trait from this score, unless the table says more. */
const HAS = 7
/** The titles that have a trait stand at least this far above the average title on it, or it isn't said. */
const TELLING = 0.8
/** A stand above the average counts up to here: a rare subject (games, sports) is telling, not everything. */
const TELL_CAP = 3

// The cover rule's weights, tuned on real rolls' titles.
/** Reach counts strongly: half the loved titles is worth a third of all of them. */
const REACH_POWER = 1.6
/** A trait that touches loved titles no picked trait touches yet counts up to this much more (1.1: over twice). */
const COVER = 1.1
/** From four loved titles on, a trait only one of them has counts this little. */
const LONE = 0.25
/** A trait of the read before counts this much more, so the read changes no more than honesty asks. */
const KEEP = 1.6
/** The third trait is only said when it is worth this much of the first (nearly always: three is the rule). */
const THIRD = 0.05

// ---------------------------------------------------------------------------------------------------------
// What a title has

type Scores = { raw: number; z: number }

function scoreIn(facts: TasteFacts, fact: TasteFact, key: string): Scores {
	const def = TRAITS[key]
	if (def?.tags)
		return def.tags.some((tag) => fact.tags.includes(tag))
			? { raw: 10, z: def.tell ?? 1 }
			: { raw: -1, z: 0 }
	if (key === "humor") {
		// A title's strongest kind of humor, and only for a title the site itself files under comedy (the mood Funny,
		// or the genre): one witty character doesn't make a story funny.
		let raw = -1
		let z = 0
		if (!fact.tags.includes("mood-funny") && !fact.tags.includes("genre-comedy")) return { raw, z }
		for (const kind of HUMOR) {
			const k = facts.traits.indexOf(kind)
			if (k >= 0 && (fact.raw[k] ?? -1) > raw) {
				raw = fact.raw[k]
				z = fact.z[k] ?? 0
			}
		}
		return { raw, z }
	}
	const k = facts.traits.indexOf(key)
	return k < 0 ? { raw: -1, z: 0 } : { raw: fact.raw[k] ?? -1, z: fact.z[k] ?? 0 }
}

const hasIn = (facts: TasteFacts, fact: TasteFact, key: string) =>
	!!TRAITS[key] && scoreIn(facts, fact, key).raw >= (TRAITS[key].from ?? HAS)

/** Whether a title has a trait itself, at the trait's bar: tie a recommendation only to traits it really has. */
export function hasTrait(facts: TasteFacts, titleKey: string, traitKey: string): boolean {
	const fact = facts.titles[titleKey]
	return !!fact && hasIn(facts, fact, traitKey)
}

/**
 * How far a title stands above the average well-known title on a trait (standard deviations; 0 without facts).
 * For choosing the one or two traits a recommendation is strongest in.
 */
export function strengthOf(facts: TasteFacts, titleKey: string, traitKey: string): number {
	const fact = facts.titles[titleKey]
	return fact && TRAITS[traitKey] ? scoreIn(facts, fact, traitKey).z : 0
}

/** The read's traits a title has itself, in the read's order. */
export function traitsOf(
	read: Pick<TasteRead, "traits">,
	facts: TasteFacts,
	titleKey: string,
): string[] {
	const fact = facts.titles[titleKey]
	return fact
		? read.traits.filter((trait) => hasIn(facts, fact, trait.key)).map((trait) => trait.key)
		: []
}

// ---------------------------------------------------------------------------------------------------------
// The cover

type Candidate = {
	key: string
	def: Def
	holders: string[]
	worth: number
	/** Had at its bar, but not telling by itself (a lone title's country, a score most titles reach): the very last resort. */
	weak: boolean
}

function candidates(facts: TasteFacts, loved: readonly string[]): Candidate[] {
	const n = loved.length
	const out: Candidate[] = []
	for (const key of KEYS) {
		const def = TRAITS[key]
		const holders: string[] = []
		let z = 0
		for (const title of loved) {
			const fact = facts.titles[title]
			const score = scoreIn(facts, fact, key)
			if (score.raw < (def.from ?? HAS)) continue
			holders.push(title)
			z += Math.min(score.z, TELL_CAP)
		}
		const r = holders.length
		if (!r) continue
		const tell = z / r
		const weak = r < (def.min ?? 1) || tell < TELLING
		const reach = r / n
		// Do the loved titles have it more often than well-known titles do anyway? (Only a question from four on.)
		const lift = n >= 4 ? Math.min(1, Math.max(0.4, reach / (def.share / 100) / 1.5)) : 1
		const lone = r === 1 && n >= 4 ? LONE : r === 1 && n === 3 ? 0.8 : 1
		// The plain "funny" stands a little behind a kind of humor.
		const plain = key === "humor" ? 0.9 : 1
		out.push({
			key,
			def,
			holders,
			weak,
			worth: reach ** REACH_POWER * (0.55 + 0.25 * Math.max(0, tell)) * lift * lone * plain,
		})
	}
	return out
}

function cover(
	facts: TasteFacts,
	loved: readonly string[],
	kept: ReadonlySet<string>,
): Candidate[] {
	const n = loved.length
	const all = candidates(facts, loved)
	// A kind of humor every "funny" title has says more than "funny".
	const funny = all.find((c) => c.key === "humor" && !c.weak)
	const pool = all.filter(
		(c) =>
			c !== funny ||
			!all.some(
				(other) =>
					other !== funny &&
					other.def.family === "humour" &&
					other.holders.length >= c.holders.length &&
					c.holders.every((title) => other.holders.includes(title)),
			),
	)
	const chosen: Candidate[] = []
	const covered = new Set<string>()
	let first = 0
	const pick = (last: boolean, strict = true) => {
		while (chosen.length < (last ? 2 : 3)) {
			let best: Candidate | null = null
			let bestValue = 0
			for (const c of pool) {
				// The very last resort (`strict` off) takes whatever a loved title has at its bar.
				if (strict ? !!c.def.last !== last || c.weak : false) continue
				if (
					chosen.some(
						(had) => had.def.family === c.def.family || (strict && kin.has(`${had.key}|${c.key}`)),
					)
				)
					continue
				const fresh = c.holders.filter((title) => !covered.has(title)).length / n
				if (chosen.length === 2) {
					// The third: worth saying, and from four loved titles on had by two, or by one nothing else touches.
					if (c.worth < THIRD * first) continue
					if (n >= 4 && c.holders.length < 2 && !fresh) continue
				}
				// A kept trait only stays ahead while it still stands (from four loved titles on: with two of them).
				const stays = kept.has(c.key) && (n < 4 || c.holders.length >= 2)
				// A long sentence reads badly: after two "about"/"with" pieces a third counts less, a third "about"
				// much less, and so does a second pair ("about faith and meaning, money and class").
				const tails = chosen.filter((had) => had.def.role !== "adj")
				const alike = tails.filter((had) => had.def.role === c.def.role)
				const pairs =
					c.def.words.includes(" and ") && alike.some((had) => had.def.words.includes(" and "))
				const crowded =
					c.def.role === "adj" ? 1 : alike.length >= 2 || pairs ? 0.4 : tails.length >= 2 ? 0.8 : 1
				const value = c.worth * (1 + COVER * fresh) * (stays ? KEEP : 1) * crowded
				if (value > bestValue) {
					best = c
					bestValue = value
				}
			}
			if (!best) return
			if (!chosen.length) first = best.worth
			chosen.push(best)
			for (const title of best.holders) covered.add(title)
		}
	}
	pick(false)
	// Too little to say from the scores (a title with one standout quality): its genre, as the site files it.
	if (chosen.length < 2) pick(true)
	// Still one: the genre even where it says nearly the same ("a scary horror story"), a lone title's country, or a
	// quality it has at its bar that most titles have too.
	if (chosen.length < 2) pick(true, false)
	// Two or three loved titles are each touched by a trait where they can be: the third place goes to the best
	// trait of a title the first two leave out.
	if (n <= 3 && chosen.length >= 2) {
		const lead = chosen.slice(0, 2)
		const touched = new Set(lead.flatMap((c) => c.holders))
		const third = chosen[2]
		if (
			loved.some((title) => !touched.has(title)) &&
			!third?.holders.some((title) => !touched.has(title))
		) {
			const reaches = pool
				.filter(
					(c) =>
						!c.def.last &&
						!c.weak &&
						c.holders.some((title) => !touched.has(title)) &&
						!lead.some((had) => had.def.family === c.def.family || kin.has(`${had.key}|${c.key}`)),
				)
				.sort(
					(a, b) => b.worth * (kept.has(b.key) ? KEEP : 1) - a.worth * (kept.has(a.key) ? KEEP : 1),
				)
			if (reaches[0]) chosen.splice(2, 1, reaches[0])
		}
	}
	// The read never starts over: when nothing of the read before would stay, the best of it that still holds takes
	// the third place (or the place of its own family's trait, when that is not the leading one).
	if (kept.size && chosen.length >= 2 && !chosen.some((c) => kept.has(c.key))) {
		const still = pool
			.filter((c) => kept.has(c.key) && !c.def.last && !c.weak && (n < 4 || c.holders.length >= 2))
			.sort((a, b) => b.worth - a.worth)
		const touching = (set: readonly Candidate[]) => new Set(set.flatMap((had) => had.holders)).size
		for (const c of still) {
			const clash = chosen.filter(
				(had) => had.def.family === c.def.family || kin.has(`${had.key}|${c.key}`),
			)
			const lead = chosen.slice(0, 2)
			const next = !clash.some((had) => lead.includes(had))
				? [...lead, c]
				: clash.length === 1 &&
					  clash[0] === chosen[1] &&
					  c.holders.length * 2 >= clash[0].holders.length
					? [chosen[0], c, ...chosen.slice(2)]
					: null
			// Not at the price of a loved title no trait touches any more (two or three loved).
			if (!next || (n <= 3 && touching(next) < touching(chosen))) continue
			chosen.splice(0, chosen.length, ...next)
			break
		}
	}
	return chosen
}

// ---------------------------------------------------------------------------------------------------------
// The sentence

const NUMBER = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]
const count = (n: number) => NUMBER[n] ?? String(n)

const LEAD: Record<Role, string> = {
	adj: "",
	noun: "",
	from: "from ",
	set: "set in ",
	about: "about ",
	with: "with ",
}

/** The mood Funny's color: "darkly funny" beside "dark" is said as "funny". */
const FUNNY: readonly [number, number, number] = [48, 96, 60]

/** "dark, darkly funny" says dark twice: beside "dark" the laugh is "funny". */
const wordsOf = (key: string, among: readonly string[]) =>
	key === "dark_humor" && among.includes("bleakness") ? "funny" : TRAITS[key].words

const inTable = (a: string, b: string) => (ORDER.get(a) ?? 0) - (ORDER.get(b) ?? 0)

/** "dark, funny stories from Japan, about money and class", as parts. `one`: "a dark, funny story ...". */
function phrase(
	keys: readonly string[],
	one: boolean,
	among: readonly string[] = keys,
): TastePart[] {
	const of = (role: Role) => keys.filter((key) => TRAITS[key].role === role).sort(inTable)
	const adjs = of("adj")
	const noun = of("noun")[0]
	const out: TastePart[] = []
	const nounWords = noun
		? one
			? (TRAITS[noun].one ?? TRAITS[noun].words)
			: TRAITS[noun].words
		: one
			? "story"
			: "stories"
	if (one)
		out.push({
			text: /^[aeiou]/i.test(adjs.length ? wordsOf(adjs[0], among) : nounWords) ? "an " : "a ",
		})
	adjs.forEach((key, i) => {
		// "witty animated stories": no comma before what kind of picture it is.
		if (i) out.push({ text: key === "animated" ? " " : ", " })
		out.push({ text: wordsOf(key, among), trait: key })
	})
	if (adjs.length) out.push({ text: " " })
	out.push(noun ? { text: nounWords, trait: noun } : { text: nounWords })
	let tails = 0
	for (const role of ["from", "set", "about", "with"] as const) {
		// "about crime, money and class": what has an "and" of its own goes last, and a second "and" would read as
		// a stumble.
		const pair = (key: string) => Number(TRAITS[key].words.includes(" and "))
		const group = of(role).sort((a, b) => pair(a) - pair(b))
		if (!group.length) continue
		// "dark stories from Britain about crime", but "set in the past, about crime".
		out.push({ text: `${tails++ && role !== "set" ? "," : ""} ${LEAD[role]}` })
		if (role === "from") tails = 0
		const and = group.some(pair)
		group.forEach((key, i) => {
			if (i) out.push({ text: i < group.length - 1 || and ? ", " : " and " })
			out.push({ text: TRAITS[key].words, trait: key })
		})
	}
	return out
}

/** A trait by itself, after a comma: "dark", "about war", "with big spectacle", "a comedy" / "comedies". */
function bare(key: string, one: boolean, among: readonly string[]): TastePart[] {
	const def = TRAITS[key]
	if (def.role === "noun") {
		const words = one ? (def.one ?? def.words) : def.words
		return [
			...(one ? [{ text: /^[aeiou]/i.test(words) ? "an " : "a " }] : []),
			{ text: words, trait: key },
		]
	}
	return [
		...(LEAD[def.role] ? [{ text: LEAD[def.role] }] : []),
		{ text: wordsOf(key, among), trait: key },
	]
}

type Said = TasteTrait["said"]

/** "mostly": all but one of three or more, or two in three. */
const mostly = (r: number, n: number) => r < n && n >= 3 && (r >= n - 1 || r / n >= 2 / 3)

function sentence(
	chosen: readonly Candidate[],
	n: number,
): { parts: TastePart[]; said: Map<string, Said>; order: string[] } {
	const said = new Map<string, Said>()
	const keys = chosen.map((c) => c.key)
	const by = new Map(chosen.map((c) => [c.key, c]))
	const ranked = [...chosen].sort(
		(a, b) => b.holders.length - a.holders.length || inTable(a.key, b.key),
	)
	const parts: TastePart[] = []
	const order: string[] = []
	const push = (more: readonly TastePart[]) => {
		for (const part of more) {
			parts.push(part)
			if (part.trait && !order.includes(part.trait)) order.push(part.trait)
		}
	}

	if (n === 1) {
		for (const key of keys) said.set(key, "all")
		push([{ text: "So far: " }, ...phrase(keys, true), { text: "." }])
		return { parts, said, order }
	}

	const top = ranked[0].holders.length
	// Two loved titles with nothing in common: each said by itself.
	if (n === 2 && top === 1) {
		for (const key of keys) said.set(key, "one")
		const titles = [...new Set(ranked.map((c) => c.holders[0]))]
		const groups = titles.map((title) => keys.filter((key) => by.get(key)?.holders[0] === title))
		// The one with more to say first.
		groups.sort((a, b) => b.length - a.length)
		push([{ text: "Two sides so far: " }, ...phrase(groups[0], true)])
		push(
			groups[1]
				? [{ text: " and " }, ...phrase(groups[1], true)]
				: [{ text: ", and one quite unlike it" }],
		)
		push([{ text: "." }])
		return { parts, said, order }
	}

	const lead: Said | null =
		top === n ? "all" : mostly(top, n) ? "mostly" : top / n >= 0.5 ? "often" : null
	// Little in common: every trait with its count.
	if (!lead) {
		push([{ text: "A mix so far: " }])
		ranked.forEach((c, i) => {
			const r = c.holders.length
			said.set(c.key, r === 1 ? "one" : "sometimes")
			if (i) push([{ text: ", " }])
			if (c.def.role === "noun")
				push(
					r === 1
						? [{ text: "one " }, { text: c.def.one ?? c.def.words, trait: c.key }]
						: [{ text: `${count(r)} ` }, { text: c.def.words, trait: c.key }],
				)
			else push([{ text: `${count(r)} ` }, ...bare(c.key, r === 1, [])])
		})
		push([{ text: "." }])
		return { parts, said, order }
	}

	// What leads: the traits all loved titles have, or (for "mostly", "often") the ones the same titles have.
	const head: Candidate[] = []
	let within = ranked[0].holders
	for (const c of ranked) {
		if (!head.length) {
			head.push(c)
			continue
		}
		const both = within.filter((title) => c.holders.includes(title))
		const fits =
			lead === "all"
				? c.holders.length === n
				: lead === "mostly"
					? mostly(both.length, n)
					: both.length / n >= 0.5
		if (!fits) continue
		head.push(c)
		within = both
	}
	const headKeys = head.map((c) => c.key)
	for (const key of headKeys) said.set(key, lead)
	push([
		{
			text:
				lead === "all"
					? "You go for "
					: lead === "mostly"
						? "You mostly go for "
						: "You often go for ",
		},
		...phrase(headKeys, false),
	])

	// The rest, each at its own reach.
	const rest = ranked.filter((c) => !head.includes(c))
	const qualifier = (c: Candidate): Said => {
		const r = c.holders.length
		if (r === 1) return n === 3 ? "sometimes" : "one"
		if (r / n >= 0.75 && lead === "all") return "mostly"
		return r / n >= 0.5 ? "often" : "sometimes"
	}
	// Beside a "dark" every loved title has, the dark laugh is "funny".
	const dark = said.get("bleakness") === "all" ? keys : []
	let before: Candidate | null = null
	let level = false
	for (const c of rest) {
		const q = qualifier(c)
		said.set(c.key, q)
		const one = c.holders.length === 1
		if (q === "one" && before && said.get(before.key) === "one") {
			// Two traits of one loved title each: of the same one, or of another.
			push(
				before.holders[0] === c.holders[0]
					? [{ text: " and " }, ...bare(c.key, true, dark)]
					: [
							{ text: ", another " },
							...bare(c.key, true, dark).filter((part) => part.trait || !/^an? $/.test(part.text)),
						],
			)
		} else if (lead === "often" && q === "often" && c.holders.length === top && !level) {
			// "You often go for dark stories, just as often tense": as many, but not the same ones.
			level = true
			push([{ text: ", just as often " }, ...bare(c.key, one, dark)])
		} else {
			push([{ text: q === "one" ? ", one of them " : `, ${q} ` }, ...bare(c.key, one, dark)])
		}
		before = c
	}
	push([{ text: "." }])
	return { parts, said, order }
}

// ---------------------------------------------------------------------------------------------------------
// Colors: each trait's own, and never two alike in one read (a thread must be told from the next)

const hsl = ([h, s, l]: readonly [number, number, number]) =>
	`hsl(${Math.round(((h % 360) + 360) % 360)} ${s}% ${l}%)`
const hueOf = (color: string) => Number(/hsl\((-?[\d.]+)/.exec(color)?.[1] ?? 0)
const apart = (a: number, b: number) => {
	const d = Math.abs(a - b) % 360
	return d > 180 ? 360 - d : d
}
/** Two inks closer than this many degrees read as one color. */
const CLOSE = 32
const SHIFTS = [0, 40, -40, 80, -80, 120, -120, 160, -160]

function colors(
	order: readonly string[],
	prev: ReadonlyMap<string, string>,
	funny: boolean,
): Map<string, string> {
	const out = new Map<string, string>()
	// What was on show keeps its color; a new trait moves aside.
	for (const key of [...order.filter((k) => prev.has(k)), ...order.filter((k) => !prev.has(k))]) {
		const taken = [...out.values()].map(hueOf)
		const had = prev.get(key)
		if (had && taken.every((hue) => apart(hue, hueOf(had)) >= CLOSE)) {
			out.set(key, had)
			continue
		}
		const [h, s, l] = key === "dark_humor" && funny ? FUNNY : TRAITS[key].ink
		const shift = SHIFTS.find((by) => taken.every((hue) => apart(hue, h + by) >= CLOSE)) ?? 0
		out.set(key, hsl([h + shift, s, l]))
	}
	return out
}

// ---------------------------------------------------------------------------------------------------------
// The read

const EMPTY: TasteRead = { traits: [], sentence: { text: "", parts: [] }, state: "empty" }

/** Nothing loved: no traits, an empty sentence (the page has its own first line). */
export const NO_TASTE: TasteRead = EMPTY

/**
 * The taste of the loved titles: two or three diverse traits (see the rules at the top) and the sentence that says
 * them. Loved titles the facts don't know are left out (`of` counts the known ones). `prev`: the read before this
 * one, so that what was said stays while it still holds.
 */
export function readTaste(
	facts: TasteFacts,
	lovedKeys: readonly string[],
	prev?: Pick<TasteRead, "traits"> | null,
): TasteRead {
	const loved = [...new Set(lovedKeys)].filter((key) => facts.titles[key])
	const n = loved.length
	if (!n) return EMPTY
	const before = new Map((prev?.traits ?? []).map((trait) => [trait.key, trait.hue]))
	const chosen = cover(facts, loved, new Set(before.keys()))
	if (!chosen.length) return { traits: [], sentence: { text: "", parts: [] }, state: "ready" }
	const { parts, said, order } = sentence(chosen, n)
	const funny = parts.some((part) => part.trait === "dark_humor" && part.text === "funny")
	const inks = colors(order, before, funny)
	const by = new Map(chosen.map((c) => [c.key, c]))
	const traits = order.map((key): TasteTrait => {
		const c = by.get(key) as Candidate
		const words = parts.find((part) => part.trait === key)?.text ?? c.def.words
		return {
			key,
			word: `${LEAD[c.def.role]}${words}`,
			label: key === "dark_humor" && words === "funny" ? "Funny" : c.def.label,
			hue: inks.get(key) ?? hsl(c.def.ink),
			family: c.def.family,
			reach: c.holders.length,
			of: n,
			titles: c.holders,
			said: said.get(key) ?? "sometimes",
		}
	})
	return {
		traits,
		sentence: { text: parts.map((part) => part.text).join(""), parts },
		state: "ready",
	}
}

// ---------------------------------------------------------------------------------------------------------
// Recommendations

export type TasteRanked = {
	/** Candidate keys: the ones with the most of the read's traits first, then the caller's order; none last. */
	order: string[]
	/** The read's traits each candidate has itself (trait keys, in the read's order). Empty: none. */
	traits: Record<string, string[]>
}

/**
 * Orders recommendation candidates by how many of the read's traits they have themselves, then by the caller's own
 * order, and says which traits each has, so a thread is only ever drawn to a recommendation that has the trait.
 * `candidates`: their keys in the caller's order (left out: every title of `candidateFacts`, in its order).
 */
export function rankFor(
	read: Pick<TasteRead, "traits">,
	candidateFacts: TasteFacts,
	candidates?: readonly string[],
): TasteRanked {
	const keys = [...new Set(candidates ?? Object.keys(candidateFacts.titles))]
	const traits: Record<string, string[]> = {}
	for (const key of keys) traits[key] = traitsOf(read, candidateFacts, key)
	const at = new Map(keys.map((key, i) => [key, i]))
	const order = [...keys].sort(
		(a, b) => traits[b].length - traits[a].length || (at.get(a) ?? 0) - (at.get(b) ?? 0),
	)
	return { order, traits }
}
