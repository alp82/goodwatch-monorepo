// PROTOTYPE (start page, round 1) - throwaway, never merge.
// Sparks: the random "magic" pool. A spark is one enticing, concrete thing to watch by: a mood, a theme, a style, a
// trope, a genre, an era, a place, or a mix of two or three of them. Every spark is a Browse place or blend
// (domain/browse/address.ts), so it has a real page (`href`) that lists the same titles, and its id spells that blend
// ("movies.mood-cozy.genre-comedy").
//
// Everything is read through Browse's own readers: the title snapshot's rows (server/browse/rows.server.ts), the trope
// members (trope-members.server.ts) and, for a spark's first titles, the showcase Browse pages use for their own
// posters (places.server.ts `showcase`, by fit: the most typical well-known titles, one per series). Cards come from
// the title cards' cache (memory, then Redis, then one Crate SELECT by key). Nothing writes.
//
// The pool (a few hundred sparks with their first titles) is built once per snapshot version and day, in the
// background, in two stages: first everything without a trope, then the tropes once their members are loaded (Redis
// on a cold process). Sparks join the pool in small batches as their titles are read; the whole build takes around
// half a minute on a cold process. A request waits at most POOL_BUDGET_MS for it and deals from what is ready; after
// that a deal is a pure in-memory sample (a few ms).
//
// A spark's first titles (`titles`) are its most typical ones that most people have heard of, one per franchise. Its
// full results are those titles, then the rest of the Browse page's list: best-known first, most popular first within.
import {
	type Family,
	type Ingredient,
	type Kind,
	browsePath,
	kindSeg,
	place,
	sortParts,
} from "~/domain/browse/address"
import { copyFor } from "~/domain/browse/copy-lookup"
import { FAVORITES, FEATURED, ODD } from "~/domain/browse/curated"
import { demonym } from "~/domain/browse/words"
import { MOODS } from "~/domain/moods"
import { WORD_BY_ID } from "~/domain/taste-picker"
import { TROPES } from "~/domain/tropes/catalog"
import { isCrudeTrope } from "~/domain/tropes/crude"
import { breathe } from "~/server/browse/breathe"
import { type Places, placesForContext } from "~/server/browse/places.server"
import { type Base, base, released, rowsOf, valueOf, votesOf } from "~/server/browse/rows.server"
import { ensureTropes, tropesVersion } from "~/server/browse/tropes.server"
import { MAX_KEYS, type TitleDisplay, getDisplayFields } from "~/server/title-cards.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { guestContext } from "~/server/viewer.server"
import { titlePath } from "~/utils/helpers"
import { DULL_TROPES, HAND_MIXES } from "./mixes"
import {
	SPARK_KINDS,
	SPARK_PAGE,
	SPARK_TITLES,
	type Spark,
	type SparkKind,
	type SparkPart,
	type SparkPartKind,
	type SparkTitle,
} from "./types"

/** How long a request waits for the pool on a cold process. */
const POOL_BUDGET_MS = 1500
/** How long a member's page waits for their own sparks the first time (they are kept for ten minutes). */
const PERSONAL_BUDGET_MS = 900
/** A spark needs this many released titles (Browse's rows: a poster, a score, 1,000+ ratings)... */
const MIN_TITLES = 12
/** ...this many that most people have heard of... */
const MIN_KNOWN = 6
/** ...and this many first titles once its cards are read. */
const MIN_SHOWN = 10
/**
 * "Heard of", then "has an audience": rating counts (all sources together, so a hit has millions) that split a
 * spark's titles into three tiers. On the movie scale; rows.server's votesOf puts shows on it when both are listed.
 */
export const TIERS: Record<Kind, [number, number]> = {
	movie: [200_000, 20_000],
	show: [40_000, 4_000],
	all: [200_000, 20_000],
}
/** No title shows twice among the first this many of each spark in a deal. */
export const LEAD = 6
/** How many typical titles Browse's showcase is asked for; the first titles are picked among them. */
const SHOWCASE = 30

