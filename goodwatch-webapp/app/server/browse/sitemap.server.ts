// The Browse sitemap (`/sitemaps/sitemap_browse.xml`): the mood, genre, decade and country indexes and the mood pages for
// movies and shows (owner decision Q158, 2026-12-22), built from the loaded title snapshot so it always lists the moods
// that have a page today. Every other Browse page (genre, decade and country places, streaming, blends, tropes) stays
// off it, and says noindex: a Browse page is indexed only while this sitemap lists it (isListedBrowsePath,
// domain/listed-pages.ts). A listed mood stays listed down to KEEP_LISTED_TITLES, so a count moving around the line
// doesn't flip a page between builds.
// The hubs and Top live in the static sitemap. docs/implementation/explore-rethink/spec.md, section 4.
// Each URL's <lastmod> is the day what its page shows last changed (BrowseUrl.print, sitemap-lastmod.server):
// docs/sitemap.md, section Dates.
import type { Kind } from "~/domain/browse/address"
import { type BrowseUrl, capUrls, sitemapXml } from "~/domain/browse/sitemap"
import { sitemapPaths } from "~/domain/listed-pages"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import {
	PREVIOUS_BROWSE_XML_KEY,
	browseLastmods,
	readSharedSitemap,
	storeSharedSitemap,
} from "./sitemap-lastmod.server"
import { placeUrls } from "./sitemap-places"
import { openPlaces } from "./places.server"

/** The listed Browse pages of one kind (placeUrls), at the US address. */
export const browseUrls = async (
	request: Request,
	kind: Kind,
	listedBefore: ReadonlySet<string> = new Set(),
): Promise<BrowseUrl[]> => placeUrls(await openPlaces(request, kind, "us"), kind, listedBefore)

let built: { version: string; xml: Promise<string>; until?: number; done?: boolean } | null = null
// This process's last finished build: the answer only while no instance has stored a complete one.
let served: string | null = null
let shared: Promise<string | null> | null = null
let sharedAt = 0
// Every process reads the stored sitemap again this often, so that all of them answer, and index, the same pages.
const SHARED_REFRESH_MS = 10 * 60_000
const sharedSitemap = () => {
	if (shared === null || Date.now() - sharedAt > SHARED_REFRESH_MS) {
		sharedAt = Date.now()
		shared = readSharedSitemap().catch(() => null)
	}
	return shared
}
// An incomplete build (no stored dates) is served this long before the next try, so a lasting Valkey failure doesn't
// rebuild every listed page on each request.
const RETRY_INCOMPLETE_MS = 10 * 60_000

/**
 * The Browse sitemap the site answers and its pages follow: the last complete one any instance stored, else this
 * process's own last build. An incomplete build (undated) is never stored, so it never replaces a complete one.
 */
const currentSitemap = async () => (await sharedSitemap()) ?? served

/**
 * The Browse sitemap, built once per snapshot version (a failed build isn't kept). While a build runs, the current
 * sitemap is answered; only a process with none waits for its build.
 */
export async function browseSitemap(request: Request): Promise<string> {
	const current = await currentSitemap()
	const version = String(getTitleSnapshot()?.version ?? "none")
	const fresh = built?.version === version && !(built.until && Date.now() > built.until)
	const next = fresh
		? built!.xml
		: buildSitemap(
				request,
				version,
				current === null ? previousSitemap() : Promise.resolve(current),
			)
	return current ?? next
}

let previous: Promise<string | null> | null = null
/** The list before the Browse sitemap shrank (PREVIOUS_BROWSE_XML_KEY), read once per process. */
const previousSitemap = () =>
	(previous ??= readSharedSitemap(undefined, PREVIOUS_BROWSE_XML_KEY).catch(() => null))

let listedOf: { xml: string; paths: ReadonlySet<string> } | null = null

/**
 * Whether the Browse sitemap lists the page at this canonical path (`/movies/moods/cozy`): only a listed Browse page is
 * indexed (domain/listed-pages.ts). The page follows the sitemap the site answers now (currentSitemap). With none, the
 * page waits for this process's build (it needs only the US snapshot the page has loaded anyway), so that a cold
 * process never renders a listed page as noindex for the page cache to keep; a failed build lists nothing.
 */
export async function isListedBrowsePath(request: Request, path: string): Promise<boolean> {
	// Built for a guest, as for a crawler's request: a member's own settings never shape the list.
	const guest = () => new Request(new URL("/sitemaps/sitemap_browse.xml", request.url))
	const xml =
		(await currentSitemap()) ??
		(await browseSitemap(guest()).catch((error: unknown) => {
			console.error("Browse sitemap build failed", error)
			return null
		}))
	if (xml === null) return false
	if (listedOf?.xml !== xml) listedOf = { xml, paths: new Set(sitemapPaths(xml)) }
	return listedOf.paths.has(path)
}

/** `before`: the sitemap answered so far, whose places stay listed down to KEEP_LISTED_TITLES. */
function buildSitemap(
	request: Request,
	version: string,
	before: Promise<string | null>,
): Promise<string> {
	let incomplete = false
	const xml = (async () => {
		const answered = await before
		const listedBefore = new Set(answered === null ? [] : sitemapPaths(answered))
		const urls: BrowseUrl[] = []
		for (const kind of ["movie", "show"] as const)
			urls.push(...(await browseUrls(request, kind, listedBefore)))
		const paths = capUrls(urls)
		const prints = new Map<string, string>()
		for (const url of urls)
			if (url.print !== undefined && !prints.has(url.path)) prints.set(url.path, url.print)
		// Without the stored dates (Valkey unreachable) the sitemap goes out undated, and is built again later.
		const lastmods = await browseLastmods(paths, prints).catch((error: unknown) => {
			console.error("Browse sitemap dates failed", error)
			return null
		})
		if (!lastmods) incomplete = true
		return sitemapXml(paths, undefined, lastmods ?? undefined)
	})()
	const entry: NonNullable<typeof built> = { version, xml }
	built = entry
	// A failed build isn't kept: the next request builds again. One that went out without its dates is built again
	// after RETRY_INCOMPLETE_MS.
	xml.then(
		(text) => {
			entry.done = true
			served = text
			if (!incomplete)
				void storeSharedSitemap(text).then(
					() => {
						shared = Promise.resolve(text)
						sharedAt = Date.now()
					},
					() => {},
				)
			else if (built?.xml === xml) built.until = Date.now() + RETRY_INCOMPLETE_MS
		},
		() => {
			if (built?.xml === xml) built = null
		},
	)
	return xml
}
