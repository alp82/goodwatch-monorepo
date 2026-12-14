// Which titles carry each trope of the directory (domain/tropes/catalog.ts), and the
// write-ups that say how. SELECT only, read from the per-title `trope` rows (media_type, media_tmdb_id, url, name,
// content) and the `trope_catalog_page` descriptions, the same tables production's title Tropes section reads.
//
// Membership comes from the shared trope members cache (trope-members.server.ts: read from Crate once a day across the
// fleet, served stale while it refreshes); the write-ups are read here per trope page with a short cache.
import { query } from "~/utils/crate"
import { type TitleKey, titleKey } from "~/utils/title-key"
import { firstPoint } from "./trope-write-up"
import { TROPES, type Play, playOf, tropeUrlOf } from "~/domain/tropes/catalog"
import {
	ensureTropeMembers,
	tropeMembers as sharedMembers,
	tropeMembersVersion,
} from "./trope-members.server"
import { type TropeIntro, tropeIntro } from "~/domain/tropes/intro"
import { ownTropeDescriptions, ownTropeDescriptionsLoaded } from "./trope-descriptions.server"
import { PROSE_READ } from "~/domain/tropes/prose"
import {
	type Source,
	type TextLink,
	overlay,
	sourceOfHtml,
	sourcesOfDoc,
} from "~/domain/tropes/text-links"
import { htmlToText } from "~/server/profile/trope-text"
import { parseDescriptionDoc } from "~/utils/trope-opening"
import type { TropeProse } from "~/domain/tropes/pages"
import type { ResolveLinks } from "./trope-links.server"
import { pageTropeById } from "./written-tropes.server"

/** Starts (or joins) the membership load (T1's shared cache); resolves once every trope has been tried once. */
export const ensureTropes = (): Promise<void> => ensureTropeMembers(TROPES.map((t) => t.id))

/** The titles that carry a trope, or null before the first load finished. */
export function tropeMembers(
	id: string,
): { has(key: TitleKey): boolean; keys(): Iterable<TitleKey> } | null {
	const members = sharedMembers(id)
	return members ? { has: (key) => members.has(key), keys: () => members.keys() } : null
}

/** Raised on every completed load; part of row caches' identity. */
export const tropesVersion = () => tropeMembersVersion()

// ---------------------------------------------------------------------------------------------------------
// Write-ups

export interface TropeExample {
	key: TitleKey
	/** The name the write-up files it under, when it isn't the trope's own ("Chekhov's Dummy"). */
	as: string | null
	play: Play
	/** The write-up's first point, as plain text, at most about 320 characters. */
	text: string
	/** Character ranges of `text` that TV Tropes marks as spoilers. */
	spoilers: [number, number][]
	/** Its links to Main pages, by page name. */
	links: TextLink[]
}

const cache = new Map<string, { at: number; value: unknown }>()
async function remember<T>(id: string, ttlMs: number, read: () => Promise<T>): Promise<T> {
	const hit = cache.get(id)
	if (hit && Date.now() - hit.at < ttlMs) return hit.value as T
	const value = await read()
	if (cache.size > 400) cache.clear()
	cache.set(id, { at: Date.now(), value })
	return value
}

