// The Browse sitemap (`/sitemaps/sitemap_browse.xml`): selected indexable Browse pages for movies and shows, built from
// the loaded title snapshot so it always lists the places that have a page today. Four-segment paths (including service and trope group pages)
// stay accessible with their existing robots rules but are omitted here.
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
import { tropeBySlug } from "~/domain/tropes/catalog"
import {
	type BrowseUrl,
	PLACE_FAMILIES,
	capUrls,
	listTrope,
	sitemapXml,
} from "~/domain/browse/sitemap"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { breathe } from "./breathe"
import { browseLastmods, readSharedSitemap, storeSharedSitemap } from "./sitemap-lastmod.server"
import { type Places, openPlaces } from "./places.server"
import { streamingCountries } from "./streaming-stats.server"
import { indexedUncataloguedTropes } from "./trope-directory.server"
import { ensureWrittenTropes, pageTropeBySlug } from "./written-tropes.server"
import { fullTrope } from "./tropes-page.server"
import { ensureTropes, sitemapTropeIntros } from "./tropes.server"

type Candidate = BrowseUrl & { trope?: { id: string; slug: string; atlas: Places } }

async function addPage(
	out: Candidate[],
	a: Address,
	count: number,
	atlas: Places,
	parts: Ingredient[],
) {
	if (!isIndexable(a, count)) return
	await breathe()
	const t = parts[0].family === "trope" ? tropeBySlug(parts[0].slug) : undefined
	out.push({
		trope: t && { id: t.id, slug: t.slug, atlas },
		path: browsePath(a),
		weight: count,
		print: atlas.memberKeys(parts).join(","),
	})
}

/** An index page's print: its places (their counts move whenever a title in any of them crosses the vote line). */
const indexPrint = (refs: { slug: string }[]) => refs.map((ref) => ref.slug).join(",")

/** Resolve membership only when the full page and its short fallback disagree. */
async function filterIntros(urls: Candidate[]): Promise<BrowseUrl[]> {
	const ids = new Set<string>()
	for (const { trope } of urls)
		if (trope) {
			ids.add(trope.id)
			ids.add(pageTropeBySlug(trope.slug)?.id ?? trope.id)
		}
	const intros = await sitemapTropeIntros([...ids])
	const kept: BrowseUrl[] = []
	for (const url of urls) {
		if (url.trope) {
			const { id, slug, atlas } = url.trope
			const page = pageTropeBySlug(slug)
			const list = await listTrope(intros.get(id)!, page && intros.get(page.id), async () =>
				Boolean(await fullTrope(atlas, slug)),
			)
			if (!list) continue
		}
		kept.push(url)
	}
	return kept
}

/** The indexable Browse pages of one kind, at the US address (streaming per country). */
export async function browseUrls(
	places: (country: string) => Promise<Places>,
	kind: Kind,
	loading: { streaming: boolean } = { streaming: false },
): Promise<Candidate[]> {
	const out: Candidate[] = []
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
	// Streaming country indexes only.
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
		await Promise.all([ensureTropes(), ensureWrittenTropes()])
		const candidates: Candidate[] = []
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
			candidates.push(...(await browseUrls(places, kind, loading)))
			// Uncatalogued tropes with an indexed page. Without the directory the sitemap still goes out.
			const tropes = await indexedUncataloguedTropes(kind).catch(() => null)
			if (!tropes) incomplete = true
			const atlas = await places("us")
			for (const { id, slug, count } of tropes ?? [])
				candidates.push({
					trope: { id, slug, atlas },
					path: browsePath(place(kind, [ing("trope", slug)])),
					weight: count,
					print: `${slug}:${count}`,
				})
		}
		const urls = await filterIntros(candidates).catch(() => {
			// A failed read cannot establish which pages are safe to list. Retry without caching this build.
			incomplete = true
			return candidates.filter((url) => !url.trope)
		})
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
			if (!incomplete) void storeSharedSitemap(text).catch(() => {})
			else if (built?.xml === xml) built.until = Date.now() + RETRY_INCOMPLETE_MS
		},
		() => {
			if (built?.xml === xml) built = null
		},
	)
	return xml
}
