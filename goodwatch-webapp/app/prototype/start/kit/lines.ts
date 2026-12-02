// PROTOTYPE (start page, round 3) - throwaway, never merge. Pure: no server code, no React.
// One human line for a blend nobody wrote a pitch for: the sentence the site already says about its most telling part
// (a trope's one-liner, a theme's, a genre's, a mood's), then one short tail for another part ("Played for laughs.",
// "The French take.", "Straight from the 80s."). The label and the tags name every part; the line only says what
// watching it feels like, so it never lists all three.
import type { SparkPartKind } from "./types"

export type LinePart = {
	kind: SparkPartKind
	/** The Browse slug: "cozy", "final-girl", "1980s", "japan", "science-fiction". */
	key: string
	name: string
	/** The site's own sentence about this part alone, when it has one. */
	sentence: string | null
	/** A place's adjective: "Japanese", "British". */
	adjective?: string | null
}

/** Which part's own sentence leads: the most telling first. */
const LEAD: readonly SparkPartKind[] = ["trope", "theme", "genre", "mood", "style", "era", "place"]
/** Which other part gets the tail. */
const TAIL: readonly SparkPartKind[] = ["mood", "style", "theme", "genre", "era", "place", "trope"]

const MOOD_TAILS: Record<string, readonly string[]> = {
	adventurous: ["And a long way from home.", "With somewhere new to get to."],
	cozy: ["The comfortable kind.", "Blanket recommended."],
	dark: ["And it goes to dark places.", "No comfort included."],
	deep: ["With questions that follow you home.", "It stays with you."],
	funny: ["Played for laughs.", "And it's funny, too."],
	"growing-up": ["Seen through young eyes.", "And someone comes of age along the way."],
	magical: ["With real wonder in it.", "And a little magic."],
	mysterious: ["And something doesn't add up.", "With a puzzle to chew on."],
	otherworldly: ["Somewhere far from this world.", "Nowhere near Earth as you know it."],
	quirky: ["Done the odd way.", "Stranger than it sounds."],
	romantic: ["With a love story at the heart of it.", "And two people you want to see together."],
	sad: ["Bring tissues.", "It will get you in the end."],
	scary: ["Keep a light on.", "Not one for a night alone."],
	tense: ["Good luck breathing.", "And it never lets up."],
	thrilling: ["Best with the volume up.", "Hold on to something."],
	trippy: ["And nothing is quite what it seems.", "You'll want to talk about it afterward."],
}

/** "In a comedy." / "The comedy version.": the genre as it reads after someone else's sentence. */
const GENRE_WORDS: Record<string, [one: string, version: string]> = {
	action: ["an action movie", "action"],
	adventure: ["an adventure", "adventure"],
	"action-adventure": ["an action adventure", "action"],
	animation: ["a cartoon", "animated"],
	comedy: ["a comedy", "comedy"],
	crime: ["a crime story", "crime"],
	documentary: ["a documentary", "documentary"],
	drama: ["a drama", "drama"],
	family: ["a family favorite", "family"],
	fantasy: ["a fantasy", "fantasy"],
	history: ["a period piece", "period"],
	horror: ["a horror story", "horror"],
	kids: ["a kids' show", "kids'"],
	music: ["a music movie", "musical"],
	mystery: ["a mystery", "mystery"],
	romance: ["a romance", "romance"],
	"science-fiction": ["a sci-fi story", "sci-fi"],
	"sci-fi-fantasy": ["a sci-fi or fantasy show", "sci-fi"],
	thriller: ["a thriller", "thriller"],
	war: ["a war story", "wartime"],
	"war-politics": ["a war and politics show", "wartime"],
	western: ["a western", "western"],
}

const THEME_TAILS: Record<string, readonly string[]> = {
	future: ["Set in the future.", "Tomorrow's version."],
	money: ["With money on the line.", "And somebody is getting rich."],
	politics: ["With power at stake.", "And politics gets in the way."],
	showbiz: ["Behind the curtain of show business.", "With the cameras rolling."],
	sports: ["With a big game coming.", "On the field and off it."],
	"the-mind": ["Mostly inside someone's head.", "And the mind plays tricks."],
	"true-stories": ["And it really happened.", "Based on a true story."],
	crime: ["With a crime in it.", "And somebody broke the law."],
	mystery: ["With a mystery to solve."],
	war: ["With a war on.", "In wartime."],
	history: ["A long time ago.", "With history all around."],
	family: ["And family is the whole point.", "With family in the middle of it."],
	fantasy: ["With magic in the air."],
	"growing-up": ["And somebody has to grow up fast."],
}

const STYLE_TAILS: Record<string, readonly string[]> = {
	"slow-burn": ["And it takes its time.", "In no hurry at all."],
	nonlinear: ["Told out of order.", "Pieced together out of order."],
	spectacle: ["On the biggest scale possible.", "Made for the biggest screen you have."],
	animated: ["All of it drawn.", "In animation."],
	stylized: ["With style to spare.", "Every frame dressed up."],
	documentary: ["And it's all real."],
	"fast-paced": ["At full speed.", "And it never slows down."],
	talky: ["With a lot of good talk."],
	music: ["With the music up front."],
	graphic: ["And it doesn't look away."],
}

