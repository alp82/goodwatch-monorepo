// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant m, "Tonight I want": the sentence. Pure.
// A spark's two or three tags said as one sentence a person would say about tonight: "Tonight: a trippy movie with an
// unreliable narrator", "Tonight: a cozy comedy from the 90s". Every tag is one piece of the sentence (a `tag`
// segment, the word that can be changed); the small words around it are plain text.
//
// The order is Browse's (domain/browse/phrase.ts): how it feels, how it's made, where it's from, what it is, then what
// follows the noun. The forms are singular here ("a comedy", "that breaks the fourth wall"), so the tables below say
// each tag the way it reads after "Tonight:". A tag without a form that reads well makes the whole spark `plain`:
// its tags stand as large words with a plus between them, never a clumsy sentence.
import type { Spark, SparkPart, SparkPartKind } from "~/prototype/start/kit"

export type Seg = { t: "text"; text: string } | { t: "tag"; at: number; text: string }

export type Sentence = {
	segs: Seg[]
	/** No sentence: the tags as large words ("Trippy + Unreliable Narrator"). */
	plain: boolean
}

type Part = Pick<SparkPart, "kind" | "key" | "name">

/** How one tag stands in the sentence. */
export type Form =
	/** Before the noun: "cozy", "slow-burn", "British". */
	| { at: "adj"; word: string }
	/** The noun itself, or the word before it: "comedy", "sci-fi" + movie. */
	| { at: "head"; word: string; alone: boolean }
	/** After the noun: `lead` stays plain ("with an", "set in"), `word` is the tag ("unreliable narrator"). */
	| { at: "tail"; lead: string; word: string }

// ---------------------------------------------------------------------------------------------------------
// The tables

const MOODS = new Set([
	"adventurous",
	"cozy",
	"dark",
	"deep",
	"funny",
	"magical",
	"mysterious",
	"otherworldly",
	"quirky",
	"romantic",
	"sad",
	"scary",
	"tense",
	"thrilling",
	"trippy",
])

/** A genre: its word, and whether it is the noun by itself for a movie ("a comedy", but "an action movie"). */
const GENRES: Record<string, [word: string, alone?: boolean]> = {
	action: ["action"],
	adventure: ["adventure"],
	"action-adventure": ["action & adventure"],
	animation: ["animated"],
	comedy: ["comedy", true],
	crime: ["crime"],
	documentary: ["documentary", true],
	drama: ["drama", true],
	family: ["family"],
	fantasy: ["fantasy"],
	history: ["historical"],
	horror: ["horror"],
	kids: ["kids'"],
	music: ["music"],
	mystery: ["mystery", true],
	romance: ["romance", true],
	"science-fiction": ["sci-fi"],
	"sci-fi-fantasy": ["sci-fi & fantasy"],
	thriller: ["thriller", true],
	war: ["war"],
	"war-politics": ["war & politics"],
	western: ["western", true],
}

const THEMES: Record<string, [lead: string, word: string]> = {
	politics: ["about", "politics"],
	money: ["about", "money"],
	"the-mind": ["about", "the mind"],
	"true-stories": ["based on", "real events"],
	sports: ["about", "sports"],
	showbiz: ["about", "show business"],
	future: ["set in", "the future"],
	crime: ["about", "crime"],
	mystery: ["with", "a mystery to solve"],
	war: ["about", "war"],
	history: ["about", "history"],
	family: ["about", "family"],
	fantasy: ["set in", "a fantasy world"],
	"growing-up": ["about", "growing up"],
}

const STYLES: Record<string, Form> = {
	"slow-burn": { at: "adj", word: "slow-burn" },
	animated: { at: "adj", word: "animated" },
	stylized: { at: "adj", word: "stylized" },
	"fast-paced": { at: "adj", word: "fast-paced" },
	talky: { at: "adj", word: "talky" },
	graphic: { at: "adj", word: "graphic" },
	documentary: { at: "adj", word: "documentary-style" },
	nonlinear: { at: "tail", lead: "told", word: "out of order" },
	spectacle: { at: "tail", lead: "made for", word: "the big screen" },
	music: { at: "tail", lead: "driven by", word: "its music" },
}

