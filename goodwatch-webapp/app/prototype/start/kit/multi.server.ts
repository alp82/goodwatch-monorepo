// PROTOTYPE (start page, round 3) - throwaway, never merge.
// The two-or-three-part deal and the tag choices (README.md, "Round 3").
//
// Owner, round 3: every spark shows two or three tags, never one, and any tag can be changed by hand. So this module
// keeps a second pool beside sparks.server.ts's: the first pool's mixes (Browse's curated blends and the hand-written
// ones, with their pitches), plus several hundred free blends of the same vocabulary (a mood with a trope, a genre
// from a decade, a theme from a country, three-part mixes...). A free blend is in when its Browse page has enough
// well-known titles (variant g's reels found them this way: a pool spark first, else a blend with enough titles most
// people have heard of). Each gets Browse's own name for the blend and a line composed from what the site already
// says about its parts (lines.ts).
//
// Counting is done here, on the single parts' row lists (rows.server.ts `rowsOf`, one cached list per part), so the
// thousands of combinations tried never pass through Browse's blend cache. A blend that is dealt or chosen is then
// read the usual way (sparks.server.ts `entryOf` and `fill`), which counts it again with Browse's own code.
import {
	type Family,
	type Ingredient,
	type Kind,
	browsePath,
	place,
	sortParts,
} from "~/domain/browse/address"
import { copyFor } from "~/domain/browse/copy-lookup"
import { demonym } from "~/domain/browse/words"
import { breathe } from "~/server/browse/breathe"
import { base, released, rowsOf, valueOf, votesOf } from "~/server/browse/rows.server"
import { ensureTropes } from "~/server/browse/tropes.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { type LinePart, composeLine, tidyLabel } from "./lines"
import {
	type Atlases,
	type Entry,
	LEAD,
	PART_KIND,
	PLACES,
	SKIP_GENRES,
	SKIP_STYLES,
	SKIP_THEMES,
	TIERS,
	entryOf,
	fill,
	parseSparkId,
	partOf,
	personalEntries,
	readyPool,
	registerMultiDealer,
	seeded,
	shuffled,
	sparkId,
	sparkOf,
	tropeSeeds,
} from "./sparks.server"
import type { Spark, SparkPart, SparkPartKind, TagChoice, TagChoicesResponse } from "./types"

/** How long a request waits for this pool on a cold process. */
const BUDGET_MS = 1500
/** A dealt free blend of two parts needs this many released well-known titles, this many most people have heard of. */
const PAIR_TITLES = 24
const PAIR_KNOWN = 10
/** A dealt free blend of three parts. */
const TRIPLE_TITLES = 20
const TRIPLE_KNOWN = 8
/** A blend a visitor reaches by changing a tag (variant g's floor, a little higher). */
const CHOICE_TITLES = 20
const CHOICE_KNOWN = 6
/** Every dealt spark shows at least this many titles. */
const MIN_SHOWN = 12
/** A spark without a colored part (a genre from a decade) still gets an accent: the site's amber. */
const PLAIN_HUE = "#fbbf24"
const FILL_AT_ONCE = 4

type Media = "movie" | "show"

// ---------------------------------------------------------------------------------------------------------
// Counting a blend on its parts' row lists

type Part = { rows: number[]; set: Set<number> | null }
const partRows = new Map<string, Part>()
const measured = new Map<string, { titles: number; known: number }>()
let measuredFor = ""

function partOfRows(atlases: Atlases, media: Kind, p: Ingredient): Part | null {
	const b = base(media)
	if (!b) return null
	const id = `${b.snap.version}|${media}|${p.family}:${p.slug}`
	let part = partRows.get(id)
	if (!part) {
		part = { rows: rowsOf(b, atlases[media].catalog, [p], "us"), set: null }
		if (partRows.size > 2000) partRows.clear()
		partRows.set(id, part)
	}
	return part
}

/** The parts under the kind's own slugs, in Browse's order; null when the kind doesn't know one or two are the same. */
function canonical(atlases: Atlases, media: Kind, parts: readonly Ingredient[]): Ingredient[] | null {
	const out: Ingredient[] = []
	for (const p of parts) {
		const value = valueOf(atlases[media].catalog, p)
		if (!value || !PART_KIND[p.family]) return null
		out.push({ family: p.family, slug: value.slug })
	}
	const sorted = sortParts(out)
	return sorted.length === parts.length ? sorted : null
}

