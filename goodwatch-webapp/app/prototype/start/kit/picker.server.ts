// PROTOTYPE (start page, round 4) - throwaway, never merge. Reads only.
// The shared tag picker's read (README.md, "Round 4"): for one tag of one spark, every kind's choices at once (so the
// picker's tabs and its first view need one request), and a search across all kinds that also looks through every
// trope with a page (the tropes hub's index, some 23,000), keeping only blends with real titles.
//
// Owner, round 3: "tropes are missing". Why they were, in round 3's choices (multi.server.ts `loadTagChoices`):
//  1. the answer was capped at 24 (30 in variant k) with two thirds for the tag's own kind, so a mood's list ended
//     with two to four tropes, below the fold;
//  2. a spark that already had a trope got none in its other tags and none to add (two tropes were never combined);
//  3. the vocabulary was the 43 catalog tropes the first pool deals, of 119 in the catalog and 23,000 with a page.
// Here: no cap (a kind's whole list, a tab each), tropes have a fixed share of the first view, two tropes combine
// (with a tidied name), the whole catalog is listed, and the search reaches every trope with a page.
//
// It builds on `loadTagChoices` (one call per kind, each cached there) and never changes multi.server.ts.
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
import { TROPES, tropeBySlug } from "~/domain/tropes/catalog"
import { isCrudeTrope } from "~/domain/tropes/crude"
import { norm } from "~/domain/tropes/search-words"
import { breathe } from "~/server/browse/breathe"
import { base, released, rowsOf, valueOf, votesOf } from "~/server/browse/rows.server"
import { ensureTropeMember } from "~/server/browse/trope-members.server"
import { tropesHub } from "~/server/browse/tropes-hub/data.server"
import { ensureTropes } from "~/server/browse/tropes.server"
import { ensureWrittenTropes, pageTropeBySlug } from "~/server/browse/written-tropes.server"
import { type LinePart, composeLine, tidyLabel } from "./lines"
import { DULL_TROPES } from "./mixes"
import { loadTagChoices, multiEntries } from "./multi.server"
import { type Atlases, PART_KIND, TIERS, parseSparkId, partOf, readyPool, sparkId } from "./sparks.server"
import type { PickerChoice, SparkPartKind, TagChoice, TagPickerResponse } from "./types"

/** The picker's tabs, in order. */
export const PICKER_KINDS: readonly SparkPartKind[] = ["mood", "trope", "genre", "era", "place", "theme", "style"]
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
/** A listed choice needs this many released well-known titles, this many most people have heard of (round 3's floor). */
const LIST_TITLES = 20
const LIST_KNOWN = 6
/** A trope somebody searched for: the floor a spark needs to answer at all (sparks.server.ts MIN_TITLES, MIN_KNOWN). */
const SEARCH_TITLES = 12
const SEARCH_KNOWN = 6
const PLAIN_HUE = "#fbbf24"
/** The first view: how many of each kind, of 12. What a kind can't fill goes to the others in turn. */
const BEST = 12
const BEST_SHARE: Record<SparkPartKind, number> = { trope: 4, mood: 3, genre: 2, era: 1, place: 1, theme: 1, style: 0 }
/** A search answers at most this many, this many of them tropes found beyond the lists. */
const SEARCH_LIMIT = 24
const DEEP_TROPES = 14
const DEEP_BUDGET_MS = 1800
const HUB_BUDGET_MS = 1200

const wait = <T>(ms: number, value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))
const token = (p: Ingredient) => `${p.family}:${p.slug}`

// ---------------------------------------------------------------------------------------------------------
// Tropes outside the catalog: their titles are read when a spark or a search names one

/** A trope the picker may offer: no endings, no spoilers by nature, no crude names. */
const offered = (t: { id: string; group: string | null; spoilersOff: boolean }) =>
	t.group !== "endings" && !t.spoilersOff && !isCrudeTrope(t.id)

/**
 * Makes a spark id's tropes readable: the catalog's members, and for a trope outside the catalog (one the search
 * found) its own. The spark and tag choices routes call it first, so such a spark answers like any other.
 */
