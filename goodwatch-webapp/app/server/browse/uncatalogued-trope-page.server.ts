// What an uncatalogued trope's Browse page loads (domain/tropes/uncatalogued.ts). Read-only: the slug resolves through
// the trope directory (trope-directory.server.ts), then one indexed read of the trope's own rows, its write-ups and
// its TV Tropes opening. The page is cached per process like other Browse pages (page-cache.server.ts), never in the
// shared Redis cache: tens of thousands of these exist.
import { showsTvTropesProse } from "~/domain/tropes/intro"
import type { TitleKey } from "~/utils/title-key"
import { titleKey } from "~/utils/title-key"
import { TROPES, groupOf } from "~/domain/tropes/catalog"
import {
	type Example,
	type TropeLink,
	type UncataloguedTropePageData,
	strongest,
	twistBand,
} from "~/domain/tropes/pages"
import { playOf } from "~/domain/tropes/play"
import { type TropeEntry, entryCount, tropeProfile } from "~/domain/tropes/uncatalogued"
import { htmlToText } from "~/server/profile/trope-text"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { query } from "~/utils/crate"
import { cachedPage } from "./page-cache.server"
import type { Places } from "./places.server"
import { resolveTropeSlug } from "./trope-directory.server"
import { tropeMembers, tropeMembersVersion } from "./trope-members.server"
import { writtenTropeBySlug } from "./written-tropes.server"
import { tropeLinkResolver } from "./trope-links.server"
import { ensureTropes, pageProse, tropeDescription, tropeExamples } from "./tropes.server"
import { ownTropeDescriptionsLoaded } from "./trope-descriptions.server"
import { createVersionMemo } from "./version-memo"

/** The uncatalogued trope's page, or null when the slug names none or no title of the kind carries it. */
export async function loadUncataloguedTropePage(
	atlas: Places,
	slug: string,
): Promise<UncataloguedTropePageData | null> {
	const entry = await resolveTropeSlug(slug)
	if (!entry || entryCount(entry, atlas.kind) === 0) return null
	await ensureTropes()
	return cachedPage(atlas, {
		name: "trope-uncatalogued",
		key: `${atlas.kind}|${slug}`,
		build: () => build(atlas, slug, entry),
		complete: () => tropeMembersVersion() > 0 && ownTropeDescriptionsLoaded(),
		shared: false,
	})
}

/** The titles of the kind with a write-up of the trope, each once, with the start of its write-up. */
async function rowsOf(url: string, atlas: Places) {
	const kinds = atlas.kind === "all" ? ["movie", "show"] : [atlas.kind]
	const raw = await query<{ media_type: string; media_tmdb_id: number; head: string | null }>(
		`SELECT media_type, media_tmdb_id, substr(content, 1, 96) AS head FROM trope
		  WHERE url = ? AND media_type IN (${kinds.map(() => "?").join(", ")}) LIMIT 50000`,
		[url, ...kinds],
		{ timeoutMs: 10_000 },
	)
	const heads = new Map<TitleKey, string | null>()
	for (const r of raw) {
		const key = titleKey(r.media_type === "show" ? "show" : "movie", Number(r.media_tmdb_id))
		if (!heads.has(key)) heads.set(key, r.head)
	}
	return heads
}

async function build(
	atlas: Places,
	slug: string,
	entry: TropeEntry,
): Promise<UncataloguedTropePageData> {
	const profile = tropeProfile(entry, writtenTropeBySlug(slug))
	const heads = await rowsOf(entry.url, atlas)
	const known = atlas.knownKeys(heads.keys())
	// A trope only lesser-known titles carry still shows them, rather than an empty page.
	const shown = known.length ? known : [...heads.keys()]
	let bent = 0
	for (const head of heads.values())
		if (head && playOf(htmlToText(head.replace(/<[^>]*$/, ""))) !== "straight") bent++
	const [description, raw, titles, resolve] = await Promise.all([
		tropeDescription(entry.id),
		tropeExamples(entry.id, shown.slice(0, 40)),
		atlas.titlesOf(shown.slice(0, 60)),
		tropeLinkResolver(atlas.kind, entry.id),
	])
	const { opening } = description
	const openingLinks = resolve(description.openingLinks)
	const byKey = new Map(titles.map((t) => [t.card.key, t]))
	const missing = raw.map((e) => e.key).filter((k) => !byKey.has(k))
	if (missing.length) for (const t of await atlas.titlesOf(missing)) byKey.set(t.card.key, t)
	const examples: Example[] = raw.flatMap((e) => {
		const title = byKey.get(e.key)
		if (!title) return []
		const spoilers: [number, number][] = profile.spoilersOff ? [[0, e.text.length]] : e.spoilers
		const as =
			e.as && e.as.toLowerCase().replace(/\W/g, "") !== entry.id.toLowerCase() ? e.as : null
		const links = resolve(e.links)
		return [{ title, as, play: e.play, text: e.text, spoilers, ...(links.length ? { links } : {}) }]
	})
	return {
		copiedIntro: showsTvTropesProse(description, "short"),
		trope: {
			id: entry.id,
			slug,
			label: profile.label,
			line: profile.line,
			say: profile.say,
			color: profile.group ? groupOf(profile.group).color : null,
			url: entry.url,
			opening,
			...(openingLinks.length ? { openingLinks } : {}),
			...(description.marks && description.prose.length
				? { prose: pageProse(description, resolve) }
				: {}),
			n: known.length,
			count: heads.size,
		},
		twist: twistBand(heads.size ? bent / heads.size : 0),
		examples: strongest(examples),
		titles,
		travels: travelsOf(atlas, entry.id, known),
	}
}

interface Catalogued {
	/** Well-known titles of the kind with any catalogued trope. */
	universe: number
	known: { link: TropeLink; id: string; keys: Set<TitleKey> }[]
}

const versionOf = () => `${getTitleSnapshot()?.version ?? "none"}|${tropeMembersVersion()}`
const cataloguedMemo = createVersionMemo<Catalogued>(6)

/** Each catalogued trope's well-known titles of the kind, computed once per data version and kind. */
function catalogued(atlas: Places): Catalogued {
	return cataloguedMemo.get(versionOf(), atlas.kind, () => {
		const union = new Set<TitleKey>()
		const known = TROPES.flatMap((t) => {
			const members = tropeMembers(t.id)
			if (!members) return []
			for (const k of members.keys()) union.add(k)
			const keys = new Set(atlas.knownKeys(members.keys()))
			const link = {
				slug: t.slug,
				label: t.label,
				line: t.line,
				color: groupOf(t.group).color,
			}
			return keys.size >= 6 ? [{ link, id: t.id, keys }] : []
		})
		return { universe: Math.max(1, atlas.knownKeys(union).length), known }
	})
}

/** Catalogued tropes it meets far more often than chance, among well-known titles of the kind. */
function travelsOf(atlas: Places, id: string, known: TitleKey[]): TropeLink[] {
	const { universe, known: all } = catalogued(atlas)
	return all
		.flatMap((t) => {
			if (t.id === id) return []
			let both = 0
			for (const k of known) if (t.keys.has(k)) both++
			const expected = (known.length * t.keys.size) / universe
			const lift = expected ? both / expected : 0
			return both >= Math.max(3, known.length * 0.06) && lift >= 1.6 ? [{ link: t.link, lift }] : []
		})
		.sort((a, b) => b.lift - a.lift)
		.slice(0, 6)
		.map((t) => t.link)
}