const ERA_TAILS: Record<string, readonly string[]> = {
	"1940s": ["In black and white, mostly.", "With shadows everywhere."],
	"1950s": ["In big 50s color.", "Widescreen and proud of it."],
	"1960s": ["The 60s way, rules optional.", "From when the old rules broke."],
	"1970s": ["With that 70s grit.", "From when directors ran the show."],
	"1980s": ["With synths and big hair.", "Neon included."],
	"1990s": ["Very 90s, in the best way.", "Before everyone had a phone."],
	"2000s": ["Flip phones included.", "From the DVD years."],
	"2010s": ["Recent enough to still feel new.", "From the streaming years."],
	"2020s": ["New enough that you may have missed it.", "Hot off the last few years."],
}

/** A small stable hash, so the same blend always gets the same wording. */
function pick<T>(options: readonly T[], salt: string): T {
	let h = 2166136261
	for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 16777619)
	return options[(h >>> 0) % options.length]
}

const short = (decade: string) => (/^(19|20)\d0s$/.test(decade) ? decade.slice(2) : decade)

function tailOf(part: LinePart, salt: string): string | null {
	switch (part.kind) {
		case "mood":
			return MOOD_TAILS[part.key] ? pick(MOOD_TAILS[part.key], salt) : null
		case "theme":
			return THEME_TAILS[part.key] ? pick(THEME_TAILS[part.key], salt) : null
		case "style":
			return STYLE_TAILS[part.key] ? pick(STYLE_TAILS[part.key], salt) : null
		case "genre": {
			const words = GENRE_WORDS[part.key]
			if (!words) return null
			return pick([`In ${words[0]}.`, `The ${words[1]} version.`], salt)
		}
		case "era":
			return pick(ERA_TAILS[part.key] ?? [`Straight from the ${short(part.name)}.`], salt)
		case "place":
			return part.adjective
				? pick([`The ${part.adjective} take.`, `${part.adjective} style.`], salt)
				: `From ${part.name}.`
		default:
			return null
	}
}

const rank = (order: readonly SparkPartKind[], kind: SparkPartKind) => {
	const at = order.indexOf(kind)
	return at < 0 ? order.length : at
}

const sentenceOf = (text: string) => {
	const trimmed = text.trim()
	return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

/** A sentence's opening words, bare, to notice a label that already says them. */
const opening = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9 ]/g, "")
		.split(" ")
		.filter(Boolean)
		.slice(0, 4)
		.join(" ")

/**
 * The line of a blend of two or three parts (one part: its own sentence). Never empty: the lead part's sentence, then
 * one tail for another part; a blend whose parts have no words of their own gets a plain sentence of their names.
 * `label` is the spark's name: a sentence that only repeats it ("...where they fight like they're in love" / "They
 * fight like they're in love.") doesn't lead.
 */
export function composeLine(parts: readonly LinePart[], salt = "", label = ""): string {
	const key = salt || parts.map((p) => `${p.kind}:${p.key}`).join("|")
	const named = label.toLowerCase().replace(/[^a-z0-9 ]/g, "")
	const fresh = (p: LinePart) => !!p.sentence && !(named && named.includes(opening(p.sentence)))
	const byLead = [...parts].sort((a, b) => rank(LEAD, a.kind) - rank(LEAD, b.kind))
	const lead = byLead.find(fresh) ?? byLead.find((p) => p.sentence) ?? null
	const others = parts
		.filter((p) => p !== lead)
		.sort((a, b) => rank(TAIL, a.kind) - rank(TAIL, b.kind))
	let tail: string | null = null
	for (const part of others) {
		tail = tailOf(part, key)
		if (tail) break
	}
	if (lead?.sentence && tail) return `${sentenceOf(lead.sentence)} ${tail}`
	if (lead?.sentence) return sentenceOf(lead.sentence)
	if (tail) return tail
	const names = parts.map((p) => p.name)
	return names.length > 1
		? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}, in the same sitting.`
		: `${names[0] ?? "Something"}, and plenty of it.`
}

/** Browse's blend names, where they don't read well as a spark's label. */
const LABEL_FIXES: readonly [RegExp, string][] = [
	[/\babout future\b/, "about the future"],
	[/\babout true stories\b/, "based on true stories"],
	[/\babout showbiz\b/, "about show business"],
	[/\bset after the end(?! of)/, "set after the end of the world"],
	[/\bwith true companions\b/, "with a found family"],
	[/\bHistory movies\b/, "Historical movies"],
	[/\bhistory movies\b/, "historical movies"],
]

export function tidyLabel(label: string): string {
	let out = label
	for (const [pattern, replacement] of LABEL_FIXES) out = out.replace(pattern, replacement)
	return out
}
