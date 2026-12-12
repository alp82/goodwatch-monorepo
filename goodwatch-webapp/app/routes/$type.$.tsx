import { showsNotInterested } from "~/domain/show-not-interested"
import { categoryPagePath } from "~/domain/browse/window"
import { boundedFilterLoader } from "~/server/filter-loader.server"
// Every Browse address below a kind (`/movies/moods/cozy`, `/all/moods/cozy/comedy?with=trope:final-girl`,
// `/movies/streaming/us/netflix`, ...). An old address answers 301 straight to its final new address
// (domain/browse/redirects.ts); an address the tree doesn't know answers 404, never a redirect to a hub.
// docs/implementation/explore-rethink/spec.md
import {
	type LoaderFunctionArgs,
	type MetaFunction,
	redirect,
	redirectDocument,
} from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import type { CSSProperties } from "react"
import {
	type Address,
	FAMILY,
	browsePath,
	kindLabel,
	canonicalPath,
	kindOfSeg,
	parse,
} from "~/domain/browse/address"
import { copyFor } from "~/domain/browse/copy-lookup"
import { notFound } from "~/domain/browse/not-found"
import { browseCrumbs, isIndexable } from "~/domain/browse/indexing"
import { browseRedirect, finalAddress, legacyGenreFallback } from "~/domain/browse/redirects"
import { loadAddEntry } from "~/server/browse/add-entry.server"
import { peekOf } from "~/server/browse/blend.server"
import { loadMarks } from "~/server/browse/card-marks.server"
import { indexPageOf, loadIndexPage, pageCards } from "~/server/browse/index-pages.server"
import { placeDisplayData } from "~/server/browse/place-display.server"
import { loadPlacePage } from "~/server/browse/place-page.server"
import { PlacesNotReady, openPlaces } from "~/server/browse/places.server"
import { streamingRoute } from "~/server/browse/streaming-page.server"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { BrowseRow } from "~/ui/browse/BrowseRow"
import { IndexPage } from "~/ui/browse/IndexPage"
import { BrowsePageProvider } from "~/ui/browse/page-context"
import { isTuned, settingsWithFine } from "~/domain/browse/tune"
import { rankedStageTitles, stagePosterPreloads } from "~/ui/browse/place/stage-posters"
import { PlacePage } from "~/ui/browse/place/PlacePage"
import { ensureTropes } from "~/server/browse/tropes.server"
import {
	ensureAddressTropes,
	ensureWrittenTropes,
	namesWrittenTrope,
} from "~/server/browse/written-tropes.server"
import {
	tropeListRoute,
	tropesRoute,
	uncataloguedTropeRoute,
} from "~/server/browse/tropes-route.server"
import { TropesRoute, tropesCode } from "~/ui/browse/tropes/TropesRoute"
import { crumbsOf } from "~/ui/browse/place/PlaceHead"
import { StreamingPage, streamingMeta } from "~/ui/browse/streaming/StreamingRoute"
import { legacyGenreDocumentForLoader } from "~/server/browse/genre-data-request.server"
import { buildMeta } from "~/utils/meta"
import type { HydrationCodeHandle } from "~/utils/hydration-code"
import { EXPLORE_AFTER_PAINT } from "~/utils/start-after-paint"

export const handle = {
	...EXPLORE_AFTER_PAINT,
	hydrationCode: tropesCode,
} satisfies HydrationCodeHandle

const trimmed = (pathname: string) => pathname.replace(/\/+$/, "") || "/"

/** The page a single place opens: moods, genres, themes and styles have the place page; every blend has it too. */
const isPlacePage = (a: Address) =>
	a.view === "place" &&
	(a.parts.length > 1 || ["mood", "genre", "theme", "style"].includes(a.parts[0]?.family ?? ""))

const site = (path: string) => `https://goodwatch.app${path}`