/** The write-ups of one trope for the given titles (at most 80), in the given order. */
export async function tropeExamples(id: string, keys: TitleKey[]): Promise<TropeExample[]> {
	const want = keys.slice(0, 80)
	const ids = { movie: [] as number[], show: [] as number[] }
	for (const k of want) {
		if (k >= 2e12) ids.show.push(k - 2e12)
		else ids.movie.push(k - 1e12)
	}
	const read = async (type: "movie" | "show") =>
		ids[type].length
			? query<{ media_tmdb_id: number; name: string | null; content: string | null }>(
					`SELECT media_tmdb_id, name, content FROM trope WHERE url = ? AND media_type = ? AND media_tmdb_id IN (${ids[type].map(() => "?").join(",")}) LIMIT ${ids[type].length * 3}`,
					[tropeUrlOf(id), type, ...ids[type]],
					{ timeoutMs: 6000 },
				).then((rows) => rows.map((r) => ({ ...r, key: titleKey(type, Number(r.media_tmdb_id)) })))
			: Promise.resolve([])
	const rows = await remember(`ex|${id}|${want.join(",")}`, 60 * 60 * 1000, async () =>
		(await Promise.all([read("movie"), read("show")])).flat(),
	)
	const trope = pageTropeById(id)
	const own = trope?.label.toLowerCase()
	const byKey = new Map<TitleKey, TropeExample>()
	for (const r of rows) {
		if (!r.content || byKey.has(r.key)) continue
		const point = firstPoint(r.content)
		const text = point.text
		// A page TV Tropes runs with spoilers unmarked: the whole write-up is the spoiler.
		const spoilers: [number, number][] = trope?.spoilersOff ? [[0, text.length]] : point.spoilers
		if (text.length < 24) continue
		const name = r.name?.trim() ?? null
		byKey.set(r.key, {
			key: r.key,
			as: name && name.toLowerCase() !== own ? name : null,
			play: playOf(text),
			text,
			spoilers,
			links: overlay(text, [sourceOfHtml(r.content, htmlToText)]),
		})
	}
	return want.flatMap((k) => byKey.get(k) ?? [])
}

export interface TropeDescription extends TropeIntro {
	openingLinks: TextLink[]
	proseLinks: TextLink[][]
}

/** The description as a page sets it, its links resolved to our trope pages of the page's kind. */
export function pageProse(d: TropeDescription, resolve: ResolveLinks): TropeProse {
	const marks = d.marks?.prose
	return {
		paragraphs: d.prose,
		links: d.proseLinks.map(resolve),
		...(marks ? { em: marks.map((m) => m.em), spoilers: marks.map((m) => m.spoilers) } : {}),
	}
}

/** Read only the text needed to decide inclusion, once per id across both kinds. */
export async function sitemapTropeIntros(ids: string[]): Promise<Map<string, TropeIntro>> {
	const result = new Map<string, TropeIntro>()
	const originals = await ownTropeDescriptions()
	for (let i = 0; i < ids.length; i += 200) {
		const batch = ids.slice(i, i + 200)
		const urls = batch.map(tropeUrlOf)
		const rows = await query<{ url: string; description: string | null }>(
			`SELECT url, substr(description, 1, ${PROSE_READ}) AS description FROM trope_catalog_page WHERE url IN (${urls.map(() => "?").join(",")}) LIMIT ${urls.length}`,
			urls,
			{ timeoutMs: 6000 },
		)
		const raw = new Map(rows.map((row) => [row.url, row.description]))
		for (const id of batch)
			result.set(id, tropeIntro(raw.get(tropeUrlOf(id)) ?? "", originals.get(id)))
	}
	return result
}

/** The selected description: our own intro when there is one, else TV Tropes' row by its address; kept for half a day. */
export async function tropeDescription(id: string): Promise<TropeDescription> {
	const own = await ownTropeDescriptions()
	// Without the intros file, read now and keep nothing: the next page tries the file again.
	if (!ownTropeDescriptionsLoaded()) return describe(id, undefined)
	return remember(`text|${id}`, 12 * 60 * 60 * 1000, () => describe(id, own.get(id)))
}

async function describe(id: string, original: string | undefined): Promise<TropeDescription> {
	const mine = tropeIntro("", original)
	if (mine.marks)
		return {
			...mine,
			openingLinks: mine.marks.openingLinks,
			proseLinks: mine.marks.prose.map((m) => m.links),
		}
	const rows = await query<{ description: string | null; description_doc: string | null }>(
		`SELECT substr(description, 1, ${PROSE_READ}) AS description, description_doc FROM trope_catalog_page WHERE url = ? LIMIT 1`,
		[tropeUrlOf(id)],
		{ timeoutMs: 3000 },
	).catch(() => [])
	const intro = tropeIntro(rows[0]?.description ?? "")
	const doc = parseDescriptionDoc(rows[0]?.description_doc)
	const sources: Source[] = doc ? sourcesOfDoc(doc.blocks) : []
	const { opening, prose } = intro
	return {
		...intro,
		openingLinks: opening ? overlay(opening, sources) : [],
		proseLinks: prose.map((p) => overlay(p, sources)),
	}
}