export const PART_KIND: Partial<Record<Family, SparkPartKind>> = {
	mood: "mood",
	theme: "theme",
	style: "style",
	trope: "trope",
	genre: "genre",
	decade: "era",
	country: "place",
}

// ---------------------------------------------------------------------------------------------------------
// Ids

/** "movies.mood-cozy.genre-comedy": the kind's path segment, then each part as family-slug, in Browse's order. */
export function sparkId(media: Kind, parts: Ingredient[]): string {
	return [kindSeg(media), ...sortParts(parts).map((p) => `${p.family}-${p.slug}`)].join(".")
}

/** The blend an id spells; null when it isn't one. */
export function parseSparkId(id: string): { media: Kind; parts: Ingredient[] } | null {
	if (!/^[a-z0-9.-]{3,200}$/.test(id)) return null
	const [seg, ...rest] = id.split(".")
	const media: Kind | null =
		seg === "movies" ? "movie" : seg === "shows" ? "show" : seg === "all" ? "all" : null
	if (!media || !rest.length || rest.length > 3) return null
	const parts: Ingredient[] = []
	for (const piece of rest) {
		const cut = piece.indexOf("-")
		const family = piece.slice(0, cut) as Family
		const slug = piece.slice(cut + 1)
		if (cut < 1 || !slug || !PART_KIND[family]) return null
		parts.push({ family, slug })
	}
	return { media, parts: sortParts(parts) }
}

// ---------------------------------------------------------------------------------------------------------
// The atlas of each kind, as a guest sees it

export type Atlases = Record<Kind, Places>
const GUEST = guestContext(undefined, "US")

async function openAtlases(): Promise<Atlases> {
	const [movie, show, all] = await Promise.all(
		(["movie", "show", "all"] as const).map((kind) => placesForContext(kind, "us", () => GUEST)),
	)
	return { movie, show, all }
}

// ---------------------------------------------------------------------------------------------------------
// A spark's titles

const orderCache = new Map<string, { rows: number[]; known: number }>()

/**
 * The spark's rows as its Browse page lists them, best-known first: released, the ones most people have heard of,
 * then the ones with an audience, then the rest, each tier most popular first. `known` counts the first tier.
 */
function orderedRows(b: Base, atlas: Places, parts: Ingredient[]): { rows: number[]; known: number } {
	const id = `${b.snap.version}|${b.today}|${tropesVersion()}|${sparkId(b.kind, parts)}`
	const hit = orderCache.get(id)
	if (hit) return hit
	const [heard, audience] = TIERS[b.kind]
	const all = rowsOf(b, atlas.catalog, parts, "us")
		.filter((r) => released(b, r))
		.sort((x, y) => b.rank[x] - b.rank[y])
	const tiers: number[][] = [[], [], []]
	for (const r of all) {
		const votes = votesOf(b, r)
		tiers[votes >= heard ? 0 : votes >= audience ? 1 : 2].push(r)
	}
	const ordered = { rows: tiers.flat(), known: tiers[0].length }
	if (orderCache.size > 600) orderCache.clear()
	orderCache.set(id, ordered)
	return ordered
}

function titleOf(display: TitleDisplay): SparkTitle | null {
	if (!display.poster_path) return null
	const score = display.goodwatch_overall_score_normalized_percent
	return {
		media_type: display.media_type as "movie" | "show",
		tmdb_id: display.tmdb_id,
		title: display.title,
		release_year: display.release_year,
		poster_path: display.poster_path,
		backdrop_path: display.backdrop_path,
		score: score == null ? null : Math.floor(score),
		href: titlePath(display.media_type, display.tmdb_id, display.title),
	}
}

/** A franchise's stem: "The Hunger Games: Catching Fire" and "The Hunger Games" share one. */
const stemOf = (title: string) =>
	title
		.toLowerCase()
		.split(/:| - | – | and the | part /)[0]
		.replace(/\s+(\d+|[ivx]+)$/, "")
		.trim()

