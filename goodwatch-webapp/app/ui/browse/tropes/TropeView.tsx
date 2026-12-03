// A trope's page, catalogued or not. Only trope pages need this code, so the splat route loads it as a chunk of its
// own (TropesRoute.tsx), as it does the tropes page's.
import type { Address } from "~/domain/browse/address"
import type { TropePageData, UncataloguedTropePageData } from "~/domain/tropes/pages"
import { TropePage } from "~/ui/browse/tropes/TropePage"
import { UncataloguedTropePage } from "~/ui/browse/tropes/UncataloguedTropePage"

type To = (a: Address, extra?: Record<string, string | undefined>) => string

export type TropeViewData =
	| { page: "trope"; address: Address; data: TropePageData }
	| { page: "trope-uncatalogued"; address: Address; data: UncataloguedTropePageData }

export default function TropeView({ data, to }: { data: TropeViewData; to: To }) {
	return data.page === "trope-uncatalogued" ? (
		<UncataloguedTropePage data={data.data} address={data.address} to={to} />
	) : (
		<TropePage data={data.data} address={data.address} to={to} />
	)
}
