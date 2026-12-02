// The tropes page (or the hand-written index that stands in for it) or a trope's page (catalogued or not) under the Browse row, as the splat route renders them.
import { type ComponentProps, type CSSProperties, lazy, useState } from "react"
import type { Address } from "~/domain/browse/address"
import type {
	TropePageData,
	TropesIndexData,
	UncataloguedTropePageData,
} from "~/domain/tropes/pages"
import type { HubStart } from "~/domain/tropes/hub"
import type { EntryData } from "~/server/browse/add-entry.server"
import { BrowseRow } from "~/ui/browse/BrowseRow"
import { BrowsePageProvider } from "~/ui/browse/page-context"
import { TropePage } from "~/ui/browse/tropes/TropePage"
import { UncataloguedTropePage } from "~/ui/browse/tropes/UncataloguedTropePage"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"

type To = (a: Address, extra?: Record<string, string | undefined>) => string

// The tropes page's own code is a chunk of its own: every other Browse page (genres, moods, blends, a trope's page)
// shares the splat route's chunk and would carry it. The browser loads it before it hydrates the page
// (`tropesIndexCode`, through the route's handle), so hydration renders it at once: a part that suspends while the
// page hydrates makes React drop the server's markup (React error 418). The server waits for it the first time (outside
// a Suspense boundary it is part of the shell), so the HTML is complete. On a navigation to the page React keeps the
// previous page on screen until the code is there, instead of showing an empty page.
let loaded: typeof import("~/ui/browse/tropes/IndexView") | null = null
const loadIndexView = reloadOnStaleChunk(() =>
	import("~/ui/browse/tropes/IndexView").then((module) => {
		loaded = module
		return module
	}),
)
const LazyIndexView = lazy(loadIndexView)

/** The code a page of the splat route renders lazily, for the browser to load before it hydrates the page. */
export function tropesIndexCode(data: unknown): Promise<unknown> | null {
	const page = (data as { page?: unknown } | null)?.page
	return page === "tropes-hub" || page === "tropes" ? loadIndexView() : null
}

/** The loaded view when its code is there, the lazy one otherwise. Fixed per mount: a new type would remount it. */
function IndexView(props: ComponentProps<typeof LazyIndexView>) {
	const [View] = useState(() => loaded?.default ?? LazyIndexView)
	return <View {...props} />
}

export function TropesRoute({
	data,
	to,
}: {
	data:
		| {
				page: "tropes-hub"
				address: Address
				data: HubStart
				entry: EntryData | null
				country: string
		  }
		| {
				page: "tropes"
				address: Address
				data: TropesIndexData
				entry: EntryData | null
				country: string
		  }
		| {
				page: "trope"
				address: Address
				data: TropePageData
				entry: EntryData | null
				country: string
		  }
		| {
				page: "trope-uncatalogued"
				address: Address
				data: UncataloguedTropePageData
				entry: EntryData | null
				country: string
		  }
	to: To
}) {
	return (
		<BrowsePageProvider value={{ marks: null, entry: data.entry }}>
			<div style={{ "--browse-head-top": "calc(4rem + 93px)" } as CSSProperties}>
				<BrowseRow address={data.address} streamingCountry={data.country} />
				{data.page === "tropes-hub" || data.page === "tropes" ? (
					<IndexView data={data} to={to} />
				) : data.page === "trope-uncatalogued" ? (
					<UncataloguedTropePage data={data.data} address={data.address} to={to} />
				) : (
					<TropePage data={data.data} address={data.address} to={to} />
				)}
			</div>
		</BrowsePageProvider>
	)
}
