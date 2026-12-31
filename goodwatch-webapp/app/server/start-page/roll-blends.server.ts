// A Browse blend read as a roll (domain/start-roll/roll.ts): its tags, its label, how many well-known titles it has,
// and its first titles. Everything goes through Browse's own readers (the title snapshot's rows in
// server/browse/rows.server.ts, the trope members, and for the first titles the showcase Browse pages use for their
// own posters), so a roll's titles are the titles of its Browse page. Nothing writes.
//
// Counting is done here, on the single tags' row lists (one list and one bit set per tag, bounded), so the thousands of
// combinations the pool and the tag menu try never pass through Browse's blend cache. A blend that is dealt or chosen
// is then read the usual way.
import { type Ingredient, type Kind, browsePath, place, sortParts } from "~/domain/browse/address"
import { copyFor } from "~/domain/browse/copy-lookup"
import { demonym } from "~/domain/browse/words"
import { MOODS } from "~/domain/moods"
import { AUDIENCE, CHOICE_FLOOR, type Floor } from "~/domain/start-roll/blends"
import { rollLabel } from "~/domain/start-roll/labels"
import {
	ROLL_PLAIN_HUE,
	ROLL_TITLES,
	type Roll,
	type RollTag,
	type RollTitle,
} from "~/domain/start-roll/roll"
import { TAG_KIND_OF_FAMILY, rollId } from "~/domain/start-roll/roll-id"
import { tropeBySlug } from "~/domain/tropes/catalog"
import { type Places, placesForContext } from "~/server/browse/places.server"
import { type Base, base, released, rowsOf, valueOf, votesOf } from "~/server/browse/rows.server"
import { ensureTropeMember, extraTropeRevision } from "~/server/browse/trope-members.server"
import { ensureTropes, tropesVersion } from "~/server/browse/tropes.server"
import { ensureWrittenTropes, pageTropeBySlug } from "~/server/browse/written-tropes.server"
import { MAX_KEYS, type TitleDisplay, getDisplayFields } from "~/server/title-cards.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { guestContext } from "~/server/viewer.server"
import { titlePath } from "~/utils/helpers"

/** How many typical titles Browse's showcase is asked for; a roll's first titles are picked among them. */
const SHOWCASE = 30
/** A trope outside the catalog is waited for this long before the blend is read without it. */
const TROPE_BUDGET_MS = 4000

// ---------------------------------------------------------------------------------------------------------
// The atlas of each kind, as a guest sees it

export type Atlases = Record<Kind, Places>

/** Rolls are the same in every country: no service is part of one. */
const GUEST = guestContext(undefined, "US")
const KINDS = ["movie", "show", "all"] as const

/** One kind's atlas for a few showcase reads. An atlas keeps every card it reads, so these are short-lived. */
export const openAtlas = (media: Kind): Promise<Places> =>
	placesForContext(media, "us", () => GUEST)

let atlases: { version: string; value: Promise<Atlases> } | null = null

/**
 * The three atlases of the loaded title snapshot, kept while it stays: for names, tags and counts only (never for a
 * showcase, see `openAtlas`). Rejects while the snapshot loads.
 */
export function namingAtlases(): Promise<Atlases> {
	const version = String(getTitleSnapshot()?.version ?? "")
	if (atlases?.version !== version) {
		const value = Promise.all(KINDS.map(openAtlas)).then(([movie, show, all]) => ({
			movie,
			show,
			all,
		}))
		const mine = { version, value }
		atlases = mine
		// A failed opening is tried again by the next call.
		value.catch(() => {
			if (atlases === mine) atlases = null
		})
	}
	return atlases.value
}

// ---------------------------------------------------------------------------------------------------------
// Tags and names

/** The parts under the kind's own slugs, in Browse's order; null when the kind doesn't know one or two are the same. */
export function canonical(
	atlases: Atlases,
	media: Kind,
	parts: readonly Ingredient[],
): Ingredient[] | null {
	const out: Ingredient[] = []
	for (const part of parts) {
		const value = valueOf(atlases[media].catalog, part)
		if (!value || !TAG_KIND_OF_FAMILY[part.family]) return null
		out.push({ family: part.family, slug: value.slug })
	}
	const sorted = sortParts(out)
	return sorted.length === parts.length ? sorted : null
}