/** Display fields for any number of keys, in the cards' own batches. A failed batch leaves its titles out. */
async function displaysOf(keys: number[]): Promise<Map<number, TitleDisplay>> {
	const unique = [...new Set(keys)]
	const batches: number[][] = []
	for (let i = 0; i < unique.length; i += MAX_KEYS) batches.push(unique.slice(i, i + MAX_KEYS))
	const out = new Map<number, TitleDisplay>()
	const maps = await Promise.all(
		batches.map((batch) =>
			getDisplayFields(batch).catch((error) => {
				console.error("Start prototype: reading display fields failed", error)
				return new Map<number, TitleDisplay>()
			}),
		),
	)
	for (const map of maps) for (const [key, value] of map) out.set(key, value)
	return out
}

// ---------------------------------------------------------------------------------------------------------
// Candidates

export interface Seed {
	media: Kind
	parts: Ingredient[]
	/** A hand-written name; without one Browse names the blend (words.ts blendName). */
	label?: string
	line?: string
}

/** A spark and what the pool keeps beside it. */
export interface Entry extends Spark {
	ingredients: Ingredient[]
	/** The first titles' keys, in the order of `titles`. */
	head: number[]
}

/** For the kit's check: the hand-named sparks that came out thin. */
const thin = new Map<string, string>()

export const SKIP_GENRES = new Set(["tv-movie", "news", "talk", "soap", "reality"])
// Styles and themes that a genre already says ("Animated movies" twice), or that don't make a shelf of their own.
export const SKIP_STYLES = new Set([
	"graphic",
	"talky",
	"music",
	"animated",
	"documentary",
	"fast-paced",
	"stylized",
])
export const SKIP_THEMES = new Set(["crime", "mystery", "war", "history", "family", "fantasy", "growing-up"])
/** The places whose films travel: a country's shelf leads with titles a newcomer may know. */
export const PLACES = new Set(["GB", "FR", "JP", "KR", "IT", "DE", "ES", "IN", "HK", "MX", "SE", "DK", "AU", "CN"])
/** Where Browse's own name doesn't read well for a single place. */
const RELABEL: Record<string, string> = {
	"movies.theme-future": "Movies about the future",
	"movies.theme-true-stories": "Movies based on true stories",
	"movies.genre-music": "Movies about music",
	"movies.genre-history": "Historical movies",
	"shows.genre-kids": "Shows for kids",
}

function plainSeeds(atlases: Atlases): Seed[] {
	const seeds: Seed[] = []
	const one = (media: Kind, family: Family, slug: string) =>
		seeds.push({ media, parts: [{ family, slug }] })
	for (const media of ["movie", "show"] as const) {
		for (const v of atlases[media].catalog.mood) one(media, "mood", v.slug)
		for (const v of atlases[media].catalog.genre) if (!SKIP_GENRES.has(v.slug)) one(media, "genre", v.slug)
	}
	for (const v of atlases.movie.catalog.theme) if (!SKIP_THEMES.has(v.slug)) one("movie", "theme", v.slug)
	for (const v of atlases.movie.catalog.style) if (!SKIP_STYLES.has(v.slug)) one("movie", "style", v.slug)
	for (const v of atlases.movie.catalog.decade) if (Number(v.id) >= 1940) one("movie", "decade", v.slug)
	// Places Browse can say as an adjective ("Japanese movies").
	for (const ref of atlases.movie.members("country"))
		if (ref.code && PLACES.has(ref.code) && demonym(ref.code)) one("movie", "country", ref.slug)
	// Browse's own hand-picked blends, each with its pitch.
	for (const set of [FEATURED, FAVORITES, ODD])
		for (const media of ["movie", "show"] as const)
			for (const blend of set[media]) seeds.push({ media, parts: blend.parts, line: blend.pitch })
	for (const mix of HAND_MIXES) if (!mix.parts.some((p) => p.family === "trope")) seeds.push(mix)
	return seeds
}

