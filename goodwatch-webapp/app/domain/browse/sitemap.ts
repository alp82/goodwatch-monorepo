// The pure part of the Browse sitemap: which path blends it lists, how it stays inside one file, and the XML.
// The URL list itself comes from the loaded snapshot (~/server/browse/sitemap.server).
import { type Family, PAIR } from "./address"

/** A sitemap file holds at most 50,000 URLs. */
export const SITEMAP_URL_LIMIT = 50_000

/** The families with a place page and an index of their own (streaming is per country, below). */
export const PLACE_FAMILIES: readonly Family[] = ["mood", "trope", "genre", "decade", "country"]

export interface BrowseUrl {
	path: string
	/** Well-known titles on the page; family indexes rank first, then the biggest places. */
	weight: number
	/**
	 * What the page shows that dates it (its <lastmod>): its title count and the titles of its first page as a set
	 * (their order follows popularity, which moves every day), or an index's places and counts. See lastmodsOf.
	 */
	print?: string
}

/** Two-part path blends: a lead family and the family its path holds next (`/moods/cozy/comedy`). */
export function pathPairs(): [Family, Family][] {
	return PLACE_FAMILIES.flatMap((lead) => {
		const tail = PAIR[lead]
		return tail && PLACE_FAMILIES.includes(tail) ? [[lead, tail] as [Family, Family]] : []
	})
}

/** Keeps the URL list inside one sitemap file: family indexes first, then the pages with the most titles. */
export function capUrls(urls: BrowseUrl[], limit = SITEMAP_URL_LIMIT): string[] {
	const seen = new Set<string>()
	const unique = urls.filter((u) => !seen.has(u.path) && seen.add(u.path))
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
