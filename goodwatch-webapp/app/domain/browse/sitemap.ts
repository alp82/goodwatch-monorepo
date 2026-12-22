// The pure part of the Browse sitemap: how it stays inside one file, and the XML.
// The URL list itself comes from the loaded snapshot (~/server/browse/sitemap.server).
import type { Family } from "./address"
import { MIN_INDEXED_TITLES } from "./indexing"

/** A sitemap file holds at most 50,000 URLs. */
export const SITEMAP_URL_LIMIT = 50_000

/**
 * The families whose index pages (`/movies/moods`, `/shows/genres`) the sitemap lists. Streaming and trope pages are
 * left out, and so say noindex, to keep the indexable set small (owner decision Q158, 2026-12-22).
 */
export const LISTED_FAMILIES: readonly Family[] = ["mood", "genre", "decade", "country"]

/**
 * The families whose place pages the sitemap lists: the moods only (`/movies/moods/cozy`), the pages unique to
 * GoodWatch. Genre, decade and country places say noindex, follow (owner decision Q158, 2026-12-22).
 */
export const LISTED_PLACE_FAMILIES: readonly Family[] = ["mood"]

/**
 * A listed place stays listed down to this many well-known titles, and a new one needs MIN_INDEXED_TITLES: the band
 * keeps a place whose count moves around the line from flipping between index and noindex with each snapshot.
 */
export const KEEP_LISTED_TITLES = MIN_INDEXED_TITLES - 4

export interface BrowseUrl {
	path: string
	/** Well-known titles on the page; family indexes rank first, then the biggest places. */
	weight: number
	/**
	 * What the page shows that dates it (its <lastmod>): a place's titles as a set (which of them lead the page follows
	 * popularity, which moves every day), an index's places, or an uncatalogued trope's size. See lastmodsOf.
	 */
	print?: string
}

/** Keeps the URL list inside one sitemap file: family indexes first, then the pages with the most titles. */
export function capUrls(urls: BrowseUrl[], limit = SITEMAP_URL_LIMIT): string[] {
	const seen = new Set<string>()
	// Single places and indexes only. Four-segment addresses keep their own robots and canonical rules.
	const unique = urls.filter(
		(u) => u.path.split("/").length <= 4 && !seen.has(u.path) && seen.add(u.path),
	)
	if (unique.length <= limit) return unique.map((u) => u.path)
	return [...unique]
		.sort((a, b) => b.weight - a.weight)
		.slice(0, limit)
		.map((u) => u.path)
}

const escape = (s: string) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/**
 * Each path's <lastmod>, from its print's hash and the stored "hash day" per path. A path keeps its day while its
 * hash stays; a changed or new hash dates it `today` (the first dated build, 2026-12, dates every page). `set` holds
 * the entries to store. A stored path that isn't listed now keeps its entry: a page can drop out for a build while the
 * snapshot or a country's availability loads, and comes back with its old day when nothing changed.
 */
export function lastmodsOf(
	hashes: ReadonlyMap<string, string>,
	stored: Readonly<Record<string, string>>,
	today: string,
): { dates: Map<string, string>; set: Record<string, string> } {
	const dates = new Map<string, string>()
	const set: Record<string, string> = {}
	for (const [path, hash] of hashes) {
		const [was, day] = (stored[path] ?? "").split(" ")
		const date = was === hash && /^\d{4}-\d{2}-\d{2}$/.test(day ?? "") ? day! : today
		dates.set(path, date)
		if (stored[path] !== `${hash} ${date}`) set[path] = `${hash} ${date}`
	}
	return { dates, set }
}

export function sitemapXml(
	paths: string[],
	origin = "https://goodwatch.app",
	lastmods?: ReadonlyMap<string, string>,
): string {
	const body = paths
		.map((p) => {
			const day = lastmods?.get(p)
			return `<url><loc>${escape(origin + p)}</loc>${day ? `<lastmod>${day}</lastmod>` : ""}</url>`
		})
		.join("\n")
	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
}