export function tropeSeeds(): Seed[] {
	const seeds: Seed[] = []
	for (const trope of TROPES) {
		if (trope.group === "endings" || trope.spoilersOff) continue
		if (DULL_TROPES.has(trope.id) || isCrudeTrope(trope.id)) continue
		seeds.push({
			media: "all",
			parts: [{ family: "trope", slug: trope.slug }],
			label: trope.label,
			line: trope.line,
		})
	}
	for (const mix of HAND_MIXES) if (mix.parts.some((p) => p.family === "trope")) seeds.push(mix)
	return seeds
}

export function partOf(atlas: Places, p: Ingredient): SparkPart | null {
	const kind = PART_KIND[p.family]
	if (!kind) return null
	const ref = atlas.ref(p)
	const value = valueOf(atlas.catalog, p)
	let description: string | null = null
	if (p.family === "mood")
		description = MOODS.find((m) => m.key === value?.id)?.description ?? null
	else if (p.family === "trope") description = TROPES.find((t) => t.slug === p.slug)?.line ?? null
	else
		description =
			(p.family === "country" && ref.code
				? copyFor(atlas.kind, "country", ref.code.toLowerCase())
				: null
			)?.short ??
			copyFor(atlas.kind, p.family, p.slug)?.short ??
			null
	return { kind, key: ref.slug, name: ref.label, hue: ref.hue ?? null, description }
}

/** The seed as a spark without titles yet, or null: an unknown part, or too few titles to be worth a visit. */
export function entryOf(atlases: Atlases, seed: Seed, extra?: Pick<Spark, "personal" | "because">): Entry | null {
	const atlas = atlases[seed.media]
	const b = base(seed.media)
	if (!b) return null
	const ingredients: Ingredient[] = []
	for (const p of seed.parts) {
		const value = valueOf(atlas.catalog, p)
		if (!value || !PART_KIND[p.family]) return null
		ingredients.push({ family: p.family, slug: value.slug })
	}
	const sorted = sortParts(ingredients)
	if (!sorted.length || sorted.length !== seed.parts.length) return null
	const { rows, known } = orderedRows(b, atlas, sorted)
	if (rows.length < MIN_TITLES || known < MIN_KNOWN) {
		if (seed.label) thin.set(seed.label, `${rows.length} titles, ${known} known`)
		return null
	}
	const parts = sorted.flatMap((p) => partOf(atlas, p) ?? [])
	const single = sorted.length === 1 ? sorted[0] : null
	const id = sparkId(seed.media, sorted)
	const line =
		seed.line ??
		(single
			? ((single.family === "country"
					? copyFor(atlas.kind, "country", atlas.ref(single).code?.toLowerCase() ?? "")?.short
					: null) ??
				copyFor(atlas.kind, single.family, single.slug)?.short ??
				parts[0]?.description ??
				null)
			: null)
	return {
		id,
		kind: single ? (PART_KIND[single.family] as SparkKind) : "mix",
		media: seed.media,
		label: seed.label ?? RELABEL[id] ?? atlas.name(sorted),
		line,
		parts,
		hue: parts.find((p) => p.hue)?.hue ?? null,
		href: browsePath(place(seed.media, sorted)),
		titles: [],
		ingredients: sorted,
		head: [],
		...extra,
	}
}

/**
 * Reads a spark's first titles: Browse's showcase of the place (its most typical well-known titles, one per series),
 * the ones most people have heard of first, one per franchise; topped up from the page's own list when the showcase
 * is short.
 */