/** How many released well-known titles have every part, and how many of them most people have heard of. */
function measure(atlases: Atlases, media: Kind, parts: Ingredient[]): { titles: number; known: number } {
	const b = base(media)
	if (!b) return { titles: 0, known: 0 }
	const version = `${b.snap.version}|${b.today}`
	if (measuredFor !== version) {
		measured.clear()
		measuredFor = version
	}
	const id = sparkId(media, parts)
	const hit = measured.get(id)
	if (hit) return hit
	const lists = parts.map((p) => partOfRows(atlases, media, p))
	let titles = 0
	let known = 0
	if (lists.every((l): l is Part => !!l)) {
		lists.sort((x, y) => x.rows.length - y.rows.length)
		const [first, ...others] = lists
		for (const other of others) other.set ??= new Set(other.rows)
		const [heard] = TIERS[media]
		for (const r of first.rows) {
			if (!released(b, r)) continue
			let all = true
			for (const other of others)
				if (!(other.set as Set<number>).has(r)) {
					all = false
					break
				}
			if (!all) continue
			titles++
			if (votesOf(b, r) >= heard) known++
		}
	}
	const out = { titles, known }
	if (measured.size > 200_000) measured.clear()
	measured.set(id, out)
	return out
}

// ---------------------------------------------------------------------------------------------------------
// The words

type Vocabulary = Record<"mood" | "genre" | "theme" | "style" | "decade" | "country" | "trope", string[]>

function vocabularyOf(atlases: Atlases, media: Kind): Vocabulary {
	const atlas = atlases[media]
	const firstDecade = media === "show" ? 1960 : 1940
	return {
		mood: atlas.catalog.mood.map((v) => v.slug),
		genre: atlas.catalog.genre.filter((v) => !SKIP_GENRES.has(v.slug)).map((v) => v.slug),
		theme: atlas.catalog.theme.filter((v) => !SKIP_THEMES.has(v.slug)).map((v) => v.slug),
		style: atlas.catalog.style.filter((v) => !SKIP_STYLES.has(v.slug)).map((v) => v.slug),
		decade: atlas.catalog.decade.filter((v) => Number(v.id) >= firstDecade).map((v) => v.slug),
		country: atlas
			.members("country")
			.filter((ref) => ref.code && PLACES.has(ref.code) && demonym(ref.code))
			.map((ref) => ref.slug),
		trope: tropeSeeds()
			.filter((seed) => seed.parts.length === 1)
			.map((seed) => seed.parts[0].slug),
	}
}

/**
 * The tropes a free blend is dealt with: the ones whose name says itself in a sentence ("with a final girl", "set in
 * a haunted house"). The rest ("with a brick joke", "with a Chekhov's Gunman") read like a catalog when nobody wrote
 * the label; they stay as the first pool's own sparks and as tags a visitor can choose.
 */
const FREE_TROPES = new Set([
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

/** Pairs that say the same thing twice ("Funny comedies"). */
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
	].flatMap((pair) => {
		const [a, b] = pair.split("+")
		return [`${a}+${b}`, `${b}+${a}`]
	}),
)
const token = (p: Ingredient) => `${p.family}:${p.slug}`
const sayTwice = (parts: readonly Ingredient[]) =>
	parts.some((a, i) => parts.some((b, j) => i < j && SAME_THING.has(`${token(a)}+${token(b)}`))) ||
	// Browse says both after the noun: "Shows about growing up about the mind".
	(parts.some((p) => p.family === "mood" && p.slug === "growing-up") && parts.some((p) => p.family === "theme"))

/**
 * What a deal takes turns through: the mixes somebody wrote a pitch for, then the free blends by what marks them.
 * A deal of 16 goes through all of them at least twice.
 */
type Turn = "hand" | "trope" | "feel" | "theme" | "era" | "place" | "three"
const TURNS: readonly Turn[] = [
	"hand",
	"feel",
	"trope",
	"hand",
	"three",
	"place",
	"hand",
	"theme",
	"trope",
	"hand",
	"era",
	"three",
	"hand",
	"feel",
]
const ALL_TURNS: readonly Turn[] = ["hand", "trope", "feel", "theme", "era", "place", "three"]