const canonicalLoader = async ({ params, request }: LoaderFunctionArgs) => {
	const kind = kindOfSeg(params.type)
	if (!kind) throw notFound()
	const url = new URL(request.url)
	const pathname = trimmed(url.pathname)
	if (browseRedirect(pathname, url.search)) throw redirect(finalAddress(pathname, url.search), 301)

	const segs = pathname.split("/").filter(Boolean)
	const country = segs[1] === "streaming" && segs[2] ? segs[2] : "us"
	let atlas: Awaited<ReturnType<typeof openPlaces>>
	try {
		atlas = await openPlaces(request, kind, country)
	} catch (error) {
		if (error instanceof PlacesNotReady)
			throw new Response("Loading", {
				status: 503,
				headers: { "Retry-After": "5", "Cache-Control": "no-store" },
			})
		throw error
	}
	await ensureWrittenTropes()
	// A group's or a letter's list on the tropes page: not a place, so the address parser doesn't know it.
	if (segs[1] === "tropes") {
		const list = await tropeListRoute(atlas, segs.slice(2), url.searchParams)
		if (list) return list
	}
	const address = parse(pathname, url.searchParams, atlas)
	// A trope without written text has a short page of its own; the address parser doesn't know it.
	if (!address && segs[1] === "tropes" && segs[2] && !segs[3]) {
		const uncatalogued = await uncataloguedTropeRoute(atlas, kind, segs[2])
		if (uncatalogued) return uncatalogued
	}
	if (!address) {
		// An old genre page that has no page any more moves to its kind's genre index.
		const fallback =
			segs[1] === "genres" && segs[2] && !segs[3] ? legacyGenreFallback(kind, segs[2]) : null
		if (fallback) throw redirect(fallback, 301)
		throw notFound()
	}

	// A place can offer tropes in its Add menu. Only a selected trope needs its full membership before
	// ranking starts. Family directories load their own data, including the dedicated trope directory.
	if (address.view === "place") {
		const memberships = ensureTropes()
		if (address.parts.some((part) => part.family === "trope"))
			await Promise.all([memberships, ensureAddressTropes(address)])
	}

	// The streaming index of a country (one service alone is a room page, below).
	const stream = await streamingRoute(atlas, address, notFound)
	if (stream) return { page: "stream" as const, route: stream }

	// The pantry's preview: a few posters of the blend with one more ingredient (the Add button asks with `?peek=1`).
	if (url.searchParams.get("peek") === "1" && address.view === "place")
		return { page: "peek" as const, data: await peekOf(atlas, address.parts) }

	// The tropes index and a single trope's page (a trope blended with anything else is a place page).
	const tropes = await tropesRoute(atlas, address, url.searchParams)
	if (tropes) return tropes

	if (atlas.viewer.member && address.view === "place" && atlas.ctx.notInterested.size)
		address.hideNotInterested = !showsNotInterested(request.headers.get("Cookie"))

	if (isPlacePage(address)) {
		const args = { request, url, address, atlas }
		const data = placeDisplayData(await loadPlacePage(args))
		const count = atlas.count(address.parts)
		const lead = address.parts[0]
		return {
			page: "place" as const,
			address,
			data,
			viewer: atlas.viewer,
			marks: await loadMarks(atlas, data.room.goesWith),
			title: data.room.title,
			description:
				(address.parts.length === 1 ? copyFor(kind, lead.family, lead.slug)?.lede : null) ??
				data.dz.lede ??
				"",
			canonical:
				address.page && address.parts.length === 1 && categoryPagePath(pathname)
					? canonicalPath({ ...address, page: undefined }) + "?page=" + address.page
					: canonicalPath(address),
			indexable: isIndexable(address, count) && !namesWrittenTrope(address),
		}
	}
	const index = indexPageOf(address)
	if (index && index !== "hub") {
		// Native Remix link prefetches can use the old data URL as well as open tabs from a prior build.
		const legacyDocument = legacyGenreDocumentForLoader()
		if (index === "genres" && legacyDocument)
			throw redirectDocument(legacyDocument, { headers: { "Cache-Control": "private, no-store" } })
		// A service without titles in this country has no page here.
		if (index === "service" && atlas.streamingReady && atlas.count(address.parts) === 0)
			throw notFound()
		const page = await loadIndexPage(index, { request, url, address, atlas })
		const lead = address.parts[0]
		const family = address.view === "family" ? address.family : undefined
		const single = address.view === "place" ? atlas.name(address.parts) : null
		const fam = family ? FAMILY[family] : null
		const deck = {
			mood: "moods",
			genre: "genres",
			decade: "decades",
			country: "countries",
		} as const
		return {
			page: "index" as const,
			address,
			index: page,
			viewer: atlas.viewer,
			marks: await loadMarks(atlas, pageCards(page)),
			entry: await loadAddEntry(atlas, address),
			title: single ?? `${kindLabel(kind)} by ${fam?.one.toLowerCase() ?? ""}`,
			description:
				(lead ? copyFor(kind, lead.family, lead.slug)?.lede : null) ??
				(family && family in deck
					? copyFor(kind, "hub", deck[family as keyof typeof deck])?.lede
					: null) ??
				"",
			canonical: canonicalPath(address),
			// The room pages of a decade, a country or a service are single places; the family indexes are listed.
			indexable: isIndexable(address, lead ? atlas.count(address.parts) : 0),
		}
	}
	throw notFound()
}

