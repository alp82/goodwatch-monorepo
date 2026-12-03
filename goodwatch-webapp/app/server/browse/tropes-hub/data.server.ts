// The tropes page's data, in memory: every trope with a page, what it's called and what it is (the catalog and the
// written profiles), and the facts of the data file (index-format.ts): how many well-known titles carry it, which ones
// people know best, how often it's bent, what its titles feel like, how TV Tropes' description opens. The only module
// that prepares the index. It reads a published Redis version or the shipped file, in slices. With neither,
// the page shows the hand-written index.
import { readFile } from "node:fs/promises"
import path from "node:path"
import { type Kind, ing } from "~/domain/browse/address"
import type { TraitWord } from "~/domain/browse/types"
import { FAMILY_COLOR } from "~/domain/fingerprint-effects/palette"
import { familyOf } from "~/domain/fingerprint-families"
import { type PageTrope, TROPES, tropeColor } from "~/domain/tropes/catalog"
import { isCovered } from "~/domain/tropes/covered"
import { isCrudeTrope } from "~/domain/tropes/crude"
import { explainedOpening } from "~/domain/tropes/explains"
import {
	type HubRow,
	type HubTitle,
	type HubTrope,
	distinctFeels,
	letterOf,
	sortName,
} from "~/domain/tropes/hub"
import { type TwistBand, twistBand } from "~/domain/tropes/pages"
import { mayLead } from "~/domain/tropes/sensitive"
import { type TextLink, type TropeLinkTo, overlay, resolveLinks } from "~/domain/tropes/text-links"
import { adjective, label as scoreLabel, meaning } from "~/server/taste-portrait/words.server"
import { sortInSlices, timeSlice } from "~/server/time-slice"
import { getRedisCluster } from "~/utils/cache"
import { parseTitleKey } from "~/utils/title-key"
import { traitSlug } from "../rows.server"
import { ensureWrittenTropes, pageTropes } from "../written-tropes.server"
import { decodeTropeIndex, tropeIndexLoader } from "./artifact.server"
import type { IndexTitle, TropeIndexFile } from "./index-format"
import { TextSearch } from "./text-search"

const FILE = path.join(process.cwd(), "server-data", "trope-index.jsonl.gz")

/** The order of the kinds in the file's `usual` and `feels`. */
const KIND_AT: Record<Kind, 0 | 1 | 2> = { movie: 0, show: 1, all: 2 }
const mediaOf = (t: IndexTitle) => parseTitleKey(t[0]).mediaType

export interface Entry {
	t: PageTrope
	/** Hand-written: one of the best known. */
	catalogued: boolean
	/** May lead a spotlight, a group or a rail. */
	leads: boolean
	/** Gives away how a story ends. */
	ends: boolean
	/** Its name is covered while browsing. */
	covered: boolean
	color: string
	sort: string
	letter: string
	known: Record<Kind, number>
	twist: TwistBand
	/** TV Tropes' opening, where it explains the trope. */
	opening: string | null
	/** Its links to other Main pages, by the name each link uses. */
	links?: TextLink[]
	/** Its place in the packed facts (`Packed`). */
	at: number
}

/**
 * What 23,000 tropes have many numbers of, packed: as an array or an object per trope they take some forty megabytes.
 */
interface Packed {
	/** Every trope's best-known titles (positions in `titles`), movies then shows, one trope after the other. */
	titles: Uint16Array
	/** Two per trope: where its movies and its shows end. */
	titleEnds: Uint32Array
	/** Per trope, kind and rank: the score's position plus one (0 for none), and its average times ten. */
	feelScores: Uint8Array
	feelValues: Uint8Array
}
const KINDS = 3
const FEELS = 4
const feelAt = (trope: number, kind: number, rank: number) => (trope * KINDS + kind) * FEELS + rank

async function packed(
	tropes: TropeIndexFile["tropes"],
	titles: IndexTitle[],
	slice: ReturnType<typeof timeSlice>,
): Promise<Packed> {
	if (titles.length > 0xffff) throw new Error("Trope index: too many titles")
	const out: Packed = {
		titles: new Uint16Array(tropes.reduce((n, t) => n + t.titles.length, 0)),
		titleEnds: new Uint32Array(tropes.length * 2),
		feelScores: new Uint8Array(tropes.length * KINDS * FEELS),
		feelValues: new Uint8Array(tropes.length * KINDS * FEELS),
	}
	let end = 0
	for (const [i, t] of tropes.entries()) {
		if (slice.due()) await slice.pause()
		for (const [half, media] of (["movie", "show"] as const).entries()) {
			const list = t.titles.filter((at) => mediaOf(titles[at]) === media)
			out.titles.set(list, end)
			end += list.length
			out.titleEnds[i * 2 + half] = end
		}
		t.feels?.forEach((feels, kind) =>
			feels.slice(0, FEELS).forEach(([score, average], rank) => {
				out.feelScores[feelAt(i, kind, rank)] = score + 1
				out.feelValues[feelAt(i, kind, rank)] = Math.round(average * 10)
			}),
		)
	}
	return out
}