export async function ensureSparkTropes(id: string): Promise<void> {
	const parsed = parseSparkId(id)
	if (!parsed?.parts.some((p) => p.family === "trope")) return
	await Promise.all([ensureTropes(), ensureWrittenTropes()])
	await Promise.all(
		parsed.parts.map(async (p) => {
			if (p.family !== "trope" || tropeBySlug(p.slug)) return
			const t = pageTropeBySlug(p.slug)
			if (t) await Promise.race([ensureTropeMember(t.id).catch(() => undefined), wait(4000, undefined)])
		}),
	)
}

/**
 * Browse says two tropes as "Movies with a red herring with an unreliable narrator"; a spark says "...with a red
 * herring and an unreliable narrator". Any other label comes back as it is.
 */
export function tidyTwoTropes(label: string, slugs: readonly string[]): string {
	const says = slugs.flatMap((slug) => pageTropeBySlug(slug)?.say ?? [])
	if (says.length !== 2 || !says.every((say) => say.startsWith("with "))) return label
	for (const [a, b] of [says, [says[1], says[0]]])
		if (label.includes(`${a} ${b}`)) return label.replace(`${a} ${b}`, `${a} and ${b.slice(5)}`)
	return label
}
const tropeSlugsOf = (id: string) =>
	(parseSparkId(id)?.parts ?? []).filter((p) => p.family === "trope").map((p) => p.slug)
/** A spark's label with two tropes said as one phrase. */
export const tidySparkLabel = (id: string, label: string) => {
	const slugs = tropeSlugsOf(id)
	return slugs.length === 2 ? tidyTwoTropes(label, slugs) : label
}

// ---------------------------------------------------------------------------------------------------------
// Counting a blend (as multi.server.ts does, on the parts' own row lists)

type Part = { rows: number[]; set: Set<number> | null }
const partRows = new Map<string, Part>()
const measured = new Map<string, { titles: number; known: number }>()
let measuredFor = ""

function partOfRows(atlases: Atlases, media: Kind, p: Ingredient): Part | null {
	const b = base(media)
	if (!b) return null
	const id = `${b.snap.version}|${media}|${token(p)}`
	let part = partRows.get(id)
	if (!part) {
		part = { rows: rowsOf(b, atlases[media].catalog, [p], "us"), set: null }
		// An empty list may be a trope whose titles aren't read yet: asked again next time.
		if (!part.rows.length) return part
		if (partRows.size > 3000) partRows.clear()
		partRows.set(id, part)
	}
	return part
}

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
			if (!others.every((other) => (other.set as Set<number>).has(r))) continue
			titles++
			if (votesOf(b, r) >= heard) known++
		}
	}
	const out = { titles, known }
	// Nothing counted may be a trope not read yet: only what was found is kept.
	if (titles) {
		if (measured.size > 100_000) measured.clear()
		measured.set(id, out)
	}
	return out
}

// ---------------------------------------------------------------------------------------------------------
// A blend as a choice

const shortDecade = (label: string) => (/^19\d0s$/.test(label) ? label.slice(2) : label)

