// The Browse sitemap (`/sitemaps/sitemap_browse.xml`): selected indexable Browse pages for movies and shows, built from
// the loaded title snapshot so it always lists the places that have a page today. Four-segment paths (including service
// pages and blends) and every trope page stay off it, and say noindex: a Browse page is indexed only while this sitemap
// lists it (isListedBrowsePath, domain/listed-pages.ts). A listed place stays listed down to KEEP_LISTED_TITLES, so a
// count moving around the line doesn't flip a page between builds.
// The hubs and Top live in the static sitemap. docs/implementation/explore-rethink/spec.md, section 4.
// Each URL's <lastmod> is the day what its page shows last changed (BrowseUrl.print, sitemap-lastmod.server):
// docs/sitemap.md, section Dates.
import {
	type Address,
	type Ingredient,
	type Kind,
	browsePath,
	familyPage,
	ing,
	place,
} from "~/domain/browse/address"
import { MIN_INDEXED_TITLES, isIndexable } from "~/domain/browse/indexing"
import {
	type BrowseUrl,
	KEEP_LISTED_TITLES,
	LISTED_FAMILIES,
	capUrls,
	sitemapXml,
} from "~/domain/browse/sitemap"
import { sitemapPaths } from "~/domain/listed-pages"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { breathe } from "./breathe"
import { browseLastmods, readSharedSitemap, storeSharedSitemap } from "./sitemap-lastmod.server"
import type { Places } from "./places.server"
import { openPlaces } from "./places.server"
import { streamingCountries } from "./streaming-stats.server"

async function addPage(
	out: BrowseUrl[],
	a: Address,
	count: number,
	atlas: Places,
	parts: Ingredient[],
	listedBefore: ReadonlySet<string>,
) {
	const path = browsePath(a)
	const min = listedBefore.has(path) ? KEEP_LISTED_TITLES : MIN_INDEXED_TITLES
	if (!isIndexable(a, count, min)) return
	await breathe()
	out.push({ path, weight: count, print: atlas.memberKeys(parts).join(",") })
}

/** An index page's print: its places (their counts move whenever a title in any of them crosses the vote line). */
const indexPrint = (refs: { slug: string }[]) => refs.map((ref) => ref.slug).join(",")

/**
 * The listed Browse pages of one kind, at the US address (streaming per country). `listedBefore` holds the paths of
 * the sitemap answered so far: a listed place stays down to KEEP_LISTED_TITLES, and a listed streaming index stays
 * while its country's availability loads.
 */
export async function browseUrls(
	places: (country: string) => Promise<Places>,
	kind: Kind,
	loading: { streaming: boolean } = { streaming: false },
	listedBefore: ReadonlySet<string> = new Set(),
): Promise<BrowseUrl[]> {
	const out: BrowseUrl[] = []
	const us = await places("us")
	for (const family of LISTED_FAMILIES) {
		const members = us.members(family)
		out.push({
			path: browsePath(familyPage(kind, family)),
			weight: Number.MAX_SAFE_INTEGER,
			print: indexPrint(members),
		})
		for (const ref of members) {
			const parts: Ingredient[] = [ing(family, ref.slug)]
			await addPage(out, place(kind, parts), us.count(parts), us, parts, listedBefore)
		}
	}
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
// The last finished sitemap. While a new one builds (a new snapshot, or a retry), requests get this one at once instead
// of waiting several seconds for the build.
let served: string | null = null
let shared: Promise<string | null> | null = null
let sharedAt = 0
// A process that hasn't built a sitemap reads the one an instance stored this often, so that its pages follow it.
const SHARED_REFRESH_MS = 10 * 60_000
const sharedSitemap = () => {
	if (Date.now() - sharedAt > SHARED_REFRESH_MS) {
		sharedAt = Date.now()
		shared = readSharedSitemap().catch(() => null)
	}
	return shared!
}
// An incomplete build (no stored dates, or a country's availability still loading) is served this long before the next
// try, so a lasting Valkey failure doesn't rebuild every listed page on each request.
const RETRY_INCOMPLETE_MS = 10 * 60_000

/**
 * The Browse sitemap for the loaded snapshot, built once per snapshot version (a failed build isn't kept). While a
 * build runs, the previous finished sitemap is answered.
 */
export async function browseSitemap(request: Request): Promise<string> {
	// A new process answers the last complete sitemap any instance stored while it builds its own: its first build
	// runs before the countries' availability loads, lists few streaming pages, and takes seconds.
	if (served === null) {
		const stored = await sharedSitemap()
		if (served === null && stored !== null) served = stored
	}
	const version = String(getTitleSnapshot()?.version ?? "none")
	if (built?.version === version && !(built.until && Date.now() > built.until))
		return !built.done && served !== null ? Promise.resolve(served) : built.xml
	const previous = served
	const next = buildSitemap(
		request,
		version,
		new Set(previous === null ? [] : sitemapPaths(previous)),
	)
	return previous !== null ? Promise.resolve(previous) : next
}

let listedOf: { xml: string; paths: ReadonlySet<string> } | null = null

/**
 * Whether the Browse sitemap lists the page at this canonical path (`/movies/moods/cozy`): only a listed Browse page is
 * indexed (domain/listed-pages.ts). The page follows the sitemap this process answers, or the one an instance stored
 * while this process has answered none. With neither, nothing is listed, and a build starts for the next request.
 */
export async function isListedBrowsePath(request: Request, path: string): Promise<boolean> {
	const xml = served ?? (await sharedSitemap())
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
			if (!incomplete) void storeSharedSitemap(text).catch(() => {})
			else if (built?.xml === xml) built.until = Date.now() + RETRY_INCOMPLETE_MS
		},
		() => {
			if (built?.xml === xml) built = null
		},
	)
	return xml
}
