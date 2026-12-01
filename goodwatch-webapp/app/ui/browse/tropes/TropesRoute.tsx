// The tropes page (or the hand-written index that stands in for it) or a trope's page (catalogued or not) under the Browse row, as the splat route renders them.
import type { CSSProperties } from "react"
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
import { TropesHub } from "~/ui/browse/tropes/hub/TropesHub"
import { TropesIndex } from "~/ui/browse/tropes/TropesIndex"
import { UncataloguedTropePage } from "~/ui/browse/tropes/UncataloguedTropePage"

type To = (a: Address, extra?: Record<string, string | undefined>) => string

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
				{data.page === "tropes-hub" ? (
					<TropesHub start={data.data} to={to} />
				) : data.page === "tropes" ? (
					<TropesIndex data={data.data} to={to} />
				) : data.page === "trope-uncatalogued" ? (
					<UncataloguedTropePage data={data.data} address={data.address} to={to} />
				) : (
					<TropePage data={data.data} address={data.address} to={to} />
				)}
			</div>
		</BrowsePageProvider>
	)
}