export interface Hub {
	/** Page IDs in lower case: TV Tropes reads a page name in any case ("Disproportionateretribution"). */
	byName: Map<string, Entry>
	header: TropeIndexFile["header"]
	titles: IndexTitle[]
	packed: Packed
	entries: Entry[]
	byId: Map<string, Entry>
	bySlug: Map<string, Entry>
	/** The tropes with a well-known title of the kind, best known first. */
	known: Record<Kind, Entry[]>
	/** Over `entries`, by position. */
	search: TextSearch
	prior: Record<Kind, Float32Array>
	/** The titles to start from, best known first (`all`: movies and shows by turns). */
	startTitles: Record<Kind, IndexTitle[]>
	/** Over the pickable titles, which are the first of `titles`. */
	titleSearch: TextSearch
}

function entryOf(
	t: PageTrope,
	f: TropeIndexFile["tropes"][number],
	at: number,
	catalogued: boolean,
): Entry {
	const opening = explainedOpening(t.label, f.opening)
	const links =
		opening && f.opening && f.links ? overlay(opening, [{ text: f.opening, links: f.links }]) : []
	return {
		t,
		catalogued,
		leads: mayLead(t),
		ends: t.spoilersOff || t.group === "endings",
		covered: isCrudeTrope(t.id) || isCovered({ group: t.group }, "browse"),
		color: tropeColor(t),
		sort: sortName(t.label),
		letter: letterOf(t.label),
		known: { movie: f.known[0], show: f.known[1], all: f.known[0] + f.known[1] },
		twist: twistBand(f.bent / 100),
		opening,
		...(links.length ? { links } : {}),
		at,
	}
}

/** Movies and shows by turns: both lists are best known first. */
const byTurns = <T>(movies: T[], shows: T[]): T[] =>
	Array.from({ length: Math.max(movies.length, shows.length) }, (_, i) => [
		...movies.slice(i, i + 1),
		...shows.slice(i, i + 1),
	]).flat()

async function prepare({ header, titles, tropes }: TropeIndexFile): Promise<Hub> {
	await ensureWrittenTropes()
	const slice = timeSlice()
	const pages = new Map(pageTropes().map((t) => [t.id, t]))
	const catalog = new Set(TROPES.map((t) => t.id))
	const entries: Entry[] = []
	for (const [at, f] of tropes.entries()) {
		if (slice.due()) await slice.pause()
		const t = pages.get(f.id)
		if (t) entries.push(entryOf(t, f, at, catalog.has(t.id)))
	}
	if (!entries.length) throw new Error("Trope index: no trope with a page")
	const known = async (kind: Kind) =>
		sortInSlices(
			entries.filter((e) => e.known[kind] > 0),
			(a, b) => b.known[kind] - a.known[kind] || (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0),
			slice,
		)
	const prior = (kind: Kind) =>
		Float32Array.from(entries, (e) => 2.2 * Math.log10(e.known[kind] + 1))
	const pickable = titles.filter((t) => t[4])
	if (titles.slice(0, pickable.length).some((t) => !t[4]))
		throw new Error("Trope index: the pickable titles don't come first")
	const movies = pickable.filter((t) => mediaOf(t) === "movie")
	const shows = pickable.filter((t) => mediaOf(t) === "show")
	return {
		header,
		titles,
		packed: await packed(tropes, titles, slice),
		entries,
		byId: new Map(entries.map((e) => [e.t.id, e])),
		byName: new Map(entries.map((e) => [e.t.id.toLowerCase(), e])),
		bySlug: new Map(entries.map((e) => [e.t.slug, e])),
		known: { movie: await known("movie"), show: await known("show"), all: await known("all") },
		search: await TextSearch.of(
			entries.map((e) => e.t),
			slice,
		),
		prior: { movie: prior("movie"), show: prior("show"), all: prior("all") },
		startTitles: { movie: movies, show: shows, all: byTurns(movies, shows) },
		titleSearch: await TextSearch.of(
			titles
				.slice(0, pickable.length)
				.map(([, label, year]) => ({ label, line: "", say: year ? String(year) : "" })),
			slice,
		),
	}
}

async function readShipped() {
	let built: string | null = null
	try {
		const index = await decodeTropeIndex(await readFile(FILE))
		built = index.header.built
		return { value: await prepare(index), built }
	} catch (error) {
		console.error("Trope index unavailable", error)
		return { value: null, built }
	}
}