export async function fill(atlases: Atlases, entry: Entry): Promise<void> {
	const atlas = atlases[entry.media]
	const b = base(entry.media)
	if (!b) return
	const [heard] = TIERS[entry.media]
	const votes = (key: number) => {
		const row = b.snap.rowOf(key)
		return row < 0 ? 0 : votesOf(b, row)
	}
	const typical = await atlas
		.showcase(entry.ingredients, SHOWCASE, { by: "fit", used: new Set() })
		.then((shown) => shown.map((x) => x.card as TitleDisplay))
		.catch((error) => {
			console.error("Start prototype: a spark's showcase failed", entry.id, error)
			return [] as TitleDisplay[]
		})
	const ordered = [
		...typical.filter((card) => votes(card.key) >= heard),
		...typical.filter((card) => votes(card.key) < heard),
	]
	if (ordered.length < SPARK_TITLES + 6) {
		const pointIds = b.snap.columns.pointIds
		const more = orderedRows(b, atlas, entry.ingredients)
			.rows.slice(0, SPARK_TITLES * 2)
			.map((r) => pointIds[r])
		const displays = await displaysOf(more)
		for (const key of more) {
			const display = displays.get(key)
			if (display) ordered.push(display)
		}
	}
	const stems = new Set<string>()
	const keys = new Set<number>()
	entry.titles = []
	entry.head = []
	for (const display of ordered) {
		if (entry.titles.length >= SPARK_TITLES) break
		const title = titleOf(display)
		if (!title || keys.has(display.key)) continue
		const stem = stemOf(title.title)
		if (stems.has(stem)) continue
		stems.add(stem)
		keys.add(display.key)
		entry.titles.push(title)
		entry.head.push(display.key)
	}
}

// ---------------------------------------------------------------------------------------------------------
// The pool

export interface Pool {
	key: string
	atlases: Atlases
	entries: Entry[]
	byId: Map<string, Entry>
	/** Whether every spark is in, the tropes too. */
	complete: boolean
}

let pool: Pool | null = null
let building: { key: string; done: Promise<void> } | null = null

const poolKey = () => {
	const snap = getTitleSnapshot()
	return snap ? `${snap.version}|${Math.floor(Date.now() / 864e5)}` : null
}

/** Adds the seeds' sparks to the pool as their titles are read, in a mixed order so a filling pool deals every kind. */
async function addTo(target: Pool, seeds: Seed[], random: () => number): Promise<void> {
	for (const seed of shuffled(seeds, random)) {
		await breathe()
		try {
			const entry = entryOf(target.atlases, seed)
			if (!entry || target.byId.has(entry.id)) continue
			// Kept out of a deal until its titles are there.
			target.byId.set(entry.id, entry)
			await fill(target.atlases, entry)
			if (entry.titles.length >= MIN_SHOWN) target.entries.push(entry)
			else target.byId.delete(entry.id)
		} catch (error) {
			console.error("Start prototype: a spark failed", seed, error)
		}
	}
}

async function build(key: string): Promise<void> {
	const started = performance.now()
	const atlases = await openAtlases()
	const random = seeded(key)
	const next: Pool = { key, atlases, entries: [], byId: new Map(), complete: false }
	// The pool of the day before keeps dealing until the new one has something.
	if (!pool) pool = next
	await addTo(next, plainSeeds(atlases), random)
	pool = next
	await ensureTropes()
	await addTo(next, tropeSeeds(), random)
	// A stable order, so a deal depends on its seed alone.
	next.entries.sort((a, b) => a.id.localeCompare(b.id))
	next.complete = true
	pool = next
	console.log(
		`Start prototype: spark pool ready, ${next.entries.length} sparks in ${Math.round(performance.now() - started)} ms`,
	)
}

const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))

