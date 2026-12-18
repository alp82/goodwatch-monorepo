// Which pages search engines may index: only the pages the sitemap lists, to keep the indexable set small. The sitemap
// decides, and a page reads its answer from the same lists: the landing pages below (sitemap_static.xml), the title
// files (server/listed-titles.server.ts) and the Browse sitemap the site builds (server/browse/sitemap.server.ts).
// buildMeta (utils/meta.ts) then writes `index, follow` for a listed page and `noindex, follow` for every other one.
// docs/sitemap.md, section "One list for the sitemap and the robots tag".

const SITE = "https://goodwatch.app"

/**
 * The landing pages of sitemap_static.xml, as the generator lists them (scripts/create_sitemaps.py, STATIC_ROUTES).
 * The blog's addresses are in that file too; they follow posts.json (utils/blog-posts.ts). A test keeps both equal.
 */
export const LANDING_PATHS: ReadonlySet<string> = new Set([
	"/",
	"/movies",
	"/movies/top",
	"/shows",
	"/shows/top",
	"/people",
	"/awards",
	"/discover",
	"/map",
	"/hot",
	"/how-it-works",
	"/about",
	"/stats",
	"/streaming-changes",
	"/disclaimer",
	"/privacy",
	"/support",
	"/use-with-ai",
	"/discord",
	"/yepwatch",
])

/**
 * Title pages that stay listed whatever the selection says: the owner's test set, watched in Search Console. The
 * generator pins the same titles (scripts/sitemap_selection.py, PINNED).
 */
export const PINNED_TITLE_PATHS: ReadonlySet<string> = new Set([
	"/show/108978-reacher",
	"/show/2316-the-office",
	"/show/456-the-simpsons",
	"/show/1416-greys-anatomy",
	"/movie/157336-interstellar",
	"/movie/27205-inception",
	"/movie/155-the-dark-knight",
	"/movie/496243-parasite",
	"/movie/238-the-godfather",
	"/movie/863-toy-story-2",
])

/** Whether a canonical URL is a listed landing page. A query (a later page, a filter) is another address. */
export function isListedLanding(url: string): boolean {
	const { origin, pathname, search } = new URL(url)
	return origin === SITE && search === "" && LANDING_PATHS.has(pathname)
}

/** The title paths the title sitemap files list, with the pinned titles. */
export const listedTitlePaths = (...files: string[]): ReadonlySet<string> =>
	new Set([...PINNED_TITLE_PATHS, ...files.flatMap(sitemapPaths)])

/** The site paths a sitemap file lists, in file order (`/movie/238-the-godfather`, `/movies/moods/cozy`). */
export function sitemapPaths(xml: string): string[] {
	const paths: string[] = []
	for (const [, loc] of xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)) {
		const url = loc
			.replace(/&quot;/g, '"')
			.replace(/&apos;/g, "'")
			.replace(/&lt;/g, "<")
			.replace(/&gt;/g, ">")
			.replace(/&amp;/g, "&")
		if (url.startsWith(`${SITE}/`)) paths.push(url.slice(SITE.length))
	}
	return paths
}