/** What the site says about one tag alone, in one line. */
export function aboutOf(atlases: Atlases, media: Kind, part: Ingredient): string | null {
	const atlas = atlases[media]
	if (part.family === "trope") return pageTropeBySlug(part.slug)?.line ?? null
	const value = valueOf(atlas.catalog, part)
	if (part.family === "mood") {
		const mood = MOODS.find((m) => m.key === value?.id)?.description
		if (mood) return mood
	}
	const said = (kind: Kind) =>
		part.family === "country"
			? copyFor(kind, "country", atlas.ref(part).code?.toLowerCase() ?? "")?.short
			: copyFor(kind, part.family, part.slug)?.short
	// A kind's own words first, then the movies' (both kinds together have none).
	return said(media) ?? said("movie") ?? null
}

export function tagOf(atlases: Atlases, media: Kind, part: Ingredient): RollTag | null {
	const kind = TAG_KIND_OF_FAMILY[part.family]
	if (!kind) return null
	const ref = atlases[media].ref(part)
	return {
		kind,
		key: ref.slug,
		name: ref.label,
		hue: ref.hue ?? null,
		description: aboutOf(atlases, media, part),
	}
}

/** Browse's name for the blend, as a roll's label. */
export function labelOf(atlases: Atlases, media: Kind, sorted: Ingredient[]): string {
	const atlas = atlases[media]
	const decade = sorted.find((part) => part.family === "decade")
	const country = sorted.find((part) => part.family === "country")
	return rollLabel(atlas.name(sorted), {
		tropeSays: sorted
			.filter((part) => part.family === "trope")
			.flatMap((part) => pageTropeBySlug(part.slug)?.say ?? []),
		decade: decade ? atlas.ref(decade).label : null,
		demonym: country ? demonym(atlas.ref(country).code) : null,
	})
}

/**
 * The blend as a roll without its titles. `sorted` must be `canonical`. `label`: a name somebody wrote; without one
 * Browse names the blend.
 */
export function rollOf(atlases: Atlases, media: Kind, sorted: Ingredient[], label?: string): Roll {
	const tags = sorted.flatMap((part) => tagOf(atlases, media, part) ?? [])
	return {
		id: rollId(media, sorted),
		media,
		label: label ?? labelOf(atlases, media, sorted),
		tags,
		hue: tags.find((tag) => tag.hue)?.hue ?? ROLL_PLAIN_HUE,
		href: browsePath(place(media, sorted)),
		titles: [],
	}
}

// ---------------------------------------------------------------------------------------------------------
// Tropes: the catalog's members load once; a trope outside the catalog (one the tag search found) on demand

/**
 * Makes the tropes of these parts readable: the catalog's members, and for a trope with a page outside the catalog
 * its own (Browse keeps the most recently used thousand). Call it before anything counts or reads such a blend.
 */
export async function ensureTropesOf(parts: readonly Ingredient[]): Promise<void> {
	if (!parts.some((part) => part.family === "trope")) return
	await Promise.all([ensureTropes(), ensureWrittenTropes()])
	await Promise.all(
		parts.map(async (part) => {
			if (part.family !== "trope" || tropeBySlug(part.slug)) return
			const trope = pageTropeBySlug(part.slug)
			if (!trope) return
			await Promise.race([
				ensureTropeMember(trope.id).catch(() => undefined),
				new Promise((resolve) => setTimeout(resolve, TROPE_BUDGET_MS)),
			])
		}),
	)
}

// ---------------------------------------------------------------------------------------------------------
// Counting a blend on its tags' row lists

/** A tag's well-known rows, and the same as bits over the kind's popularity order (about 10 KB a tag). */
type TagRows = { rows: readonly number[]; bits: Uint32Array | null }
const TAG_ROWS_KEPT = 1200
const tagRows = new Map<string, TagRows>()
let tagRowsVersion: string | undefined

function tagRowsOf(atlases: Atlases, b: Base, part: Ingredient): TagRows | null {
	const catalog = atlases[b.kind].catalog
	// A trope's members can arrive (the catalog's) or change (one read on demand) under the same snapshot.
	const members =
		part.family === "trope"
			? `|${tropesVersion()}.${extraTropeRevision(valueOf(catalog, part)?.id ?? "")}`
			: ""
	const id = `${b.snap.version}|${b.kind}|${part.family}:${part.slug}${members}`
	// The lists belong to one snapshot; an old snapshot's would only take up memory.
	if (tagRowsVersion !== b.snap.version) {
		tagRows.clear()
		tagRowsVersion = b.snap.version
	}
	const hit = tagRows.get(id)
	if (hit) return hit
	const rows = rowsOf(b, catalog, [part], "us")
	// An empty list may be a trope whose titles aren't read yet: asked again next time.
	if (!rows.length) return { rows, bits: null }
	const made = { rows, bits: null }
	if (tagRows.size >= TAG_ROWS_KEPT) tagRows.clear()
	tagRows.set(id, made)
	return made
}

