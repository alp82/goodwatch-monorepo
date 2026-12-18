// The Browse sitemap (`/sitemaps/sitemap_browse.xml`): selected indexable Browse pages for movies and shows, built from
// the loaded title snapshot so it always lists the places that have a page today. Four-segment paths (including service
// pages and blends) and every trope page stay off it, and say noindex: a Browse page is indexed only while this sitemap
// lists it (isListedBrowsePath, domain/listed-pages.ts). A listed place stays listed down to KEEP_LISTED_TITLES, so a
// count moving around the line doesn't flip a page between builds.
// The hubs and Top live in the static sitemap. docs/implementation/explore-rethink/spec.md, section 4.
// Each URL's <lastmod> is the day what its page shows last changed (BrowseUrl.print, sitemap-lastmod.server):
// docs/sitemap.md, section Dates.
import { type Kind, browsePath, familyPage } from "~/domain/browse/address"
import { type BrowseUrl, capUrls, sitemapXml } from "~/domain/browse/sitemap"
import { sitemapPaths } from "~/domain/listed-pages"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { browseLastmods, readSharedSitemap, storeSharedSitemap } from "./sitemap-lastmod.server"
import { indexPrint, placeUrls } from "./sitemap-places"
import type { Places } from "./places.server"
import { openPlaces } from "./places.server"
import { streamingCountries } from "./streaming-stats.server"

/**
 * The listed Browse pages of one kind: placeUrls, then the streaming index of each country. A listed streaming index
 * stays while its country's availability loads.
 */
export async function browseUrls(
	places: (country: string) => Promise<Places>,
	kind: Kind,
	loading: { streaming: boolean } = { streaming: false },
	listedBefore: ReadonlySet<string> = new Set(),
): Promise<BrowseUrl[]> {
	const us = await places("us")
	const out = await placeUrls(us, kind, listedBefore)
	// Streaming country indexes only.
	for (const { code } of await streamingCountries()) {
		const country = code.toLowerCase()
		const atlas = country === "us" ? us : await places(country)
		if (!atlas.streamingReady) loading.streaming = true
		const path = browsePath(familyPage(kind, "service", country))
		const services = atlas.members("service", 1)
		if (services.length)
			out.push({ path, weight: Number.MAX_SAFE_INTEGER - 1, print: indexPrint(services) })
		// Undated while it loads: an empty print would date it today.
		else if (!atlas.streamingReady && listedBefore.has(path))
			out.push({ path, weight: Number.MAX_SAFE_INTEGER - 1 })
	}
	return out
}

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
// An incomplete build (no stored dates, or a country's availability still loading) is served this long before the next
// try, so a lasting Valkey failure doesn't rebuild every listed page on each request.
const RETRY_INCOMPLETE_MS = 10 * 60_000

/**
 * The Browse sitemap the site answers and its pages follow: the last complete one any instance stored, else this
 * process's own last build. An incomplete build (a country's availability still loading) is never stored, so it never
 * replaces a complete one.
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
		: buildSitemap(request, version, new Set(current === null ? [] : sitemapPaths(current)))
	return current ?? next
}

let listedOf: { xml: string; paths: ReadonlySet<string> } | null = null

/**
 * Whether the Browse sitemap lists the page at this canonical path (`/movies/moods/cozy`): only a listed Browse page is
 * indexed (domain/listed-pages.ts). The page follows the sitemap the site answers now (currentSitemap). With none,
 * nothing is listed, and a build starts for the next request.
 */
export async function isListedBrowsePath(request: Request, path: string): Promise<boolean> {
	const xml = await currentSitemap()
	if (xml === null) {
		// Built for a guest, as for a crawler's request: a member's own settings never shape the list.
		const guest = new Request(new URL("/sitemaps/sitemap_browse.xml", request.url))
		void browseSitemap(guest).catch((error: unknown) => {
			console.error("Browse sitemap build failed", error)
		})
		return false
	}
	if (listedOf?.xml !== xml) listedOf = { xml, paths: new Set(sitemapPaths(xml)) }
	return listedOf.paths.has(path)
}

function buildSitemap(
	request: Request,
	version: string,
	listedBefore: ReadonlySet<string>,
): Promise<string> {
	let incomplete = false
	const loading = { streaming: false }
	const xml = (async () => {
		const urls: BrowseUrl[] = []
		for (const kind of ["movie", "show"] as const) {
			const opened = new Map<string, Promise<Places>>()
			const places = (country: string) => {
				let p = opened.get(country)
				if (!p) {
					p = openPlaces(request, kind, country)
					opened.set(country, p)
				}
				return p
			}
			urls.push(...(await browseUrls(places, kind, loading, listedBefore)))
		}
		const paths = capUrls(urls)
		const prints = new Map<string, string>()
		// An empty print (an index whose places are still loading) is a print too: every listed page gets a date.
		for (const url of urls)
			if (url.print !== undefined && !prints.has(url.path)) prints.set(url.path, url.print)
		// Without the stored dates (Valkey unreachable) the sitemap goes out undated, and is built again later.
		// A build while a country's availability loads doesn't store its dates.
		const ready = !loading.streaming
		// A country whose availability is still loading lists only the service pages listed before: build again later.
		if (loading.streaming) incomplete = true
		const lastmods = await browseLastmods(paths, prints, ready).catch((error: unknown) => {
			console.error("Browse sitemap dates failed", error)
			return null
		})
		if (!lastmods) incomplete = true
		return sitemapXml(paths, undefined, lastmods ?? undefined)
	})()
	const entry: NonNullable<typeof built> = { version, xml }
	built = entry
	// A failed build isn't kept: the next request builds again. One that went out without a country's availability or
	// its dates is built again after RETRY_INCOMPLETE_MS.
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