/** The pool as far as it is built after at most `budgetMs`; null while the snapshot loads. */
export async function readyPool(budgetMs = POOL_BUDGET_MS): Promise<Pool | null> {
	const key = poolKey()
	if (!key) return null
	if (pool?.key === key && pool.complete) return pool
	if (building?.key !== key) {
		const done = build(key)
			.catch((error) => console.error("Start prototype: building the spark pool failed", error))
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

/** A small seeded generator (mulberry32 over a string hash): the same seed deals the same sparks. */
export function seeded(seed: string): () => number {
	let h = 1779033703 ^ seed.length
	for (let i = 0; i < seed.length; i++) {
		h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
		h = (h << 13) | (h >>> 19)
	}
	h = Math.imul(h ^ (h >>> 16), 2246822507)
	h = Math.imul(h ^ (h >>> 13), 3266489909)
	let a = (h ^ (h >>> 16)) >>> 0
	return () => {
		a = (a + 0x6d2b79f5) | 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
	const out = [...items]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

/** The kinds a deal goes through, in turn: mixes and tropes most often, never the same kind twice in a row. */
const SLOTS: readonly SparkKind[] = [
	"mix",
	"trope",
	"mood",
	"mix",
	"genre",
	"trope",
	"theme",
	"mix",
	"era",
	"trope",
	"place",
	"mix",
	"mood",
	"genre",
]
/** The few styles take turns with the themes. */
const slotOf = (kind: SparkKind): SparkKind => (kind === "style" ? "theme" : kind)

function deal(
	entries: readonly Entry[],
	options: {
		seed: string
		count: number
		exclude: ReadonlySet<string>
		kinds: readonly SparkKind[] | null
		/** Sparks already in the deal (the member's own): theirs count as used. */
		first: readonly Entry[]
	},
): Entry[] {
	const random = seeded(options.seed)
	const buckets = new Map<SparkKind, Entry[]>()
	for (const kind of SPARK_KINDS) buckets.set(kind, [])
	for (const entry of shuffled(entries, random)) buckets.get(slotOf(entry.kind))?.push(entry)

	const picked: Entry[] = [...options.first]
	const ids = new Set<string>([...options.exclude, ...picked.map((e) => e.id)])
	const words = new Set<string>(picked.flatMap((e) => e.parts.map((p) => `${p.kind}:${p.key}`)))
	const leads = new Set<number>(picked.flatMap((e) => e.head.slice(0, LEAD)))
	const fits = (entry: Entry, strict: boolean) =>
		!ids.has(entry.id) &&
		(!options.kinds || options.kinds.includes(entry.kind)) &&
		!entry.head.slice(0, LEAD).some((key) => leads.has(key)) &&
		(!strict || !entry.parts.some((p) => words.has(`${p.kind}:${p.key}`)))
	const take = (kind: SparkKind, strict: boolean): Entry | null => {
		const bucket = buckets.get(kind) ?? []
		const at = bucket.findIndex((entry) => fits(entry, strict))
		if (at < 0) return null
		const [entry] = bucket.splice(at, 1)
		ids.add(entry.id)
		for (const p of entry.parts) words.add(`${p.kind}:${p.key}`)
		for (const key of entry.head.slice(0, LEAD)) leads.add(key)
		return entry
	}

	const start = Math.floor(random() * SLOTS.length)
	const want = options.first.length + options.count
	let misses = 0
	for (let i = 0; picked.length < want && misses < SLOTS.length; i++) {
		const kind = SLOTS[(start + i) % SLOTS.length]
		// The slot's kind first; a kind that ran dry (or isn't asked for) gives its turn to the next one that has any.
		// Strict first: no ingredient twice in a deal (two cozy sparks); then any spark whose first titles are new.
		const order = [kind, ...SPARK_KINDS.filter((k) => k !== kind)]
		let entry: Entry | null = null
		for (const strict of [true, false]) {
			for (const k of order) {
				entry = take(k, strict)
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

export const sparkOf = ({ ingredients: _ingredients, head: _head, ...spark }: Entry): Spark => spark

// ---------------------------------------------------------------------------------------------------------
// A member's own sparks

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const WORD_FAMILY = { mood: "mood", theme: "theme", style: "style" } as const
const personalKept = new Map<string, { at: number; entries: Promise<Entry[]> }>()
const PERSONAL_KEEP_MS = 10 * 60_000

/**
 * Up to three sparks from the member's taste groups (the Taste page's own, read-only): each group's words as a
 * blend, narrowed until it has a shelf, named as the group is ("Dark, gritty crime").
 */
async function readPersonal(atlases: Atlases, userId: string): Promise<Entry[]> {
	const snapshot = getTitleSnapshot()
	if (!snapshot) return []
	const [{ getMemberViewerContext }, { loadMemberTaste }, { tasteGroupsFor }] = await Promise.all([
		import("~/server/viewer.server"),
		import("~/server/taste/member.server"),
		import("~/server/watch-next-taste-picker.server"),
	])
	const [ctx, taste] = await Promise.all([
		getMemberViewerContext(userId, "US"),
		loadMemberTaste(userId),
	])
	const groups = (await tasteGroupsFor(ctx, taste, snapshot))?.groups ?? []
	const out: Entry[] = []
	for (const group of groups) {
		if (out.length >= 3) break
		const parts = group.madeOf.flatMap((id): Ingredient[] => {
			const word = WORD_BY_ID[id]
			if (!word) return []
			const value = atlases.all.catalog[WORD_FAMILY[word.kind]].find((v) => v.id === word.key)
			return value ? [{ family: WORD_FAMILY[word.kind], slug: value.slug }] : []
		})
		// All of the group's words, then fewer: the first blend with enough titles stands for the group.
		for (let n = Math.min(3, parts.length); n >= 1; n--) {
			const blend = sortParts(parts.slice(0, n))
			const name = group.name || atlases.all.name(blend)
			const entry = entryOf(
				atlases,
				{ media: "all", parts: blend, label: name },
				{ personal: true, because: `Because you love ${lowerFirst(name)}` },
			)
			if (!entry) continue
			if (!out.some((e) => e.id === entry.id)) {
				await fill(atlases, entry)
				if (entry.titles.length >= MIN_SHOWN) out.push(entry)
			}
			break
		}
	}
	return out
}

/** The member's sparks, waited for at most PERSONAL_BUDGET_MS (the read goes on and serves the next request). */
export async function personalEntries(atlases: Atlases, userId: string): Promise<Entry[]> {
	let kept = personalKept.get(userId)
	if (!kept || Date.now() - kept.at > PERSONAL_KEEP_MS) {
		const entries = readPersonal(atlases, userId).catch((error) => {
			console.error("Start prototype: reading the member's taste groups failed", error)
			personalKept.delete(userId)
			return [] as Entry[]
		})
		kept = { at: Date.now(), entries }
		if (personalKept.size > 200) personalKept.clear()
		personalKept.set(userId, kept)
	}
	return (await Promise.race([kept.entries, wait(PERSONAL_BUDGET_MS)])) ?? []
}

// ---------------------------------------------------------------------------------------------------------
// The kit's two reads

export interface LoadSparksOptions {
	/** The same seed deals the same sparks (while the pool is the same): server HTML and hydration agree. */
	seed: string
	count: number
	/** Reserved: sparks are the same in every country today (no service is part of one). */
	country?: string
	/** Spark ids to leave out (what is on screen, for a re-deal). */
	exclude?: readonly string[]
	/** Only these kinds ("mix", "trope", "mood"...). */
	kinds?: readonly SparkKind[]
	/** A member: up to three sparks from their own taste groups come first, on top of `count`. */
	userId?: string | null
	/**
	 * Round 3. "2-3": only sparks of two or three parts, each with a line and a hue (multi.server.ts deals them; a
	 * member's own sparks stay when they have two or three parts). `kinds` doesn't apply: they are all mixes.
	 */
	parts?: "2-3"
}

/** Round 3. multi.server.ts hands its dealer in when it loads, so this file doesn't import it (and its pool stays). */
let multiDealer: ((options: LoadSparksOptions) => Promise<Spark[]>) | null = null
export function registerMultiDealer(dealer: (options: LoadSparksOptions) => Promise<Spark[]>): void {
	multiDealer = dealer
}

/** A deal of sparks with their first titles. Empty while the title snapshot loads. Never throws. */
export async function loadSparks(options: LoadSparksOptions): Promise<Spark[]> {
	if (options.parts === "2-3") {
		if (multiDealer) return multiDealer(options)
		console.error("Start prototype: the two-or-three-part deal was asked for before multi.server.ts loaded")
		return []
	}
	try {
		const ready = await readyPool()
		if (!ready) return []
		const exclude = new Set(options.exclude ?? [])
		const personal = options.userId
			? (await personalEntries(ready.atlases, options.userId)).filter((e) => !exclude.has(e.id))
			: []
		const kinds = options.kinds?.length ? options.kinds : null
		const picked = deal(ready.entries, {
			seed: options.seed,
			count: Math.max(0, Math.min(40, Math.floor(options.count))),
			exclude,
			kinds,
			first: personal,
		})
		return picked.map(sparkOf)
	} catch (error) {
		console.error("Start prototype: dealing sparks failed", error)
		return []
	}
}

/**
 * A spark's full results, a page at a time (SPARK_PAGE titles): its first titles, then the rest of its Browse
 * page's list. Any Browse blend's id answers, in the pool or not. `spark` is null for an id that names no blend with
 * titles.
 */
export async function loadSparkTitles(options: {
	id: string
	page?: number
	/** Round 3: sparks a caller keeps beside the pool (the two-or-three-part deal's), answered without a new read. */
	extra?: ReadonlyMap<string, Entry>
}): Promise<{ spark: Spark | null; titles: SparkTitle[]; hasMore: boolean; page: number }> {
	const page = Math.max(1, Math.floor(options.page ?? 1))
	const none = { spark: null, titles: [], hasMore: false, page }
	const parsed = parseSparkId(options.id)
	const ready = await readyPool()
	if (!parsed || !ready) return none
	const b = base(parsed.media)
	if (!b) return none
	if (parsed.parts.some((p) => p.family === "trope")) await ensureTropes()
	const atlas = ready.atlases[parsed.media]
	let entry = ready.byId.get(options.id) ?? options.extra?.get(options.id) ?? null
	if (!entry?.titles.length) {
		// Not in the pool (a member's own spark, any other blend), or the pool hasn't read it yet.
		entry = entryOf(ready.atlases, parsed)
		if (entry) await fill(ready.atlases, entry)
	}
	if (!entry || entry.id !== options.id || !entry.titles.length) return none
	const { rows } = orderedRows(b, atlas, entry.ingredients)
	const pointIds = b.snap.columns.pointIds
	const first = new Set(entry.head)
	const from = (page - 1) * SPARK_PAGE
	// The first titles, then the rest of the list in its own order.
	const keys = [...entry.head, ...rows.map((r) => pointIds[r]).filter((key) => !first.has(key))]
	const slice = keys.slice(from, from + SPARK_PAGE)
	const displays = await displaysOf(slice.filter((key) => !first.has(key)))
	const titles = slice.flatMap((key) => {
		const at = entry.head.indexOf(key)
		if (at >= 0) return entry.titles[at]
		const display = displays.get(key)
		return (display && titleOf(display)) ?? []
	})
	return { spark: sparkOf(entry), titles, hasMore: from + SPARK_PAGE < keys.length, page }
}

/** For the kit's check: every spark of the pool as a label and a line. */
export async function poolSummary() {
	const ready = await readyPool()
	return {
		complete: ready?.complete ?? false,
		thin: Object.fromEntries(thin),
		sparks: (ready?.entries ?? []).map((e) => ({
			id: e.id,
			kind: e.kind,
			label: e.label,
			line: e.line,
			first: e.titles.slice(0, 6).map((t) => t.title),
		})),
	}
}