const loader = tropeIndexLoader({
	redis: getRedisCluster,
	fallback: readShipped,
	pageIds: async () => {
		await ensureWrittenTropes()
		return pageTropes().map(({ id }) => id)
	},
	prepare,
	onError: (error) => console.error("Trope index Redis refresh failed", error),
})
export const tropesHub = loader.get

// ---------------------------------------------------------------------------------------------------------
// A trope as the page shows it

export const hubTitle = (t: IndexTitle): HubTitle => ({
	key: t[0],
	media: mediaOf(t),
	title: t[1],
	year: t[2],
	poster: t[3],
})

export function rowOf(e: Entry, kind: Kind): HubRow {
	return {
		id: e.t.id,
		slug: e.t.slug,
		label: e.t.label,
		line: e.t.line,
		group: e.t.group,
		color: e.color,
		n: e.known[kind],
		twist: e.twist,
		...(e.ends ? { ends: true as const } : {}),
	}
}

/** The kind a trope is told for: the one asked for, or the other one where it has no titles of this one. */
export function kindOfEntry(e: Entry, kind: Kind): { kind: Kind; only?: "movie" | "show" } {
	if (kind === "all" || e.known[kind] > 0) return { kind }
	const only = kind === "movie" ? "show" : "movie"
	return { kind: only, only }
}

/** What the kind's titles with the trope feel like: the scores furthest above the kind's usual, as words. */
export function feelsOf(hub: Hub, e: Entry, kind: Kind): TraitWord[] {
	const usual = hub.header.usual[KIND_AT[kind]]
	const { feelScores, feelValues } = hub.packed
	const ranks = Array.from({ length: FEELS }, (_, rank) => feelAt(e.at, KIND_AT[kind], rank))
	return distinctFeels(
		ranks.flatMap((i): TraitWord[] => {
			const at = feelScores[i] - 1
			if (at < 0) return []
			const key = hub.header.scores[at]
			const family = familyOf(key)
			return family
				? [
						{
							key,
							word: adjective(key),
							label: scoreLabel(key),
							family,
							color: FAMILY_COLOR[family],
							dir: "more",
							value: feelValues[i] / 10,
							base: usual[at],
							meaning: meaning(key),
							part: ing("trait", traitSlug(key)),
						},
					]
				: []
		}),
	)
}

/**
 * The titles a trope is named with: the ones people know best. `used`: the titles the page already names, which come
 * last, so one page doesn't say "Inception" under every trope.
 */
export function seenOf(hub: Hub, e: Entry, kind: Kind, n: number, used?: Set<number>): HubTitle[] {
	const { titles, titleEnds } = hub.packed
	const from = e.at ? titleEnds[e.at * 2 - 1] : 0
	const movies = [...titles.subarray(from, titleEnds[e.at * 2])]
	const shows = [...titles.subarray(titleEnds[e.at * 2], titleEnds[e.at * 2 + 1])]
	const list = kind === "movie" ? movies : kind === "show" ? shows : byTurns(movies, shows)
	const ordered = used
		? [...list.filter((i) => !used.has(i)), ...list.filter((i) => used.has(i))]
		: list
	// A remake shares its name with the original: one "Moana" is enough.
	const names = new Set<string>()
	const out: HubTitle[] = []
	for (const i of ordered) {
		if (out.length >= n) break
		const t = hub.titles[i]
		if (names.has(t[1])) continue
		names.add(t[1])
		used?.add(i)
		out.push(hubTitle(t))
	}
	return out
}

/**
 * Where a link to a page goes from a page of the kind: the trope's page, when it has written text (every trope of the
 * index has) and a well-known title of the kind. Never the trope `self`.
 */
export function linkTarget(hub: Hub, kind: Kind, self?: string) {
	return (page: string): { slug: string; color: string } | null => {
		const e = hub.byId.get(page) ?? hub.byName.get(page.toLowerCase())
		return e && e.t.id !== self && e.known[kind] > 0 ? { slug: e.t.slug, color: e.color } : null
	}
}

/** A trope's opening with the links that lead somewhere from a page of the kind. */
export function openingOf(
	hub: Hub,
	e: Entry,
	kind: Kind,
): { opening: string | null; openingLinks?: TropeLinkTo[] } {
	const links: TropeLinkTo[] = resolveLinks(e.links, linkTarget(hub, kind, e.t.id))
	return { opening: e.opening, ...(links.length ? { openingLinks: links } : {}) }
}

export const tropeOf = (
	hub: Hub,
	e: Entry,
	kind: Kind,
	seen: number,
	used?: Set<number>,
): HubTrope => ({
	...rowOf(e, kind),
	...openingOf(hub, e, kind),
	seen: seenOf(hub, e, kind, seen, used),
	feels: feelsOf(hub, e, kind),
})
