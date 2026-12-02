// The tropes page itself (`/movies/tropes`, its group and letter lists, or the hand-written index that stands in for
// it). No other Browse page needs this code, so the splat route loads it as a chunk of its own (TropesRoute.tsx).
import type { Address } from "~/domain/browse/address"
import type { HubStart } from "~/domain/tropes/hub"
import type { TropesIndexData } from "~/domain/tropes/pages"
import { TropesIndex } from "~/ui/browse/tropes/TropesIndex"
import { TropesHub } from "~/ui/browse/tropes/hub/TropesHub"

type To = (a: Address, extra?: Record<string, string | undefined>) => string

export type IndexViewData =
	| { page: "tropes-hub"; data: HubStart }
	| { page: "tropes"; data: TropesIndexData }

export default function IndexView({ data, to }: { data: IndexViewData; to: To }) {
	return data.page === "tropes-hub" ? (
		<TropesHub start={data.data} to={to} />
	) : (
		<TropesIndex data={data.data} to={to} />
	)
}