/** Tropes after a singular noun: the small words first, then the trope's own. */
const TROPES: Record<string, [lead: string, word: string]> = {
	"anti-hero": ["with an", "anti-hero"],
	"affably-evil": ["with an", "affably evil villain"],
	"big-damn-heroes": ["with a", "last-second rescue"],
	"love-triangle": ["with a", "love triangle"],
	"even-evil-has-standards": ["where", "even evil has standards"],
	"chekhovs-gun": ["with a", "Chekhov's gun"],
	"deadpan-snarker": ["with a", "deadpan snarker"],
	"noodle-incident": ["with a", "noodle incident"],
	"running-gag": ["with a", "running gag"],
	"jerk-with-a-heart-of-gold": ["with a", "jerk with a heart of gold"],
	"brick-joke": ["with a", "brick joke"],
	"chekhovs-skill": ["with a", "Chekhov's skill"],
	"large-ham": ["with a", "large ham"],
	"papa-wolf": ["with a", "papa wolf"],
	"belligerent-sexual-tension": ["where", "they fight like they're in love"],
	"alien-invasion": ["with an", "alien invasion"],
	"breaking-the-fourth-wall": ["that", "breaks the fourth wall"],
	"improvised-weapon": ["with", "improvised weapons"],
	"cool-car": ["with a", "cool car"],
	"red-herring": ["with a", "red herring"],
	"love-at-first-sight": ["with", "love at first sight"],
	"fish-out-of-water": ["with a", "fish out of water"],
	"jump-scare": ["with", "jump scares"],
	"meet-cute": ["with a", "meet-cute"],
	"true-companions": ["with a", "found family"],
	"body-horror": ["with", "body horror"],
	"unreliable-narrator": ["with an", "unreliable narrator"],
	"our-vampires-are-different": ["with", "its own kind of vampires"],
	"one-man-army": ["with a", "one-man army"],
	"zombie-apocalypse": ["set in a", "zombie apocalypse"],
	"the-one-that-got-away": ["about", "the one that got away"],
	"after-the-end": ["set", "after the end of the world"],
	"haunted-house": ["set in a", "haunted house"],
	"time-travel": ["with", "time travel"],
	"comically-missing-the-point": ["where", "someone misses the point"],
	"chekhovs-gunman": ["with a", "Chekhov's gunman"],
	"villainous-breakdown": ["with a", "villainous breakdown"],
	"lampshade-hanging": ["that", "points out its own clichés"],
	"mac-guffin": ["where everyone chases a", "MacGuffin"],
	"mama-bear": ["with a", "mama bear"],
	"parental-substitute": ["with a", "stand-in parent"],
	"well-intentioned-extremist": ["with a", "well-intentioned extremist"],
	"nothing-is-scarier": ["that", "shows you nothing"],
	"final-girl": ["with a", "final girl"],
}

/** A country as the word before the noun. */
const FROM: Record<string, string> = {
	"united-kingdom": "British",
	"united-states": "American",
	japan: "Japanese",
	germany: "German",
	france: "French",
	spain: "Spanish",
	australia: "Australian",
	italy: "Italian",
	china: "Chinese",
	india: "Indian",
	"hong-kong-sar-china": "Hong Kong",
	"hong-kong": "Hong Kong",
	"south-korea": "Korean",
	denmark: "Danish",
	sweden: "Swedish",
	mexico: "Mexican",
	canada: "Canadian",
	brazil: "Brazilian",
	argentina: "Argentine",
	norway: "Norwegian",
	russia: "Russian",
	turkey: "Turkish",
	ireland: "Irish",
	belgium: "Belgian",
	netherlands: "Dutch",
	poland: "Polish",
	thailand: "Thai",
	taiwan: "Taiwanese",
	"new-zealand": "New Zealand",
	austria: "Austrian",
	switzerland: "Swiss",
	finland: "Finnish",
	iran: "Iranian",
}

/** "1990s" → "the 90s"; this century keeps its four digits. */
function era(name: string): string | null {
	const found = /^(19|20)(\d0)s$/.exec(name)
	if (!found) return null
	return found[1] === "19" ? `the ${found[2]}s` : `the ${name}`
}

