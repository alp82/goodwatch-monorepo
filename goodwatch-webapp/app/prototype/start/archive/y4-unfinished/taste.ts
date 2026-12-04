// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y4 (variant y's read, kept: its rules, its wording,
// its hued words): what the loved titles share, in human words. Pure (no React, no reads, no imports), so the rules can be run and read on their own.
//
// The facts are the title snapshot's own (routes/prototype.start-y-taste.ts): a title's fingerprint scores, 0 to 10,
// how far each stands from the average well-known title (z), and the moods, themes, styles and genres it belongs to.
// Honest by construction, on variant q's idea (pairs.ts `learnedFrom`), a step stricter:
// - a title HAS a quality when it scores 7 of 10 or more on it itself. Where most well-known titles score high anyway
//   the bar is 8 or 9 (`from`): it stands where at most three in ten of 900 rolled titles pass it, so "tense" or "a
//   strong visual style" is only said of titles that stand out for it (measured 2026-12-03, five deals);
// - the loved titles SHARE a quality when every one of them has it, and together they stand clearly above the average
//   title on it;
// - what only some of them share is said of exactly those ("Two of your three are ...", "You mostly go for ..." for
//   all but one of four or five): every quality in one sentence is had by the same titles. When nothing is shared the
//   read says so;
// - a quality is only ever said in the words of the table below. A score without a natural phrase is left out, and
//   nothing is said that the scores don't show.

export type Fact = { raw: number[]; z: number[]; tags: string[] }
export type Facts = { traits: string[]; titles: Record<string, Fact> }

/** Where a quality stands in the sentence: before "stories", or after it as "set in", "about", "with". */
export type Role = "adj" | "set" | "about" | "with"
export type Quality = {
	role: Role
	/** As the sentence says it: "dark", (about) "money and class", (set in) "the past", (with) "a sense of wonder". */
	words: string
	/** As a pick's line says it, when the sentence's words need their preposition: "wonder". */
	short?: string
	/** Qualities of one family say nearly the same: the read takes the most telling one. */
	family?: string
	/** The score a title has it from, where 7 is what most well-known titles reach anyway. */
	from?: number
}

/**
 * The fingerprint's labels as a film lover would say them. Left out on purpose: Pop Culture and Music Centrality (no
 * natural phrase that says what the score measures) and Nostalgia (the score says a title is fondly remembered, which
 * "nostalgic stories" would misreport).
 */
export const QUALITIES: Record<string, Quality> = {
	adrenaline: { role: "adj", words: "high-adrenaline", family: "rush", from: 8 },
	tension: { role: "adj", words: "tense", from: 9 },
	scare: { role: "adj", words: "scary", family: "fear" },
	violence: { role: "adj", words: "violent", from: 8 },
	romance: { role: "adj", words: "romantic" },
	eroticism: { role: "adj", words: "steamy" },
	wholesome: { role: "adj", words: "warm-hearted", family: "warm" },
	wonder: { role: "with", words: "a sense of wonder", short: "wonder", from: 8 },
	pathos: { role: "adj", words: "moving", family: "sad", from: 8 },
	melancholy: { role: "adj", words: "bittersweet", family: "sad", from: 8 },
	uncanny: { role: "adj", words: "eerie", family: "fear" },
	catharsis: { role: "with", words: "a big emotional payoff", short: "emotional payoff", from: 8 },
	// The six kinds of humor share a family: the one the loved titles have most of is the one said.
	humor: { role: "adj", words: "funny", family: "humor" },
	situational_comedy: { role: "adj", words: "funny", family: "humor" },
	wit_wordplay: { role: "adj", words: "witty", family: "humor" },
	physical_comedy: { role: "with", words: "slapstick", family: "humor" },
	cringe_humor: { role: "with", words: "cringe comedy", family: "humor" },
	absurdist_humor: { role: "adj", words: "absurdly funny", family: "humor" },
	satire_parody: { role: "adj", words: "satirical", family: "humor" },
	dark_humor: { role: "adj", words: "darkly funny", family: "humor" },
	fantasy: { role: "adj", words: "fantastical", short: "fantasy" },
	futuristic: { role: "adj", words: "futuristic" },
	historical: { role: "set", words: "the past" },
	contemporary_realism: { role: "adj", words: "true-to-life", from: 8 },
	crime: { role: "about", words: "crime" },
	mystery: { role: "with", words: "a mystery to solve", short: "mystery" },
	warfare: { role: "about", words: "war" },
	political: { role: "about", words: "politics" },
	sports: { role: "about", words: "sports" },
	biographical: { role: "about", words: "real people" },
	coming_of_age: { role: "about", words: "growing up", from: 8 },
	family_dynamics: { role: "about", words: "family", from: 9 },
	psychological: { role: "adj", words: "psychological", from: 9 },
	showbiz: { role: "about", words: "show business" },
	gaming: { role: "about", words: "games" },
	social_commentary: { role: "with", words: "something to say about society", short: "society", from: 8 },
	class_and_capitalism: { role: "about", words: "money and class" },
	technology_and_humanity: { role: "about", words: "people versus technology" },
	spiritual: { role: "about", words: "faith and meaning" },
	slow_burn: { role: "adj", words: "slow-burning", from: 8 },
	fast_pace: { role: "adj", words: "fast-moving", family: "rush", from: 8 },
	complexity: { role: "adj", words: "layered", from: 8 },
	hopefulness: { role: "adj", words: "hopeful", family: "warm", from: 8 },
	bleakness: { role: "adj", words: "dark", from: 8 },
	ambiguity: { role: "adj", words: "open-ended" },
	surrealism: { role: "adj", words: "dreamlike", family: "strange" },
	eccentricity: { role: "adj", words: "offbeat" },
	philosophical: { role: "about", words: "the big questions", short: "big questions" },
	spectacle: { role: "with", words: "big spectacle", short: "spectacle", from: 8 },
	visual_stylization: { role: "with", words: "a strong visual style", short: "visual style", from: 9 },
	psychedelic: { role: "adj", words: "trippy", family: "strange" },
	grotesque: { role: "adj", words: "macabre" },
	camp_and_irony: { role: "adj", words: "tongue-in-cheek" },
}

