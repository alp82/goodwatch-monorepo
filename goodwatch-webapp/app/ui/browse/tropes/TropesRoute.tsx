// The tropes page (or the hand-written index that stands in for it) or a trope's page (catalogued or not) under the Browse row, as the splat route renders them.
import { type ComponentType, type CSSProperties, lazy, useState } from "react"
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
import { reloadOnStaleChunk } from "~/utils/stale-chunk"

type To = (a: Address, extra?: Record<string, string | undefined>) => string

// The tropes page's code and a trope page's code are chunks of their own: every other Browse page (genres, moods,
// blends) shares the splat route's chunk and would carry them. The browser loads the one a page needs before it
// hydrates the page (`tropesCode`, through the route's handle), so hydration renders it at once: a part that suspends
// while the page hydrates makes React drop the server's markup (React error 418). The server waits for it the first
// time (outside a Suspense boundary it is part of the shell), so the HTML is complete. On a navigation to the page
// React keeps the previous page on screen until the code is there, instead of showing an empty page.
function lazyView<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
	let loaded: ComponentType<P> | null = null
	const get = reloadOnStaleChunk(() =>
		load().then((module) => {
			loaded = module.default
			return module
		}),
	)
	const Lazy = lazy(get)
	/** The loaded view when its code is there, the lazy one otherwise. Fixed per mount: a new type would remount it. */
	function View(props: P) {
		const [Shown] = useState<ComponentType<P>>(
			() => loaded ?? (Lazy as unknown as ComponentType<P>),
		)
		return <Shown {...props} />
	}
	return { get, View }
}

const indexView = lazyView(() => import("~/ui/browse/tropes/IndexView"))
const tropeView = lazyView(() => import("~/ui/browse/tropes/TropeView"))
const IndexView = indexView.View
const TropeView = tropeView.View

/** The code a page of the splat route renders lazily, for the browser to load before it hydrates the page. */
export function tropesCode(data: unknown): Promise<unknown> | null {
	const page = (data as { page?: unknown } | null)?.page
	return page === "tropes-hub" || page === "tropes"
		? indexView.get()
		: page === "trope" || page === "trope-uncatalogued"
			? tropeView.get()
			: null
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
				) : (
					<TropeView data={data} to={to} />
				)}
			</div>
		</BrowsePageProvider>
	)
}