/** The blend's name as a spark says it (multi.server.ts `nameOf`, plus two tropes as one phrase). */
function nameOf(atlases: Atlases, media: Kind, sorted: Ingredient[]): string {
	const atlas = atlases[media]
	let label = tidyLabel(atlas.name(sorted))
	const tropes = sorted.filter((p) => p.family === "trope")
	if (tropes.length === 2)
		label = tidyTwoTropes(
			label,
			tropes.map((p) => p.slug),
		)
	const decade = sorted.find((p) => p.family === "decade")
	if (decade && tropes.length) {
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

/** What the site says about one tag alone. */
function aboutOf(atlases: Atlases, media: Kind, p: Ingredient): string | null {
	const atlas = atlases[media]
	if (p.family === "trope") return pageTropeBySlug(p.slug)?.line ?? null
	const ref = atlas.ref(p)
	const said = (kind: Kind) =>
		p.family === "country"
			? copyFor(kind, "country", ref.code?.toLowerCase() ?? "")?.short
			: copyFor(kind, p.family, p.slug)?.short
	return partOf(atlas, p)?.description ?? said(media) ?? said("movie") ?? null
}

function linePartsOf(atlases: Atlases, media: Kind, ingredients: readonly Ingredient[]): LinePart[] {
	const atlas = atlases[media]
	return ingredients.flatMap((p): LinePart[] => {
		const part = partOf(atlas, p)
		if (!part) return []
		const ref = atlas.ref(p)
		return [
			{
				kind: part.kind,
				key: part.key,
				name: part.name,
				sentence: aboutOf(atlases, media, p),
				adjective: p.family === "country" ? demonym(ref.code) : null,
			},
		]
	})
}

type Found = { media: Kind; sorted: Ingredient[]; id: string; known: number }

/** The spark these parts make, in the first kind (the spark's own first) that has enough titles. */
function blendOf(
	atlases: Atlases,
	own: Kind,
	parts: readonly Ingredient[],
	floor: { titles: number; known: number },
): Found | null {
	for (const media of MEDIA_ORDER[own]) {
		const sorted = canonical(atlases, media, parts)
		if (!sorted) continue
		const { titles, known } = measure(atlases, media, sorted)
		if (titles >= floor.titles && known >= floor.known)
			return { media, sorted, id: sparkId(media, sorted), known }
	}
	return null
}

function choiceOf(atlases: Atlases, found: Found, word: Ingredient): PickerChoice | null {
	const atlas = atlases[found.media]
	const parts = found.sorted.flatMap((p) => partOf(atlas, p) ?? [])
	const value = valueOf(atlas.catalog, word)
	const part = value ? partOf(atlas, { family: word.family, slug: value.slug }) : null
	if (!part || parts.length !== found.sorted.length) return null
	const pooled = multiEntries()?.get(found.id)
	const label = pooled?.label ?? nameOf(atlases, found.media, found.sorted)
	return {
		sparkId: found.id,
		media: found.media,
		part: { kind: part.kind, key: part.key, name: part.name, hue: part.hue },
		label,
		line: pooled?.line ?? composeLine(linePartsOf(atlases, found.media, found.sorted), found.id, label),
		hue: pooled?.hue ?? parts.find((p) => p.hue)?.hue ?? PLAIN_HUE,
		href: pooled?.href ?? browsePath(place(found.media, found.sorted)),
		parts: parts.map((p) => ({ kind: p.kind, key: p.key, name: p.name, hue: p.hue })),
		written: false,
		about: aboutOf(atlases, found.media, { family: word.family, slug: value?.slug ?? word.slug }),
	}
}

/** Trope pairs that say one thing twice, with the tags that stay. */
const SAME_THING = new Set(
	[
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
		"trope:chekhovs-gun+trope:chekhovs-gunman",
		"trope:chekhovs-gun+trope:chekhovs-skill",
		"trope:chekhovs-gunman+trope:chekhovs-skill",
		"trope:mama-bear+trope:papa-wolf",
	].flatMap((pair) => {
		const [a, b] = pair.split("+")
		return [`${a}+${b}`, `${b}+${a}`]
	}),
)
const saysTwice = (keep: readonly Ingredient[], word: Ingredient) =>
	keep.some((p) => SAME_THING.has(`${token(p)}+${token(word)}`))

// ---------------------------------------------------------------------------------------------------------
// The whole picker for one tag (no search)

/** A choice as a search reads it: its name, other words people type for it, and the site's line about it. */
type SearchText = { name: string; squashed: string; alias: string; about: string }

type Whole = {
	at: number
	media: Kind
	own: Ingredient[]
	keep: Ingredient[]
	/** Two or three tags, always: false when nothing can change here. */
	open: boolean
	atlases: Atlases
	response: TagPickerResponse
	/** How well known each choice's spark is, by `sparkId`. */
	known: Map<string, number>
	/** What a search reads of each choice, by `sparkId`. */
	text: Map<string, SearchText>
}
const wholes = new Map<string, Whole>()
const WHOLE_TTL_MS = 10 * 60_000
const NOTHING: TagPickerResponse = {
	spark: null,
	slot: null,
	q: "",
	kinds: [],
	choices: [],
	best: [],
	remove: null,
	deep: false,
}

const withAbout = (atlases: Atlases, choice: TagChoice): PickerChoice => ({
	...choice,
	label: tidySparkLabel(choice.sparkId, choice.label),
	about: aboutOf(atlases, choice.media, { family: FAMILY_OF[choice.part.kind], slug: choice.part.key }),
})

async function wholeOf(id: string, slot: number | "add"): Promise<Whole | null> {
	await ensureSparkTropes(id)
	const first = await readyPool()
	const parsed = parseSparkId(id)
	if (!first || !parsed) return null
	const cacheId = `${first.key}|${first.complete}|${id}|${slot}`
	const hit = wholes.get(cacheId)
	if (hit && Date.now() - hit.at < WHOLE_TTL_MS) return hit
	const atlases = first.atlases
	// Round 3's read, one kind at a time, uncapped: a kind's whole list (60 is its most).
	const lists = new Map<SparkPartKind, PickerChoice[]>()
	let head: Pick<TagPickerResponse, "spark" | "remove"> | null = null
	for (const kind of PICKER_KINDS) {
		const answer = await loadTagChoices({ id, slot, kind, limit: 60 })
		if (!answer.spark) return null
		head ??= { spark: answer.spark, remove: answer.remove }
		if (answer.choices.length)
			lists.set(
				kind,
				answer.choices.map((choice) => withAbout(atlases, choice)),
			)
	}
	if (!head?.spark) return null
	const own = canonical(atlases, parsed.media, parsed.parts) ?? parsed.parts
	const keep = slot === "add" ? own : own.filter((_, i) => i !== slot)
	const size = keep.length + 1
	const open = size >= 2 && size <= 3 && (slot === "add" || (slot >= 0 && slot < own.length))
	const known = new Map<string, number>()

	if (open) {
		// Tropes: the whole catalog (round 3 listed the 43 its first pool deals), and with a trope that stays too.
		const listed = new Set((lists.get("trope") ?? []).map((choice) => choice.part.key))
		const more: { choice: PickerChoice; rank: number }[] = []
		for (const trope of TROPES) {
			await breathe()
			if (!offered(trope) || listed.has(trope.slug)) continue
			const word: Ingredient = { family: "trope", slug: trope.slug }
			if (own.some((p) => token(p) === token(word)) || saysTwice(keep, word)) continue
			const found = blendOf(atlases, parsed.media, [...keep, word], { titles: LIST_TITLES, known: LIST_KNOWN })
			if (!found || found.sorted.length !== size) continue
			const choice = choiceOf(atlases, found, word)
			if (choice) more.push({ choice, rank: (DULL_TROPES.has(trope.id) ? 0 : 1e9) + found.known })
		}
		if (more.length) {
			more.sort((a, b) => b.rank - a.rank || a.choice.part.name.localeCompare(b.choice.part.name))
			lists.set("trope", [...(lists.get("trope") ?? []), ...more.map((x) => x.choice)])
		}
	}

	const kinds = PICKER_KINDS.filter((kind) => lists.get(kind)?.length)
	const choices = kinds.flatMap((kind) => lists.get(kind) ?? [])
	const text: Whole["text"] = new Map()
	for (const choice of choices) {
		const parts = parseSparkId(choice.sparkId)?.parts
		known.set(choice.sparkId, parts ? measure(atlases, choice.media, parts).known : 0)
		const name = norm(choice.part.name)
		const code =
			choice.part.kind === "place"
				? atlases[choice.media].ref({ family: "country", slug: choice.part.key }).code
				: undefined
		text.set(choice.sparkId, {
			name,
			squashed: name.replace(/ /g, ""),
			alias: norm(`${demonym(code) ?? ""} ${ALIASES[`${choice.part.kind}:${choice.part.key}`] ?? ""}`),
			about: norm(choice.about ?? ""),
		})
	}

	// The first view: each kind's share of twelve. Moods and decades (listed in the site's order and by year) by how
	// well known their sparks are; the other kinds in their list's order, which is already the best first (tropes: the
	// ones whose name says itself, then the fullest, the catalog's insider ones last).
	const ranked = new Map(
		kinds.map((kind) => [
			kind,
			kind === "mood" || kind === "era"
				? [...(lists.get(kind) ?? [])].sort(
						(a, b) =>
							Number(b.written) - Number(a.written) ||
							(known.get(b.sparkId) ?? 0) - (known.get(a.sparkId) ?? 0),
					)
				: (lists.get(kind) ?? []),
		]),
	)
	const slotKind = slot === "add" ? null : (PART_KIND[own[slot]?.family] ?? null)
	const taken = new Map<SparkPartKind, number>()
	let total = 0
	const take = (kind: SparkPartKind, n: number) => {
		const have = taken.get(kind) ?? 0
		const got = Math.max(0, Math.min(n, (ranked.get(kind)?.length ?? 0) - have, BEST - total))
		taken.set(kind, have + got)
		total += got
		return got
	}
	// The tag's own kind first (a mood is most often swapped for a mood), tropes never below their share.
	if (slotKind) take(slotKind, Math.max(BEST_SHARE[slotKind], 4))
	for (const kind of kinds) if (kind !== slotKind) take(kind, BEST_SHARE[kind])
	for (let round = 0; total < BEST && round < BEST; round++) {
		let got = 0
		for (const kind of kinds) got += take(kind, 1)
		if (!got) break
	}
	const best = kinds.flatMap((kind) =>
		(ranked.get(kind) ?? []).slice(0, taken.get(kind) ?? 0).map((choice) => choice.sparkId),
	)

	const whole: Whole = {
		at: Date.now(),
		media: parsed.media,
		own,
		keep,
		open,
		atlases,
		response: { spark: head.spark, slot, q: "", kinds, choices, best, remove: head.remove, deep: false },
		known,
		text,
	}
	if (wholes.size > 400) wholes.clear()
	wholes.set(cacheId, whole)
	return whole
}

/** Words people type for a tag that its name doesn't hold. */
const ALIASES: Record<string, string> = {
	"genre:science-fiction": "sci fi scifi sf",
	"genre:sci-fi-fantasy": "scifi sf science fiction",
	"genre:romance": "romcom love",
	"genre:animation": "animated cartoon anime",
	"genre:documentary": "docs true",
	"genre:crime": "heist gangster mafia detective",
	"genre:horror": "scary",
	"genre:comedy": "funny",
	"mood:funny": "comedy laugh",
	"mood:scary": "horror creepy",
	"mood:sad": "cry tearjerker",
	"mood:cozy": "comfort feel good feelgood warm",
	"mood:trippy": "mind bending mindbending weird surreal",
	"mood:tense": "suspense",
	"era:1960s": "sixties",
	"era:1970s": "seventies",
	"era:1980s": "eighties",
	"era:1990s": "nineties",
	"era:2000s": "noughties 00s",
	"place:united-kingdom": "uk england",
	"place:south-korea": "k drama kdrama",
	"place:japan": "anime",
	"trope:time-travel": "time loop",
	"trope:unreliable-narrator": "twist",
}

// ---------------------------------------------------------------------------------------------------------
// The search

const searches = new Map<string, TagPickerResponse>()

/** How well a choice's own words answer the search: 0 for not at all. */
function nameScore(text: SearchText, q: string, squashedQ: string): number {
	if (text.name === q) return 100
	if (text.name.startsWith(q)) return 80
	if (` ${text.alias}`.includes(` ${q}`)) return 70
	if (` ${text.name}`.includes(` ${q}`)) return 60
	if (text.name.includes(q) || (squashedQ.length >= 3 && text.squashed.includes(squashedQ))) return 45
	if (q.length >= 4 && ` ${text.about}`.includes(` ${q}`)) return 20
	return 0
}

async function searchOf(whole: Whole, id: string, slot: number | "add", query: string): Promise<TagPickerResponse> {
	const q = norm(query).slice(0, 60)
	const cacheId = `${whole.at}|${id}|${slot}|${q}`
	const hit = searches.get(cacheId)
	if (hit) return hit
	const squashedQ = q.replace(/ /g, "")
	const scored: { choice: PickerChoice; score: number }[] = []
	for (const choice of whole.response.choices) {
		const text = whole.text.get(choice.sparkId)
		const score = text ? nameScore(text, q, squashedQ) : 0
		if (score) scored.push({ choice, score: score + Math.min(9, (whole.known.get(choice.sparkId) ?? 0) / 40) })
	}

	// Every trope with a page: the hub's own search (names first, then one-liners, typos forgiven), best known first.
	let deep = false
	if (whole.open && q.length >= 3) {
		const hub = await Promise.race([tropesHub().catch(() => null), wait(HUB_BUDGET_MS, null)])
		if (hub) {
			deep = true
			const kind = whole.media
			const listed = new Set(
				whole.response.choices.filter((c) => c.part.kind === "trope").map((c) => c.part.key),
			)
			const ownSlugs = new Set(whole.own.filter((p) => p.family === "trope").map((p) => p.slug))
			const found = hub.search.search(query, {
				prior: hub.prior[kind],
				limit: 60,
				allow: (i) => {
					const e = hub.entries[i]
					return (
						e.known[kind] >= SEARCH_KNOWN &&
						e.leads &&
						!e.ends &&
						!e.covered &&
						offered(e.t) &&
						!listed.has(e.t.slug) &&
						!ownSlugs.has(e.t.slug)
					)
				},
			})
			// Only tropes whose own words hold every word typed: the hub forgives typos ("heist" also finds "atheist"),
			// which reads as noise in a short list.
			const words = q.split(" ")
			const holds = (e: (typeof hub.entries)[number]) => {
				const said = ` ${norm(`${e.t.label} ${e.t.say} ${e.t.line}`)}`
				if (words.every((w) => said.includes(` ${w}`))) return true
				// "redherring": the name from one of its words on, without the spaces.
				const name = norm(e.t.label).split(" ")
				return squashedQ.length >= 4 && name.some((_, i) => name.slice(i).join("").startsWith(squashedQ))
			}
			const entries = (found.loose ? [] : found.hits)
				.map((h) => hub.entries[h.i])
				.filter(holds)
				.slice(0, DEEP_TROPES)
			await Promise.race([
				Promise.all(entries.map((e) => (e.catalogued ? undefined : ensureTropeMember(e.t.id).catch(() => undefined)))),
				wait(DEEP_BUDGET_MS, undefined),
			])
			const size = whole.keep.length + 1
			entries.forEach((e, at) => {
				const word: Ingredient = { family: "trope", slug: e.t.slug }
				if (saysTwice(whole.keep, word)) return
				const blend = blendOf(whole.atlases, whole.media, [...whole.keep, word], {
					titles: SEARCH_TITLES,
					known: SEARCH_KNOWN,
				})
				if (!blend || blend.sorted.length !== size) return
				const choice = choiceOf(whole.atlases, blend, word)
				// After the listed tags whose name answers, in the hub's order.
				if (choice) scored.push({ choice, score: 40 - at })
			})
		}
	}

	scored.sort(
		(a, b) =>
			b.score - a.score ||
			PICKER_KINDS.indexOf(a.choice.part.kind) - PICKER_KINDS.indexOf(b.choice.part.kind) ||
			a.choice.part.name.localeCompare(b.choice.part.name),
	)
	const choices = scored.slice(0, SEARCH_LIMIT).map((x) => x.choice)
	const out: TagPickerResponse = {
		...whole.response,
		q,
		kinds: PICKER_KINDS.filter((kind) => choices.some((c) => c.part.kind === kind)),
		choices,
		best: [],
		deep,
	}
	// An answer without the deep search is asked again (the index loads once, in a few seconds).
	if (deep || !whole.open || q.length < 3) {
		if (searches.size > 1500) searches.clear()
		searches.set(cacheId, out)
	}
	return out
}

/**
 * `<TagPicker>`'s read: `/prototype/start-tag-choices?view=picker&id=&slot=[&q=]`. Without `q`, every kind's choices
 * and the first view; with `q`, the matches across all kinds, tropes with a page included. Never throws.
 */
export async function loadTagPicker(options: {
	id: string
	slot: number | "add"
	q?: string | null
}): Promise<TagPickerResponse> {
	try {
		const whole = await wholeOf(options.id, options.slot)
		if (!whole) return NOTHING
		// The tropes index loads on the picker's first opening, so the first search finds it ready.
		void tropesHub().catch(() => null)
		const q = (options.q ?? "").trim()
		return q ? await searchOf(whole, options.id, options.slot, q) : whole.response
	} catch (error) {
		console.error("Start prototype: the tag picker's read failed", error)
		return NOTHING
	}
}