function turnOf(parts: readonly Ingredient[]): Turn {
	if (parts.length > 2) return "three"
	const has = (family: Family) => parts.some((p) => p.family === family)
	if (has("trope")) return "trope"
	if (has("country")) return "place"
	if (has("decade")) return "era"
	if (has("theme") || has("style")) return "theme"
	return "feel"
}

/** The free pairs and triples tried, with how many of each a kind's pool takes at most. */
const PATTERNS: readonly { families: Family[]; movie: number; show: number }[] = [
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

type Candidate = { media: Media; parts: Ingredient[]; id: string }

/** Every combination of one word per family (the same family twice: two different words, once). */
function* combinations(vocabulary: Vocabulary, families: readonly Family[]): Generator<Ingredient[]> {
	const lists = families.map((family) =>
		(vocabulary[family as keyof Vocabulary] ?? []).map((slug) => ({ family, slug })),
	)
	const walk = function* (at: number, picked: Ingredient[]): Generator<Ingredient[]> {
		if (at === lists.length) {
			yield picked
			return
		}
		for (const next of lists[at]) {
			const twin = picked.find((p) => p.family === next.family)
			if (twin && twin.slug >= next.slug) continue
			yield* walk(at + 1, [...picked, next])
		}
	}
	yield* walk(0, [])
}

/**
 * The free blends of a kind that are worth dealing: per pattern, a seeded sample of the valid ones in which no word
 * takes over (each word gets its share of the pattern's places).
 */
async function candidatesOf(
	atlases: Atlases,
	media: Media,
	taken: ReadonlySet<string>,
	seedText: string,
): Promise<Candidate[]> {
	const vocabulary = vocabularyOf(atlases, media)
	vocabulary.trope = vocabulary.trope.filter((slug) => FREE_TROPES.has(slug))
	const out: Candidate[] = []
	const ids = new Set<string>()
	for (const pattern of PATTERNS) {
		const quota = pattern[media]
		if (!quota) continue
		const three = pattern.families.length > 2
		const valid: Candidate[] = []
		for (const picked of combinations(vocabulary, pattern.families)) {
			await breathe()
			if (sayTwice(picked)) continue
			const parts = canonical(atlases, media, picked)
			if (!parts) continue
			// A spark needs a colored part: the room is lit by it.
			if (!parts.some((p) => atlases[media].ref(p).hue)) continue
			const id = sparkId(media, parts)
			if (taken.has(id) || ids.has(id)) continue
			const { titles, known } = measure(atlases, media, parts)
			if (titles < (three ? TRIPLE_TITLES : PAIR_TITLES) || known < (three ? TRIPLE_KNOWN : PAIR_KNOWN))
				continue
			valid.push({ media, parts, id })
		}
		// Each word at most its share of the places, so sixteen moods all show up instead of the biggest three.
		const words = new Map<string, number>()
		for (const c of valid) for (const p of c.parts) words.set(token(p), 0)
		const perFamily = new Map<Family, number>()
		for (const word of words.keys()) {
			const family = word.slice(0, word.indexOf(":")) as Family
			perFamily.set(family, (perFamily.get(family) ?? 0) + 1)
		}
		const share = (p: Ingredient) => Math.ceil(quota / Math.max(1, perFamily.get(p.family) ?? 1)) + 1
		let picked = 0
		for (const c of shuffled(valid, seeded(`${seedText}|${media}|${pattern.families.join("+")}`))) {
			if (picked >= quota) break
			if (c.parts.some((p) => (words.get(token(p)) ?? 0) >= share(p))) continue
			for (const p of c.parts) words.set(token(p), (words.get(token(p)) ?? 0) + 1)
			ids.add(c.id)
			out.push(c)
			picked++
		}
	}
	return out
}

// ---------------------------------------------------------------------------------------------------------
// Names and lines

function linePartsOf(atlases: Atlases, media: Kind, ingredients: readonly Ingredient[]): LinePart[] {
	const atlas = atlases[media]
	return ingredients.flatMap((p): LinePart[] => {
		const part = partOf(atlas, p)
		if (!part) return []
		const ref = atlas.ref(p)
		// A kind's own words first ("Sitcoms, sketches..." for shows), then the movies' (both kinds together have none).
		const said = (kind: Kind) =>
			p.family === "country"
				? copyFor(kind, "country", ref.code?.toLowerCase() ?? "")?.short
				: copyFor(kind, p.family, p.slug)?.short
		const sentence =
			p.family === "trope" ? part.description : (said(media) ?? said("movie") ?? part.description)
		return [
			{
				kind: part.kind,
				key: part.key,
				name: part.name,
				sentence: sentence ?? null,
				adjective: p.family === "country" ? demonym(ref.code) : null,
			},
		]
	})
}

/** "70s" for the last century's decades, "2010s" for this one's. */
const shortDecade = (label: string) => (/^19\d0s$/.test(label) ? label.slice(2) : label)

/**
 * Browse's name for the blend, tidied for a spark's label. A trope's phrase with a decade behind it reads wrong
 * ("Movies where someone misses the point from the 1970s"), so the decade goes in front: "70s movies where...".
 */
function nameOf(atlases: Atlases, media: Kind, sorted: Ingredient[]): string {
	const atlas = atlases[media]
	let label = tidyLabel(atlas.name(sorted))
	const decade = sorted.find((p) => p.family === "decade")
	if (decade && sorted.some((p) => p.family === "trope")) {
		const said = atlas.ref(decade).label
		const behind = ` from the ${said}`
		if (label.endsWith(behind)) {
			const rest = label.slice(0, -behind.length)
			const country = sorted.find((p) => p.family === "country")
			const adjective = country ? demonym(atlas.ref(country).code) : null
			const proper = !!adjective && rest.startsWith(adjective)
			label = `${shortDecade(said)} ${proper ? rest : rest.charAt(0).toLowerCase() + rest.slice(1)}`
		}
	}
	return label
}

/** A spark as the two-or-three-part deal shows it: never without a line or a hue. */
function dressed(atlases: Atlases, entry: Entry, named: boolean): Entry {
	if (entry.line && entry.hue && named) return entry
	const label = named ? entry.label : nameOf(atlases, entry.media, entry.ingredients)
	return {
		...entry,
		label,
		line: entry.line ?? composeLine(linePartsOf(atlases, entry.media, entry.ingredients), entry.id, label),
		hue: entry.hue ?? PLAIN_HUE,
	}
}

// ---------------------------------------------------------------------------------------------------------
// The pool

interface MultiPool {
	key: string
	atlases: Atlases
	entries: Entry[]
	byId: Map<string, Entry>
	turns: Map<string, Turn>
	complete: boolean
}

let pool: MultiPool | null = null
let building: { key: string; done: Promise<void> } | null = null

const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))