/** The kinds of humor behind the plain "funny" (dark humor is its own thing). */
const HUMOR = ["situational_comedy", "wit_wordplay", "physical_comedy", "cringe_humor", "absurdist_humor", "satire_parody"]

/** A title has a quality from this score, unless the table says more. */
const HAS = 7
/** Together the loved titles stand at least this far above the average title on a quality they share. */
const TELLING = 0.8
/** The read names this many qualities at most, and this many after "stories". */
const SAID = 3
const TAILS = 2

type Scores = { raw: number; z: number }

/**
 * A title's score on a quality. "humor" is its strongest kind of humor, and only counts for a title the site itself
 * files under comedy (the mood Funny, or the genre): one witty character doesn't make a story funny.
 */
export function scoreOf(facts: Facts, fact: Fact, key: string): Scores {
	if (key === "humor") {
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

export const hasQuality = (facts: Facts, fact: Fact, key: string) =>
	scoreOf(facts, fact, key).raw >= (QUALITIES[key]?.from ?? HAS)

/** How widely the qualities are shared: by every loved title, by some of them, or (nothing shared) by none. */
export type Reach = "all" | "most" | "none"

export type Learned = {
	/** How many loved titles the facts know. */
	count: number
	reach: Reach
	/** How many of them have every quality named (`count` for "all"). */
	among: number
	/** The qualities, the most telling first (up to three). */
	keys: string[]
}

const NOTHING: Learned = { count: 0, reach: "none", among: 0, keys: [] }

/** Up to three qualities out of the ranked ones: one per family, at most two after "stories". */
function choose(ranked: readonly string[]): string[] {
	const out: string[] = []
	const families = new Set<string>()
	let tails = 0
	for (const key of ranked) {
		const quality = QUALITIES[key]
		if (!quality) continue
		const family = quality.family ?? key
		if (families.has(family)) continue
		if (quality.role !== "adj" && tails >= TAILS) continue
		families.add(family)
		if (quality.role !== "adj") tails++
		out.push(key)
		if (out.length >= SAID) break
	}
	return out
}

/** What every title of a group has, the most telling first, and how telling it is in all. */
function sharedBy_(facts: Facts, group: readonly Fact[]): { keys: string[]; weight: number } {
	const telling = Object.keys(QUALITIES)
		.flatMap((key) => {
			if (!group.every((fact) => hasQuality(facts, fact, key))) return []
			const z = group.reduce((sum, fact) => sum + scoreOf(facts, fact, key).z, 0) / group.length
			return z >= TELLING ? [{ key, z }] : []
		})
		// The plain "funny" stands behind a kind of humor the titles share.
		.sort((a, b) => (a.key === "humor" ? 1 : 0) - (b.key === "humor" ? 1 : 0) || b.z - a.z)
	const keys = choose(telling.map((entry) => entry.key))
	return { keys, weight: telling.filter((entry) => keys.includes(entry.key)).reduce((sum, entry) => sum + entry.z, 0) }
}

/** The group of `size` titles that shares the most (the most qualities, then the most telling ones). */
function bestGroup(facts: Facts, rows: readonly Fact[], size: number): string[] {
	let best: string[] = []
	let bestWeight = 0
	const group: Fact[] = []
	const walk = (from: number) => {
		if (group.length === size) {
			const shared = sharedBy_(facts, group)
			if (shared.keys.length > best.length || (shared.keys.length === best.length && shared.weight > bestWeight)) {
				best = shared.keys
				bestWeight = shared.weight
			}
			return
		}
		for (let i = from; i < rows.length; i++) {
			group.push(rows[i])
			walk(i + 1)
			group.pop()
		}
	}
	walk(0)
	return best
}

/**
 * What the loved titles share. Every quality named is had by every one of them, or (`reach: "most"`) by the same
 * `among` of them: two of three, or all but one, then three, of four or five. A quality fewer share is never said.
 */
export function learn(facts: Facts, loved: readonly string[]): Learned {
	const rows = loved.flatMap((key) => facts.titles[key] ?? [])
	const n = rows.length
	if (!n) return NOTHING
	const all = sharedBy_(facts, rows).keys
	if (all.length) return { count: n, reach: "all", among: n, keys: all }
	for (let size = n - 1; size >= Math.max(2, Math.ceil(n * 0.6)); size--) {
		const some = bestGroup(facts, rows, size)
		if (some.length) return { count: n, reach: "most", among: size, keys: some }
	}
	return { count: n, reach: "none", among: 0, keys: [] }
}

// ---------------------------------------------------------------------------------------------------------
// The read, as words

/** A piece of the sentence: plain words, or a quality's words (hued by its key). */
export type Piece = { text: string; key?: string }

const NUMBER = ["no", "one", "two", "three", "four", "five", "six"]
const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/** "dark, funny stories about money and class", as pieces. `one`: "a dark, funny story ...". */
export function phrase(keys: readonly string[], one: boolean): Piece[] {
	const of = (role: Role) => keys.filter((key) => QUALITIES[key]?.role === role)
	const dark = keys.includes("bleakness")
	// "dark, funny": the dark before the laugh it colors.
	const adjs = inOrder(keys).filter((key) => QUALITIES[key]?.role === "adj")
	// "dark, darkly funny" says dark twice.
	const word = (key: string) => (key === "dark_humor" && dark ? "funny" : QUALITIES[key].words)
	const out: Piece[] = []
	if (one) out.push({ text: /^[aeiou]/.test(adjs.length ? word(adjs[0]) : "story") ? "an " : "a " })
	adjs.forEach((key, i) => {
		if (i) out.push({ text: ", " })
		out.push({ text: word(key), key })
	})
	out.push({ text: `${adjs.length ? " " : ""}${one ? "story" : "stories"}` })
	let tails = 0
	for (const [role, lead] of [
		["set", "set in "],
		["about", "about "],
		["with", "with "],
	] as const) {
		const group = of(role)
		if (!group.length) continue
		out.push({ text: `${tails++ ? "," : ""} ${lead}` })
		// "about sports, money and class": a second "and" would read as a stumble.
		const joint = group.some((key) => word(key).includes(" and ")) ? ", " : " and "
		group.forEach((key, i) => {
			if (i) out.push({ text: joint })
			out.push({ text: word(key), key })
		})
	}
	return out
}

/** The read under "Your taste so far". Empty for nothing loved (the panel has its own first line). */
export function readOf(learned: Learned): Piece[] {
	const n = learned.count
	if (!n) return []
	const count = NUMBER[n] ?? String(n)
	// One title the scores say nothing telling about: its recommendations still come, close to it.
	if (learned.reach === "none" && n === 1) return [{ text: "One title in. Love another and a taste starts to show." }]
	if (learned.reach === "none")
		return [
			{
				text:
					n === 2
						? "Two in, and they have little in common so far. Each brings its own recommendations."
						: n === 3
							? "Three in, and no two alike so far. Each brings its own recommendations."
							: `${cap(count)} in, all quite different. Each brings its own recommendations.`,
			},
		]
	if (n === 1) return [{ text: "One title in. So far: " }, ...phrase(learned.keys, true), { text: "." }]
	if (n === 2) return [{ text: "Two in. Both are " }, ...phrase(learned.keys, false), { text: "." }]
	if (learned.reach === "all") return [{ text: "You go for " }, ...phrase(learned.keys, false), { text: "." }]
	// All but one of four or five is a leaning; fewer is said as the count it is.
	if (n >= 4 && learned.among === n - 1)
		return [{ text: "You mostly go for " }, ...phrase(learned.keys, false), { text: "." }]
	return [
		{ text: `${cap(NUMBER[learned.among])} of your ${count} are ` },
		...phrase(learned.keys, false),
		{ text: "." },
	]
}

export const textOf = (pieces: readonly Piece[]) => pieces.map((piece) => piece.text).join("")

/** The loved titles that have every quality the read names (all of them, unless the read is of some). */
export function withinRead(facts: Facts, loved: readonly string[], learned: Learned): Set<string> {
	return new Set(
		loved.filter((key) => {
			const fact = facts.titles[key]
			return !!fact && learned.keys.every((quality) => hasQuality(facts, fact, quality))
		}),
	)
}

/**
 * The small line under the read with one loved title: what comes next. Round 6: no line that names titles (which
 * of the loved ones a "Two of your three" means shows on the small posters themselves, Panel.tsx).
 */
export function asideOf(learned: Learned): string | null {
	return learned.keys.length && learned.count === 1 ? "Love another and the read sharpens." : null
}

/** What a recommendation's line calls a quality: "dark", "money and class", "wonder". */
export const shortOf = (key: string, among: readonly string[] = []) =>
	key === "dark_humor" && among.includes("bleakness") ? "funny" : (QUALITIES[key]?.short ?? QUALITIES[key]?.words ?? key)

/** The qualities in the order the sentence says them: before "stories" (the dark first), then set in, about, with. */
export function inOrder(keys: readonly string[]): string[] {
	const of = (role: Role) => keys.filter((key) => QUALITIES[key]?.role === role)
	const dark = keys.includes("bleakness")
	return [
		...of("adj").sort((a, b) => (dark ? Number(b === "bleakness") - Number(a === "bleakness") : 0)),
		...of("set"),
		...of("about"),
		...of("with"),
	]
}

/** The learned qualities a title has itself, in the read's order. */
export function sharedBy(facts: Facts, key: string, learned: Learned): string[] {
	const fact = facts.titles[key]
	return fact ? inOrder(learned.keys).filter((quality) => hasQuality(facts, fact, quality)) : []
}

/**
 * Round 6, one loved title: what a recommendation shares with it. The read names that title's three most telling
 * qualities, and nearly every close title has all three, so five lines said the same. Here the line is the
 * recommendation's own: of everything the loved title has, the (up to three) qualities this title stands out for
 * most itself. The read's own words (`said`) count a little more, and among a family's ways to say it (the kinds of
 * humor) the read's stands; so a card still answers the sentence, in its colors. Only qualities both titles have.
 */
export function sharedWithOne(facts: Facts, key: string, lovedKey: string, said: readonly string[]): string[] {
	const fact = facts.titles[key]
	const loved = facts.titles[lovedKey]
	if (!fact || !loved) return []
	const both = Object.keys(QUALITIES).filter(
		(quality) => hasQuality(facts, loved, quality) && hasQuality(facts, fact, quality),
	)
	const saidFamilies = new Set(both.filter((quality) => said.includes(quality)).map((quality) => QUALITIES[quality].family ?? quality))
	const ranked = both
		.filter((quality) => said.includes(quality) || !saidFamilies.has(QUALITIES[quality].family ?? quality))
		.map((quality) => ({ quality, weight: scoreOf(facts, fact, quality).z + (said.includes(quality) ? SAID_FIRST : 0) }))
		.sort((a, b) => (a.quality === "humor" ? 1 : 0) - (b.quality === "humor" ? 1 : 0) || b.weight - a.weight)
	return inOrder(choose(ranked.map((entry) => entry.quality)))
}
/** How much more one of the read's own words counts on a card, in standard deviations. */
const SAID_FIRST = 0.6