/** How a tag stands in the sentence; null when it has no form that reads well. */
export function formOf(part: Part, media: Spark["media"] = "movie"): Form | null {
	switch (part.kind) {
		case "mood":
			if (part.key === "growing-up") return { at: "tail", lead: "about", word: "growing up" }
			return MOODS.has(part.key) ? { at: "adj", word: part.key } : null
		case "genre": {
			const known = GENRES[part.key]
			if (known) return { at: "head", word: known[0], alone: !!known[1] }
			return /^[A-Za-z ]+$/.test(part.name) ? { at: "head", word: part.name.toLowerCase(), alone: false } : null
		}
		case "theme": {
			const known = THEMES[part.key]
			return known ? { at: "tail", lead: known[0], word: known[1] } : null
		}
		case "style":
			// A series isn't made for the big screen: its spectacle is its scale.
			if (part.key === "spectacle" && media === "show") return { at: "tail", lead: "on", word: "a grand scale" }
			return STYLES[part.key] ?? null
		case "trope": {
			const known = TROPES[part.key]
			return known ? { at: "tail", lead: known[0], word: known[1] } : null
		}
		case "era": {
			const word = era(part.name)
			return word ? { at: "tail", lead: "from", word } : null
		}
		case "place": {
			const word = FROM[part.key]
			return word ? { at: "adj", word } : { at: "tail", lead: "from", word: part.name }
		}
		default:
			return null
	}
}

// ---------------------------------------------------------------------------------------------------------
// The sentence

const text = (s: string): Seg => ({ t: "text", text: s })

/** "an" before a vowel sound: "an 80s", "an otherworldly", "an action movie"; "a one-man army". */
const an = (next: string) => /^(8|11|18|[aeio]|u(?!ni|se|su))/i.test(next) && !/^one\b/i.test(next)

/** What comes after the noun, in this order. */
const TAILS: readonly SparkPartKind[] = ["era", "theme", "mood", "style", "trope", "place"]

export const OPENER = "Tonight:"

export function sentenceOf(media: Spark["media"], parts: readonly Part[]): Sentence {
	const forms = parts.map((part) => formOf(part, media))
	if (!parts.length || forms.some((form) => !form)) return plainOf(parts)
	const all = parts.map((part, at) => ({ part, at, form: forms[at] as Form }))
	const adjs = all.filter((x) => x.form.at === "adj")
	const feel = adjs.filter((x) => x.part.kind === "mood")
	const made = adjs.filter((x) => x.part.kind === "style")
	const from = adjs.filter((x) => x.part.kind === "place")
	const heads = all.filter((x) => x.form.at === "head")
	const tails = all
		.filter((x) => x.form.at === "tail")
		.sort((a, b) => TAILS.indexOf(a.part.kind) - TAILS.indexOf(b.part.kind))
	// Two genres never blend (the kit says so); should one arrive, the tags stand plain.
	if (heads.length > 1) return plainOf(parts)

	const body: Seg[] = []
	const tag = (x: (typeof all)[number]) => body.push({ t: "tag", at: x.at, text: x.form.word })
	// "dark and funny", "dark, scary and thrilling" (a comma stands right behind its word).
	const feelings = () =>
		feel.forEach((x, i) => {
			if (i > 0) body.push(text(i === feel.length - 1 ? "and" : ","))
			tag(x)
		})
	const head = heads[0]
	const something = media === "all" && !head && !made.length && !from.length
	if (something) {
		// Movies and shows together, and nothing that needs a noun: "something dark and funny".
		body.push(text("something"))
		feelings()
	} else {
		feelings()
		made.forEach(tag)
		from.forEach(tag)
		// Movies and shows together are stories: "a crime story from the 80s with a cool car".
		const noun = media === "show" ? "series" : media === "all" ? "story" : "movie"
		if (head) {
			tag(head)
			const alone = head.form.at === "head" && head.form.alone && media !== "show"
			if (!alone) body.push(text(noun))
		} else body.push(text(noun))
		const first = body[0].text
		body.unshift(text(an(first) ? "an" : "a"))
	}
	let lastLead = ""
	for (const x of tails) {
		if (x.form.at !== "tail") continue
		// "about money and the one that got away", not "about money about the one that got away"; "set in the future,
		// after the end of the world", not "set in the future set after the end of the world".
		const lead = x.form.lead
		if (lead === "about" && lastLead === "about") body.push(text("and"))
		else if (lead.startsWith("set") && lastLead.startsWith("set")) {
			body.push(text(","))
			if (lead.length > 3) body.push(text(lead.slice(3).trim()))
		}
		else body.push(text(lead))
		lastLead = lead
		tag(x)
	}
	return { segs: [text(OPENER), ...body], plain: false }
}