async function build(key: string): Promise<void> {
	const started = performance.now()
	// The first pool, whole: its mixes are this pool's hand-written part.
	let first = await readyPool(60_000)
	for (let tries = 0; first && !first.complete && tries < 6; tries++) first = await readyPool(20_000)
	if (!first) return
	const atlases = first.atlases
	const next: MultiPool = {
		key,
		atlases,
		entries: [],
		byId: new Map(),
		turns: new Map(),
		complete: false,
	}
	for (const entry of first.entries) {
		if (entry.parts.length < 2 || entry.parts.length > 3) continue
		const shown = dressed(atlases, entry, true)
		next.entries.push(shown)
		next.byId.set(shown.id, shown)
		next.turns.set(shown.id, "hand")
	}
	// The pool of the day before keeps dealing until this one has its hand-written part.
	pool = next
	await ensureTropes()
	const version = String(getTitleSnapshot()?.version ?? "")
	const taken = new Set(first.entries.map((e) => e.id))
	const candidates = shuffled(
		[
			...(await candidatesOf(atlases, "movie", taken, version)),
			...(await candidatesOf(atlases, "show", taken, version)),
		],
		seeded(`${version}|order`),
	)
	let dropped = 0
	let at = 0
	const worker = async () => {
		while (at < candidates.length) {
			const candidate = candidates[at++]
			await breathe()
			try {
				const entry = entryOf(atlases, candidate)
				if (!entry || next.byId.has(entry.id)) {
					dropped++
					continue
				}
				await fill(atlases, entry)
				if (entry.titles.length < MIN_SHOWN) {
					dropped++
					continue
				}
				const shown = dressed(atlases, entry, false)
				next.byId.set(shown.id, shown)
				next.turns.set(shown.id, turnOf(shown.ingredients))
				next.entries.push(shown)
			} catch (error) {
				dropped++
				console.error("Start prototype: a two-or-three-part spark failed", candidate.id, error)
			}
		}
	}
	await Promise.all(Array.from({ length: FILL_AT_ONCE }, worker))
	// A stable order, so a deal depends on its seed alone.
	next.entries.sort((a, b) => a.id.localeCompare(b.id))
	next.complete = true
	pool = next
	choiceCache.clear()
	console.log(
		`Start prototype: two-or-three-part pool ready, ${next.entries.length} sparks (${dropped} dropped) in ${Math.round(performance.now() - started)} ms`,
	)
}