function bitsOf(b: Base, tag: TagRows): Uint32Array {
	if (!tag.bits) {
		const bits = new Uint32Array(Math.ceil(b.rows.length / 32))
		for (const row of tag.rows) {
			const at = b.rank[row]
			if (at >= 0) bits[at >>> 5] |= 1 << (at & 31)
		}
		tag.bits = bits
	}
	return tag.bits
}

export type Measure = { titles: number; known: number }
const NOTHING: Measure = { titles: 0, known: 0 }
const MEASURES_KEPT = 30_000
const measures = new Map<string, Measure>()

/**
 * How many released well-known titles have every part (`sorted` must be `canonical`), and how many of them most
 * people have heard of. `kept`: a caller's own memo (the pool's build measures tens of thousands of blends once and
 * lets them go); without it the answer is kept here, bounded.
 */
export function measure(
	atlases: Atlases,
	media: Kind,
	sorted: readonly Ingredient[],
	kept: Map<string, Measure> = measures,
): Measure {
	const b = base(media)
	if (!b || !sorted.length) return NOTHING
	const id = `${b.snap.version}|${b.today}|${rollId(media, [...sorted])}`
	const hit = kept.get(id)
	if (hit) return hit
	const lists = sorted.map((part) => tagRowsOf(atlases, b, part))
	let titles = 0
	let known = 0
	if (lists.every((list): list is TagRows => !!list?.rows.length)) {
		lists.sort((x, y) => x.rows.length - y.rows.length)
		const [first, ...others] = lists
		const masks = others.map((other) => bitsOf(b, other))
		const heard = AUDIENCE[media].heard
		for (const row of first.rows) {
			if (!released(b, row)) continue
			const at = b.rank[row]
			let all = true
			for (const mask of masks)
				if (!(mask[at >>> 5] & (1 << (at & 31)))) {
					all = false
					break
				}
			if (!all) continue
			titles++
			if (votesOf(b, row) >= heard) known++
		}
	}
	const out = { titles, known }
	// Nothing counted may be a trope not read yet: only what was found is kept.
	if (titles) {
		if (kept === measures && kept.size >= MEASURES_KEPT) kept.clear()
		kept.set(id, out)
	}
	return out
}

export const reaches = (found: Measure, floor: Floor) =>
	found.titles >= floor.titles && found.known >= floor.known

/** The kinds a blend is looked for in: the roll's own first, then the other, then both together. */
export const MEDIA_ORDER: Record<Kind, readonly Kind[]> = {
	movie: ["movie", "show", "all"],
	show: ["show", "movie", "all"],
	all: ["all", "movie", "show"],
}

/**
 * The roll these parts make when it reaches `floor`, in the first kind of `own`'s order that has it there; null when
 * none has. `kept`: as `measure`.
 */
export function blendAbove(
	atlases: Atlases,
	own: Kind,
	parts: readonly Ingredient[],
	floor: Floor,
	kept?: Map<string, Measure>,
): { media: Kind; sorted: Ingredient[]; found: Measure } | null {
	for (const media of MEDIA_ORDER[own]) {
		const sorted = canonical(atlases, media, parts)
		if (!sorted) continue
		const found = measure(atlases, media, sorted, kept)
		if (reaches(found, floor)) return { media, sorted, found }
	}
	return null
}

/**
 * The roll these parts make when it is full (CHOICE_FLOOR: it fills the page), in the first kind of `own`'s order
 * that has it full. The one rule the dice's deal and the tag menu share.
 */
export const fullBlend = (
	atlases: Atlases,
	own: Kind,
	parts: readonly Ingredient[],
	kept?: Map<string, Measure>,
) => blendAbove(atlases, own, parts, CHOICE_FLOOR, kept)

// ---------------------------------------------------------------------------------------------------------
// A roll's titles

export function rollTitleOf(display: TitleDisplay): RollTitle | null {
	if (!display.poster_path || (display.media_type !== "movie" && display.media_type !== "show"))
		return null
	const score = display.goodwatch_overall_score_normalized_percent
	return {
		media_type: display.media_type,
		tmdb_id: display.tmdb_id,
		title: display.title,
		release_year: display.release_year,
		poster_path: display.poster_path,
		score: score == null ? null : Math.floor(score),
		href: titlePath(display.media_type, display.tmdb_id, display.title),
	}
}

