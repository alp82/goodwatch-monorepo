// Tropes outside the hand-written catalog (catalog.ts): every TV Tropes Main page that titles carry gets a Browse page
// at `/<kind>/tropes/<slug>`. Pure rules shared by the page, its robots tag and the sitemap.
import type { Kind } from "../browse/address"
import { tropeLabel } from "../trope-filter"
import {
	type PageTrope,
	TROPE_GROUPS,
	type TropeGroupId,
	tropeById,
	tropeBySlug,
	tropeSlugOf,
} from "./catalog"

export const TV_TROPES_MAIN = "https://tvtropes.org/pmwiki/pmwiki.php/Main/"

/** An uncatalogued trope's page is indexed from this many titles of its kind with a write-up of it. */
export const UNCATALOGUED_INDEX_MIN = 250

/** One uncatalogued trope: its TV Tropes Main page and how many titles of each kind carry it. */
export interface TropeEntry {
	id: string
	url: string
	movie: number
	show: number
}

export const entryCount = (e: TropeEntry, kind: Kind) =>
	kind === "movie" ? e.movie : kind === "show" ? e.show : e.movie + e.show

/** Whether an uncatalogued trope's page may be indexed: never under `/all`, and only with enough titles. */
export function uncataloguedIndexable(kind: Kind, count: number): boolean {
	return kind !== "all" && count >= UNCATALOGUED_INDEX_MIN
}

/** Slugs a URL path can name: what `tropeSlugOf` makes of a Main page id. */
export const isTropeSlug = (slug: string) => /^[a-z0-9][a-z0-9-]{0,150}$/.test(slug)

/**
 * slug → uncatalogued trope, from `trope` rows counted per url and media type. Catalogued tropes and pages outside
 * Main are left out. When two ids share a slug (they differ only in case), the one more titles carry wins.
 */
export function tropeDirectory(
	rows: Iterable<{ url: string; media_type: string; n: number }>,
): Map<string, TropeEntry> {
	const byUrl = new Map<string, TropeEntry>()
	for (const r of rows) {
		if (!r.url.startsWith(TV_TROPES_MAIN)) continue
		if (r.media_type !== "movie" && r.media_type !== "show") continue
		const id = r.url.slice(TV_TROPES_MAIN.length)
		if (!/^[A-Za-z0-9]+$/.test(id) || tropeById(id)) continue
		let e = byUrl.get(r.url)
		if (!e) byUrl.set(r.url, (e = { id, url: r.url, movie: 0, show: 0 }))
		e[r.media_type] += Number(r.n) || 0
	}
	const out = new Map<string, TropeEntry>()
	for (const e of byUrl.values()) {
		const slug = tropeSlugOf(e.id)
		const had = out.get(slug)
		if (!had || entryCount(e, "all") > entryCount(had, "all")) out.set(slug, e)
	}
	return out
}

/** What the page says about the trope beyond its titles. */
export interface TropeProfile {
	label: string
	/** One line of GoodWatch's own, when written. Null: the TV Tropes opening stands alone. */
	line: string | null
	/** "with Schmuck Bait": how a title reads with the trope. */
	say: string
	/** The written group, when one fits. */
	group: TropeGroupId | null
	/** Hide every write-up whole, not just the parts TV Tropes marks. */
	spoilersOff: boolean
	/** The name is covered until tapped. */
	crude?: boolean
}

/** A written profile as the data file stores it: label, line, say, group, and whether the trope gives away endings. */
export type WrittenProfile = [
	label: string,
	line: string,
	say: string,
	group: string | null,
	endings: boolean,
	crude?: boolean,
]

/** The written tropes outside the catalog, each with the slug its page has. */
export function writtenTropes(profiles: Record<string, WrittenProfile>): PageTrope[] {
	const out = new Map<string, PageTrope>()
	for (const [id, [label, line, say, group, endings, crude]] of Object.entries(profiles)) {
		const slug = tropeSlugOf(id)
		if (tropeById(id) || tropeBySlug(slug) || out.has(slug)) continue
		const known = TROPE_GROUPS.find((g) => g.id === group)?.id ?? null
		out.set(slug, {
			id,
			slug,
			label,
			line,
			say,
			group: known,
			spoilersOff: endings || known === "endings",
			crude: crude || undefined,
		})
	}
	return [...out.values()]
}

/**
 * The profile a trope's short page shows: the written one, or a default whose label comes from the TV Tropes id. The
 * short page holds every write-up back whole.
 */
export function tropeProfile(
	e: Pick<TropeEntry, "url">,
	written?: Pick<PageTrope, "label" | "line" | "say" | "group" | "crude">,
): TropeProfile {
	if (!written) {
		const label = tropeLabel(e.url)
		return { label, line: null, say: `with ${label}`, group: null, spoilersOff: true }
	}
	const { label, line, say, group, crude } = written
	return { label, line, say, group, spoilersOff: true, crude }
}