const poolKey = () => {
	const snap = getTitleSnapshot()
	return snap ? `${snap.version}|${Math.floor(Date.now() / 864e5)}` : null
}

async function readyMulti(budgetMs = BUDGET_MS): Promise<MultiPool | null> {
	const key = poolKey()
	if (!key) return null
	if (pool?.key === key && pool.complete) return pool
	if (building?.key !== key) {
		const done = build(key)
			.catch((error) => console.error("Start prototype: building the two-or-three-part pool failed", error))
			.finally(() => {
				if (building?.done === done) building = null
			})
		building = { key, done }
	}
	await Promise.race([building.done, wait(budgetMs)])
	return pool
}

// ---------------------------------------------------------------------------------------------------------
// A deal

function deal(
	ready: MultiPool,
	options: { seed: string; count: number; exclude: ReadonlySet<string>; first: readonly Entry[] },
): Entry[] {
	const random = seeded(options.seed)
	const buckets = new Map<Turn, Entry[]>(ALL_TURNS.map((turn) => [turn, []]))
	for (const entry of shuffled(ready.entries, random))
		buckets.get(ready.turns.get(entry.id) ?? "feel")?.push(entry)

	const picked: Entry[] = [...options.first]
	const ids = new Set<string>([...options.exclude, ...picked.map((e) => e.id)])
	const words = new Set<string>(picked.flatMap((e) => e.parts.map((p) => `${p.kind}:${p.key}`)))
	const leads = new Set<number>(picked.flatMap((e) => e.head.slice(0, LEAD)))
	const fits = (entry: Entry, strict: boolean) =>
		!ids.has(entry.id) &&
		!entry.head.slice(0, LEAD).some((key) => leads.has(key)) &&
		(!strict || !entry.parts.some((p) => words.has(`${p.kind}:${p.key}`)))
	const take = (turn: Turn, strict: boolean): Entry | null => {
		const bucket = buckets.get(turn) ?? []
		const at = bucket.findIndex((entry) => fits(entry, strict))
		if (at < 0) return null
		const [entry] = bucket.splice(at, 1)
		ids.add(entry.id)
		for (const p of entry.parts) words.add(`${p.kind}:${p.key}`)
		for (const key of entry.head.slice(0, LEAD)) leads.add(key)
		return entry
	}
	const start = Math.floor(random() * TURNS.length)
	const want = options.first.length + options.count
	let misses = 0
	for (let i = 0; picked.length < want && misses < TURNS.length; i++) {
		const turn = TURNS[(start + i) % TURNS.length]
		const order = [turn, ...ALL_TURNS.filter((t) => t !== turn)]
		let entry: Entry | null = null
		// Strict first: no word twice in a deal; then any spark whose first titles are new.
		for (const strict of [true, false]) {
			for (const t of order) {
				entry = take(t, strict)
				if (entry) break
			}
			if (entry) break
		}
		if (entry) {
			picked.push(entry)
			misses = 0
		} else misses++
	}
	return picked
}