/** A franchise's stem: "The Hunger Games: Catching Fire" and "The Hunger Games" share one. */
export const franchiseOf = (title: string) =>
	title
		.toLowerCase()
		.split(/:| - | – | and the | part /)[0]
		.replace(/\s+(\d+(\.\d+)?|[ivx]+)$/, "")
		.trim()

/** Display fields for any number of keys, in the cards' own batches. A failed batch leaves its titles out. */
export async function displaysOf(keys: readonly number[]): Promise<Map<number, TitleDisplay>> {
	const unique = [...new Set(keys)]
	const batches: number[][] = []
	for (let i = 0; i < unique.length; i += MAX_KEYS) batches.push(unique.slice(i, i + MAX_KEYS))
	const out = new Map<number, TitleDisplay>()
	const maps = await Promise.all(
		batches.map((batch) =>
			getDisplayFields(batch).catch((error) => {
				console.error("Start page: reading display fields failed", error)
				return new Map<number, TitleDisplay>()
			}),
		),
	)
	for (const map of maps) for (const [key, value] of map) out.set(key, value)
	return out
}

const ORDERS_KEPT = 120
const orders = new Map<string, readonly number[]>()

/**
 * The blend's rows as its list goes on after the first titles: released, the ones most people have heard of, then the
 * ones with an audience, then the rest, each tier most popular first.
 */
export function orderedRows(
	atlases: Atlases,
	media: Kind,
	sorted: Ingredient[],
): readonly number[] {
	const b = base(media)
	if (!b) return []
	const id = `${b.snap.version}|${b.today}|${tropesVersion()}|${rollId(media, sorted)}`
	const hit = orders.get(id)
	if (hit) return hit
	const { heard, some } = AUDIENCE[media]
	const tiers: number[][] = [[], [], []]
	const rows = rowsOf(b, atlases[media].catalog, sorted, "us")
		.filter((row) => released(b, row))
		.sort((x, y) => b.rank[x] - b.rank[y])
	for (const row of rows) {
		const votes = votesOf(b, row)
		tiers[votes >= heard ? 0 : votes >= some ? 1 : 2].push(row)
	}
	const ordered = tiers.flat()
	if (orders.size >= ORDERS_KEPT) orders.clear()
	orders.set(id, ordered)
	return ordered
}

/**
 * A blend's first titles: Browse's showcase of the place (its most typical well-known titles, one per series), the
 * ones most people have heard of first, one per franchise; topped up from the page's own list when the showcase is
 * short. `atlas` is read for cards, so hand in a short-lived one (`openAtlas`). `keys` are the titles' snapshot keys,
 * in the titles' order.
 */
export async function firstTitles(
	atlases: Atlases,
	atlas: Places,
	sorted: Ingredient[],
): Promise<{ titles: RollTitle[]; keys: number[] }> {
	const media = atlas.kind
	const b = base(media)
	if (!b) return { titles: [], keys: [] }
	const heard = AUDIENCE[media].heard
	const votes = (key: number) => {
		const row = b.snap.rowOf(key)
		return row < 0 ? 0 : votesOf(b, row)
	}
	const typical = await atlas
		.showcase(sorted, SHOWCASE, { by: "fit", used: new Set() })
		.then((shown) => shown.map((title) => title.card as TitleDisplay))
		.catch((error) => {
			console.error("Start page: a roll's showcase failed", rollId(media, sorted), error)
			return [] as TitleDisplay[]
		})
	const ordered = [
		...typical.filter((card) => votes(card.key) >= heard),
		...typical.filter((card) => votes(card.key) < heard),
	]
	if (ordered.length < ROLL_TITLES + 6) {
		const pointIds = b.snap.columns.pointIds
		const more = orderedRows(atlases, media, sorted)
			.slice(0, ROLL_TITLES * 2)
			.map((row) => pointIds[row])
		const displays = await displaysOf(more)
		for (const key of more) {
			const display = displays.get(key)
			if (display) ordered.push(display)
		}
	}
	const franchises = new Set<string>()
	const keys: number[] = []
	const titles: RollTitle[] = []
	for (const display of ordered) {
		if (titles.length >= ROLL_TITLES) break
		const title = rollTitleOf(display)
		if (!title || keys.includes(display.key)) continue
		const franchise = franchiseOf(title.title)
		if (franchises.has(franchise)) continue
		franchises.add(franchise)
		keys.push(display.key)
		titles.push(title)
	}
	return { titles, keys }
}
