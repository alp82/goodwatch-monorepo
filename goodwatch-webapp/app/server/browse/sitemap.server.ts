// The Browse sitemap (`/sitemaps/sitemap_browse.xml`): every indexable Browse page for movies and shows, built from
// the loaded title snapshot so it always lists the places that have a page today. The page's own robots rule
// (domain/browse/indexing.ts) decides what goes in, so the sitemap never lists a page that says noindex.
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
import { isIndexable } from "~/domain/browse/indexing"
import { hubListIndexable, hubListPath } from "~/domain/tropes/hub-address"
import { HUB_GROUPS } from "~/domain/tropes/hub"
import {
	type BrowseUrl,
	PLACE_FAMILIES,
	capUrls,
	pathPairs,
	sitemapXml,
} from "~/domain/browse/sitemap"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { breathe } from "./breathe"
import { browseLastmods, readSharedSitemap, storeSharedSitemap } from "./sitemap-lastmod.server"
import { type Places, openPlaces } from "./places.server"
import { streamingCountries } from "./streaming-stats.server"
import { indexedUncataloguedTropes } from "./trope-directory.server"
import { tropesHub } from "./tropes-hub/data.server"
import { groupCounts } from "./tropes-hub/lists.server"
import { ensureTropes } from "./tropes.server"

async function addPage(
	out: BrowseUrl[],
	a: Address,
	count: number,
	atlas: Places,
	parts: Ingredient[],
) {
	if (!isIndexable(a, count)) return
	await breathe()
	out.push({
		path: browsePath(a),
		weight: count,
		print: atlas.memberKeys(parts).join(","),
	})
}

/** An index page's print: its places (their counts move whenever a title in any of them crosses the vote line). */
const indexPrint = (refs: { slug: string }[]) => refs.map((ref) => ref.slug).join(",")

/** The tropes page's group lists (eleven per kind); none without its data. */
async function tropeGroupUrls(kind: Kind): Promise<BrowseUrl[]> {
	const data = await tropesHub()
	if (!data) return []
	const counts = groupCounts(data, kind)
	return HUB_GROUPS.flatMap(({ id }) => {
		const count = counts.get(id) ?? 0
		return hubListIndexable(kind, { group: id }, count)
			? [{ path: hubListPath(kind, { group: id }), weight: count, print: `${id}:${count}` }]
			: []
	})
}

/** The indexable Browse pages of one kind, at the US address (streaming per country). */
export async function browseUrls(
	places: (country: string) => Promise<Places>,
	kind: Kind,
	loading: { streaming: boolean } = { streaming: false },
): Promise<BrowseUrl[]> {
	const out: BrowseUrl[] = []
	const us = await places("us")
	for (const family of PLACE_FAMILIES) {
		const members = us.members(family)
		out.push({
			path: browsePath(familyPage(kind, family)),
			weight: Number.MAX_SAFE_INTEGER,
			print: indexPrint(members),
		})
		for (const ref of members) {
			const parts: Ingredient[] = [ing(family, ref.slug)]
			await addPage(out, place(kind, parts), us.count(parts), us, parts)
		}
	}
	for (const [lead, tail] of pathPairs()) {
		const tails = us.members(tail)
		for (const a of us.members(lead))
			for (const b of tails) {
				const parts = [ing(lead, a.slug), ing(tail, b.slug)]
				await addPage(out, place(kind, parts), us.count(parts), us, parts)
			}
	}
	// Streaming: each country's index, then each service with a full page there.
	for (const { code } of await streamingCountries()) {
		const country = code.toLowerCase()
		const atlas = country === "us" ? us : await places(country)
		if (!atlas.streamingReady) loading.streaming = true
		const services = atlas.members("service", 1)
		if (!services.length) continue
		out.push({
			path: browsePath(familyPage(kind, "service", country)),
			weight: Number.MAX_SAFE_INTEGER - 1,
			print: indexPrint(services),
		})
		for (const ref of services) {
			const parts = [ing("service", ref.slug)]
			await addPage(out, place(kind, parts, country), atlas.count(parts), atlas, parts)
		}
	}
	return out
}

let built: { version: string; xml: Promise<string>; until?: number; done?: boolean } | null = null
// The last finished sitemap. While a new one builds (a new snapshot, or a retry), requests get this one at once instead
// of waiting several seconds for the build.
let served: string | null = null
let shared: Promise<string | null> | null = null
const sharedSitemap = () => (shared ??= readSharedSitemap().catch(() => null))
// An incomplete build (no trope directory, or no stored dates) is served this long before the next try, so a lasting
// Valkey or directory failure doesn't rebuild every listed page on each request.
const RETRY_INCOMPLETE_MS = 10 * 60_000

/**
 * The Browse sitemap for the loaded snapshot, built once per snapshot version (a failed build isn't kept). While a
 * build runs, the previous finished sitemap is answered.
 */
export async function browseSitemap(request: Request): Promise<string> {
	// A new process answers the last complete sitemap any instance stored while it builds its own: its first build
	// runs before the countries' availability loads, lists few streaming pages, and takes seconds.
	if (served === null) {
		const shared = await sharedSitemap()
		if (served === null && shared !== null) served = shared
	}
	const version = String(getTitleSnapshot()?.version ?? "none")
	if (built?.version === version && !(built.until && Date.now() > built.until))
		return !built.done && served !== null ? Promise.resolve(served) : built.xml
	const previous = served
	const next = buildSitemap(request, version)
	return previous !== null ? Promise.resolve(previous) : next
}

function buildSitemap(request: Request, version: string): Promise<string> {
	let incomplete = false
	const loading = { streaming: false }
	const xml = (async () => {
		await ensureTropes()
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
			urls.push(...(await browseUrls(places, kind, loading)), ...(await tropeGroupUrls(kind)))
			// Uncatalogued tropes with an indexed page. Without the directory the sitemap still goes out.
			const tropes = await indexedUncataloguedTropes(kind).catch(() => null)
			if (!tropes) incomplete = true
			for (const { slug, count } of tropes ?? [])
				urls.push({
					path: browsePath(place(kind, [ing("trope", slug)])),
					weight: count,
					print: `${slug}:${count}`,
				})
		}
		const paths = capUrls(urls)
		const prints = new Map<string, string>()
		// An empty print (an index whose places are still loading) is a print too: every listed page gets a date.
		for (const url of urls)
			if (url.print !== undefined && !prints.has(url.path)) prints.set(url.path, url.print)
		// Without the stored dates (Valkey unreachable) the sitemap goes out undated, and is built again later.
		// A build without the trope directory or a country's availability doesn't store its dates.
		const ready = !incomplete && !loading.streaming
		// A country whose availability is still loading lists none of its service pages: build again later.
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
	// A failed build isn't kept: the next request builds again. One that went out without the trope directory, a
	// country's availability or its dates is built again after RETRY_INCOMPLETE_MS.
	xml.then(
		(text) => {
			entry.done = true
			served = text
			if (incomplete && built?.xml === xml) built.until = Date.now() + RETRY_INCOMPLETE_MS
			else void storeSharedSitemap(text).catch(() => {})
		},
		() => {
			if (built?.xml === xml) built = null
		},
	)
	return xml
}