function plainOf(parts: readonly Part[]): Sentence {
	const segs: Seg[] = []
	parts.forEach((part, at) => {
		if (at > 0) segs.push(text("+"))
		segs.push({ t: "tag", at, text: part.name })
	})
	return { segs, plain: true }
}

/** A piece that stands right behind the one before it, without a space: a comma. */
export const glued = (seg: Seg) => seg.t === "text" && seg.text === ","

export const sentenceText = (sentence: Sentence) =>
	sentence.segs.map((seg) => (glued(seg) ? seg.text : ` ${seg.text}`)).join("").trim()

/** The longest tag of a sentence, in letters: a long one makes the headline a size smaller on a phone. */
export const longestTag = (sentence: Sentence) =>
	Math.max(0, ...sentence.segs.map((seg) => (seg.t === "tag" ? seg.text.length : 0)))

// ---------------------------------------------------------------------------------------------------------
// A tag as a choice in the menu: the words it would bring into the sentence

/** "with a" + "last-second rescue", "from" + "the 90s", "" + "cozy". A tag without a form shows its name. */
export function choiceWords(part: Part, media: Spark["media"] = "movie"): { lead: string; word: string } {
	const form = formOf(part, media)
	if (!form) return { lead: "", word: part.name }
	if (form.at === "tail") return { lead: form.lead, word: form.word }
	return { lead: "", word: form.word }
}

// ---------------------------------------------------------------------------------------------------------
// The name under the sentence

const bare = (s: string) =>
	s
		.toLowerCase()
		.replace(/[’']s\b/g, "")
		.replace(/[^a-z0-9& ]+/g, " ")
		.split(" ")
		.filter(Boolean)
		.map((word) => word.replace(/ies$/, "y").replace(/(?<=[a-z]{3})s$/, ""))

const SMALL = new Set([
	"a",
	"an",
	"the",
	"and",
	"of",
	"in",
	"from",
	"with",
	"about",
	"movy",
	"movie",
	"show",
	"sery",
	"serie",
	"that",
	"set",
	"based",
	"on",
	"told",
	"story",
	"big",
	"made",
	"for",
	"where",
	"their",
	"its",
	"own",
	"&",
])

/**
 * Whether a spark's name says something the sentence doesn't ("Sci-fi that bends your brain" does; "Dark British
 * dramas" only repeats the tags). Only such a name stands under the sentence, in front of the line.
 */
export function nameAdds(label: string, sentence: Sentence, parts: readonly Part[]): boolean {
	if (sentence.plain) return true
	const said = new Set([...bare(sentenceText(sentence)), ...parts.flatMap((part) => bare(part.name))])
	// "80s" for "the 80s", "1990s" for "the 90s".
	for (const part of parts) if (part.kind === "era") said.add(part.name.slice(2)).add(part.name)
	const fresh = bare(label).filter((word) => !SMALL.has(word) && !said.has(word))
	return fresh.length > 0
}

// ---------------------------------------------------------------------------------------------------------
// The words that flick past on a tag's reel

const PAST: Record<SparkPartKind, readonly string[]> = {
	mood: ["cozy", "dark", "funny", "trippy", "tense", "romantic", "scary", "quirky", "magical", "sad"],
	genre: ["comedy", "thriller", "sci-fi", "drama", "horror", "western", "mystery", "fantasy"],
	trope: ["final girl", "red herring", "cool car", "meet-cute", "found family", "love triangle", "time travel"],
	theme: ["money", "the mind", "politics", "the future", "sports", "real events"],
	style: ["slow-burn", "out of order", "the big screen", "stylized"],
	era: ["the 70s", "the 80s", "the 90s", "the 2000s", "the 2010s"],
	place: ["British", "Japanese", "French", "Korean", "Italian", "Spanish"],
}

/** Two other words of the tag's kind, the same for the same roll. */
export function pastWords(kind: SparkPartKind, word: string, salt: number): string[] {
	const pool = PAST[kind].filter((other) => other !== word)
	const from = Math.abs(salt * 7 + word.length * 3) % pool.length
	return [pool[from], pool[(from + 3) % pool.length]].filter((other, i, list) => list.indexOf(other) === i)
}