/** The two-or-three-part deal: `loadSparks({ parts: "2-3" })` comes here. Never throws. */
export async function loadMultiSparks(options: {
	seed: string
	count: number
	exclude?: readonly string[]
	userId?: string | null
}): Promise<Spark[]> {
	try {
		let ready = await readyMulti()
		if (!ready?.entries.length) {
			// A cold process: this pool waits for the first one. Until then, the first pool's mixes as far as they are read.
			const first = await readyPool()
			if (!first) return []
			const entries = first.entries
				.filter((e) => e.parts.length >= 2 && e.parts.length <= 3)
				.map((e) => dressed(first.atlases, e, true))
			ready = {
				key: "",
				atlases: first.atlases,
				entries,
				byId: new Map(),
				turns: new Map(entries.map((e) => [e.id, "hand" as const])),
				complete: false,
			}
		}
		const exclude = new Set(options.exclude ?? [])
		const atlases = ready.atlases
		const personal = options.userId
			? (await personalEntries(atlases, options.userId))
					.filter((e) => e.parts.length >= 2 && e.parts.length <= 3 && !exclude.has(e.id))
					.map((e) => dressed(atlases, e, true))
			: []
		return deal(ready, {
			seed: options.seed,
			count: Math.max(0, Math.min(40, Math.floor(options.count))),
			exclude,
			first: personal,
		}).map(sparkOf)
	} catch (error) {
		console.error("Start prototype: dealing two-or-three-part sparks failed", error)
		return []
	}
}

registerMultiDealer(loadMultiSparks)

/** This pool's sparks by id, for `loadSparkTitles({ extra })`: a dealt spark's results start without a new read. */
export function multiEntries(): ReadonlyMap<string, Entry> | undefined {
	return pool?.byId
}

/** A free blend's spark with a line and a hue, as the two-or-three-part deal would show it. */
export async function dressSpark(spark: Spark): Promise<Spark> {
	if (spark.line && spark.hue) return spark
	const parsed = parseSparkId(spark.id)
	const first = await readyPool()
	if (!parsed || !first) return { ...spark, hue: spark.hue ?? PLAIN_HUE }
	const ingredients = canonical(first.atlases, parsed.media, parsed.parts) ?? parsed.parts
	const label = spark.personal ? spark.label : nameOf(first.atlases, parsed.media, ingredients)
	return {
		...spark,
		label,
		line: spark.line ?? composeLine(linePartsOf(first.atlases, parsed.media, ingredients), spark.id, label),
		hue: spark.hue ?? PLAIN_HUE,
	}
}

/** For the kit's check: every spark of this pool as a label and a line. */
export async function multiSummary() {
	const ready = await readyMulti()
	const turns: Record<string, number> = {}
	for (const turn of ready?.turns.values() ?? []) turns[turn] = (turns[turn] ?? 0) + 1
	return {
		complete: ready?.complete ?? false,
		turns,
		sparks: (ready?.entries ?? []).map((e) => ({
			id: e.id,
			turn: ready?.turns.get(e.id),
			label: e.label,
			line: e.line,
			hue: e.hue,
			titles: e.titles.length,
			first: e.titles.slice(0, 6).map((t) => t.title),
		})),
	}
}

// ---------------------------------------------------------------------------------------------------------
// Tag choices

/** The order other kinds of tags are offered in. */
const KIND_ORDER: readonly SparkPartKind[] = ["mood", "trope", "genre", "theme", "style", "era", "place"]
const FAMILY_OF: Record<SparkPartKind, Family> = {
	mood: "mood",
	trope: "trope",
	genre: "genre",
	theme: "theme",
	style: "style",
	era: "decade",
	place: "country",
}
const MEDIA_ORDER: Record<Kind, readonly Kind[]> = {
	movie: ["movie", "show", "all"],
	show: ["show", "movie", "all"],
	all: ["all", "movie", "show"],
}

const choiceCache = new Map<string, TagChoicesResponse>()
const NO_CHOICES: TagChoicesResponse = { spark: null, slot: null, choices: [], remove: null }

/**
 * What a tag of a spark can become (or, with `slot: "add"`, what a third tag can be) so that the parts that stay and
 * the new one are a real spark: one of the pools' where there is one, else a Browse blend with enough well-known
 * titles. Only blends of two or three parts are offered. The tag's own kind first, then the other kinds in turn.
 */