type PageData = Awaited<ReturnType<typeof canonicalLoader>>
type TropesPage = "tropes-hub" | "tropes" | "trope" | "trope-uncatalogued"
const TROPES_PAGES: ReadonlySet<string> = new Set<TropesPage>([
	"tropes-hub",
	"tropes",
	"trope",
	"trope-uncatalogued",
])
const isTropesPage = <D extends { page: PageData["page"] }>(
	data: D,
): data is Extract<D, { page: TropesPage }> => TROPES_PAGES.has(data.page)

export const loader = presentCatalogLoader(boundedFilterLoader(canonicalLoader), { live: true })

export const meta: MetaFunction<typeof loader> = ({ data, location }) => {
	if (!data || data.page === "peek") return [{ title: "Page Not Found | GoodWatch" }]
	if (isTropesPage(data)) return buildMeta(data.meta)
	if (data.page === "stream") return streamingMeta(data.route)
	if (data.page === "index")
		return buildMeta({
			pageMeta: {
				title: `${data.title} | GoodWatch`,
				description: data.description,
				url: site(data.canonical),
				image: `https://goodwatch.app/images/heroes/hero-${data.address.kind === "show" ? "shows" : "movies"}.png`,
				alt: data.title,
			},
			breadcrumbs: browseCrumbs(data.address, data.title),
			robots: data.indexable ? undefined : "noindex, follow",
		})
	const crumbs = crumbsOf(data.data, data.address, (a) => browsePath(a)).map((c) => ({
		label: c.label,
		path: "to" in c && c.to ? c.to : data.canonical,
	}))
	const placeMeta = buildMeta({
		pageMeta: {
			title: `${data.title} | GoodWatch`,
			description: data.description,
			url: site(data.canonical),
			image: `https://goodwatch.app/images/heroes/hero-${data.address.kind === "show" ? "shows" : "movies"}.png`,
			alt: data.title,
		},
		breadcrumbs: crumbs,
		robots: data.indexable ? undefined : "noindex, follow",
	})
	const { dz, list, pool } = data.data
	const settings = settingsWithFine(dz.dials, location.search)
	const shown = isTuned(settings) ? rankedStageTitles(pool, dz.dials, settings) : list.titles
	return [...placeMeta, ...stagePosterPreloads(shown)]
}

const to = (a: Address, extra?: Record<string, string | undefined>) => browsePath(a, extra)

export default function BrowsePage() {
	const data = useLoaderData<typeof loader>()
	if (data.page === "peek") return null
	if (isTropesPage(data)) return <TropesRoute data={data} to={to} />
	if (data.page === "stream") return <StreamingPage data={data.route} />
	if (data.page === "index")
		return (
			<BrowsePageProvider value={{ marks: data.marks, entry: data.entry }}>
				<div
					className="pb-16"
					style={{ "--browse-head-top": "calc(4rem + 93px)" } as CSSProperties}
				>
					<BrowseRow address={data.address} streamingCountry={data.viewer.country.toLowerCase()} />
					<IndexPage page={data.index} address={data.address} viewer={data.viewer} to={to} />
				</div>
			</BrowsePageProvider>
		)
	return (
		<BrowsePageProvider value={{ marks: data.marks, entry: null }}>
			{/* The Browse row adds 44px under the tab row from `lg`: a sticky bar inside the page sits under it. */}
			<div className="pb-16" style={{ "--browse-head-top": "calc(4rem + 93px)" } as CSSProperties}>
				<BrowseRow address={data.address} streamingCountry={data.viewer.country.toLowerCase()} />
				<PlacePage data={data.data} address={data.address} to={to} viewer={data.viewer} />
			</div>
		</BrowsePageProvider>
	)
}
