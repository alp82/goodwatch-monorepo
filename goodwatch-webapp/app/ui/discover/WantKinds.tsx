// Movies & Shows on the Want to See page, each with what the filters leave of it.
import { useLocation, useNavigation } from "@remix-run/react"
import type { TitleFormat } from "~/domain/title-type"
import type { FilterBarCounts } from "~/ui/filter-bar/types"
import { TitleKindControl } from "~/ui/title-kind/TitleKindControl"

const typeOf = (search: string): TitleFormat => {
	const type = new URLSearchParams(search).get("type")
	return type === "movie" || type === "show" ? type : "all"
}

export function WantKinds({ counts }: { counts: FilterBarCounts | null }) {
	const { pathname, search } = useLocation()
	const going = useNavigation().location
	const href = (kind: TitleFormat) => {
		const next = new URLSearchParams(search)
		next.delete("page")
		if (kind === "all") next.delete("type")
		else next.set("type", kind)
		const query = next.toString()
		return query ? `${pathname}?${query}` : pathname
	}
	const type = counts?.optionCounts.type
	return (
		<TitleKindControl
			value={typeOf(going && going.pathname === pathname ? going.search : search)}
			counts={type ? { movie: type.movie, show: type.show } : undefined}
			hrefs={{ movie: href("movie"), all: href("all"), show: href("show") }}
		/>
	)
}