export async function loadTagChoices(options: {
	id: string
	slot: number | "add"
	limit?: number
	/** Only this kind of tag. */
	kind?: SparkPartKind | null
}): Promise<TagChoicesResponse> {
	try {
		const limit = Math.max(1, Math.min(60, Math.floor(options.limit ?? 24)))
		const parsed = parseSparkId(options.id)
		const [first, multi] = await Promise.all([readyPool(), readyMulti()])
		if (!parsed || !first) return NO_CHOICES
		const cacheId = `${first.key}|${first.complete}|${multi?.complete}|${options.id}|${options.slot}|${limit}|${options.kind ?? ""}`
		const cached = choiceCache.get(cacheId)
		if (cached) return cached
		if (parsed.parts.some((p) => p.family === "trope")) await ensureTropes()
		const atlases = first.atlases
		const own = canonical(atlases, parsed.media, parsed.parts)
		if (!own) return NO_CHOICES
		const adding = options.slot === "add"
		const at = adding ? -1 : Number(options.slot)
		if (!adding && !(Number.isInteger(at) && at >= 0 && at < own.length)) return NO_CHOICES
		const keep = adding ? own : own.filter((_, i) => i !== at)
		const replaced = adding ? null : own[at]
		const slotKind = replaced ? (PART_KIND[replaced.family] ?? null) : null
		const spark = {
			id: sparkId(parsed.media, own),
			parts: own.flatMap((p) => lightPart(partOf(atlases[parsed.media], p))),
		}
		const none: TagChoicesResponse = { spark, slot: options.slot, choices: [], remove: null }
		// Two or three tags, always: nothing to add to three, nothing to change on a spark of one part.
		const size = keep.length + 1
		const pooled = (id: string) => multi?.byId.get(id) ?? first.byId.get(id) ?? null
		/** The spark these parts make: the first kind (the spark's own first) that has one. */
		const blend = (parts: readonly Ingredient[]) => {
			for (const media of MEDIA_ORDER[parsed.media]) {
				const sorted = canonical(atlases, media, parts)
				if (!sorted) continue
				const id = sparkId(media, sorted)
				const entry = pooled(id)
				const { titles, known } = measure(atlases, media, sorted)
				if (entry && entry.parts.length === sorted.length) return { media, sorted, id, entry, known }
				if (titles >= CHOICE_TITLES && known >= CHOICE_KNOWN)
					return { media, sorted, id, entry: null, known }
			}
			return null
		}
		const describe = (found: NonNullable<ReturnType<typeof blend>>) => {
			const atlas = atlases[found.media]
			const entry = found.entry
			const parts = found.sorted.flatMap((p) => partOf(atlas, p) ?? [])
			const label = entry?.label ?? nameOf(atlases, found.media, found.sorted)
			return {
				sparkId: found.id,
				media: found.media,
				label,
				line:
					entry?.line ?? composeLine(linePartsOf(atlases, found.media, found.sorted), found.id, label),
				hue: entry?.hue ?? parts.find((p) => p.hue)?.hue ?? PLAIN_HUE,
				href: entry?.href ?? browsePath(place(found.media, found.sorted)),
				parts: parts.flatMap((p) => lightPart(p)),
				written: !!entry && first.byId.has(found.id),
			}
		}

		let remove: TagChoicesResponse["remove"] = null
		if (!adding && own.length === 3) {
			const found = blend(keep)
			if (found) {
				const { written: _written, ...rest } = describe(found)
				remove = rest
			}
		}
		if (size < 2 || size > 3) {
			const out = { ...none, remove }
			remember(cacheId, out)
			return out
		}

		// The words: each kind's vocabulary, and every word a pool spark is made of.
		const words = new Map<Family, Set<string>>()
		const add = (family: Family, slug: string) => {
			const set = words.get(family)
			if (set) set.add(slug)
			else words.set(family, new Set([slug]))
		}
		for (const media of MEDIA_ORDER[parsed.media].slice(0, 2)) {
			const vocabulary = vocabularyOf(atlases, media)
			for (const family of Object.keys(vocabulary) as (keyof Vocabulary)[])
				for (const slug of vocabulary[family]) add(family, slug)
		}
		for (const entry of [...first.entries, ...(multi?.entries ?? [])])
			for (const p of entry.ingredients) add(p.family, p.slug)

		type Ranked = TagChoice & { known: number; order: number }
		const groups = new Map<SparkPartKind, Ranked[]>()
		const seen = new Set<string>()
		const named = new Set<string>()
		const kinds = options.kind ? [options.kind] : KIND_ORDER
		for (const kind of kinds) {
			const family = FAMILY_OF[kind]
			const list: Ranked[] = []
			for (const slug of words.get(family) ?? []) {
				await breathe()
				const word = { family, slug }
				if (own.some((p) => p.family === family && p.slug === slug)) continue
				const parts = [...keep, word]
				// Two moods blend ("Cozy and romantic"); two tropes, two genres or two decades only make a clumsy name.
				if (family !== "mood" && keep.some((p) => p.family === family)) continue
				if (sayTwice(parts)) continue
				const found = blend(parts)
				if (!found || found.sorted.length !== size || seen.has(found.id)) continue
				const atlas = atlases[found.media]
				const value = valueOf(atlas.catalog, word)
				// The same word under another slug (movies' "science-fiction" inside shows' "sci-fi-fantasy") is not a change.
				if (!value || own.some((p) => p.family === family && valueOf(atlas.catalog, p)?.slug === value.slug))
					continue
				const part = partOf(atlas, { family, slug: value.slug })
				if (!part) continue
				const name = `${part.kind}:${part.name}`
				if (named.has(name)) continue
				seen.add(found.id)
				named.add(name)
				const said = describe(found)
				list.push({
					...said,
					part: { kind: part.kind, key: part.key, name: part.name, hue: part.hue },
					known:
						(said.written ? 2e9 : 0) + (family === "trope" && FREE_TROPES.has(slug) ? 1e9 : 0) + found.known,
					order:
						family === "decade"
							? Number.parseInt(value.id, 10) || 0
							: family === "mood"
								? atlas.catalog.mood.findIndex((v) => v.slug === value.slug)
								: 0,
				})
			}
			// Moods in the site's own order, decades by year; the rest the hand-written ones first, then the fullest.
			list.sort((a, b) =>
				kind === "era" || kind === "mood"
					? a.order - b.order
					: b.known - a.known || a.part.name.localeCompare(b.part.name),
			)
			if (list.length) groups.set(kind, list)
		}

		// The tag's own kind gets two thirds of the places, the other kinds take turns for the rest; then whatever is left.
		const picked = new Map<SparkPartKind, Ranked[]>()
		let total = 0
		const takeFrom = (kind: SparkPartKind, max: number) => {
			const list = groups.get(kind) ?? []
			const have = picked.get(kind) ?? []
			const more = list.slice(have.length, have.length + Math.max(0, Math.min(max, limit - total)))
			if (!more.length) return 0
			picked.set(kind, [...have, ...more])
			total += more.length
			return more.length
		}
		if (slotKind && !options.kind) takeFrom(slotKind, Math.ceil((limit * 2) / 3))
		for (let round = 0; total < limit && round < 60; round++) {
			let took = 0
			for (const kind of kinds) took += takeFrom(kind, kind === slotKind ? 0 : 1)
			if (!took) break
		}
		if (slotKind) takeFrom(slotKind, limit)
		const order = slotKind ? [slotKind, ...kinds.filter((k) => k !== slotKind)] : kinds
		const choices = order.flatMap((kind) =>
			(picked.get(kind) ?? []).map(({ known: _known, order: _order, ...choice }) => choice),
		)
		const out: TagChoicesResponse = { spark, slot: options.slot, choices, remove }
		remember(cacheId, out)
		return out
	} catch (error) {
		console.error("Start prototype: reading a tag's choices failed", error)
		return NO_CHOICES
	}
}

function remember(id: string, value: TagChoicesResponse) {
	if (choiceCache.size > 2000) choiceCache.clear()
	choiceCache.set(id, value)
}

const lightPart = (part: SparkPart | null): Pick<SparkPart, "kind" | "key" | "name" | "hue">[] =>
	part ? [{ kind: part.kind, key: part.key, name: part.name, hue: part.hue }] : []
