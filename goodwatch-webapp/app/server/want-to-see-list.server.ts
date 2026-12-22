// The member's whole Want to See list as a list Discover's filters run over. The keys come in
// the list's own order (last added first), so the title filter's "relevance" keeps that order; the sorts that need the
// added date or the name are done here, everything else by the filter itself.
import type { ListSort, SortKey } from "~/domain/filter-state"
import { sortKey } from "~/domain/my-library"
import { titlesOf } from "~/server/my-library.server"
import type { ViewerContext } from "~/server/viewer.server"
import type { MediaKey } from "~/types/user-data"
import { type TitleKey, parseTitleKey } from "~/utils/title-key"

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()

export const isWantList = (params: URLSearchParams) => params.get("list") === "want"

export async function wantToSeeList(
	ctx: ViewerContext,
	params: URLSearchParams,
	sort: ListSort,
): Promise<{ ranked: TitleKey[]; sort: SortKey }> {
	let keys = [...ctx.wishlist]
		.sort(([a, at], [b, bt]) => bt.getTime() - at.getTime() || a - b)
		.map(([key]) => key)
	const find = fold(params.get("find") ?? "")
	if (find || sort === "title") {
		const media = new Map<TitleKey, MediaKey>()
		for (const key of keys) {
			const { mediaType, tmdbId } = parseTitleKey(key)
			media.set(key, `${mediaType}-${tmdbId}` as MediaKey)
		}
		const names = await titlesOf([...media.values()])
		const nameOf = (key: TitleKey) => names.get(media.get(key) as MediaKey) ?? ""
		if (find) keys = keys.filter((key) => fold(nameOf(key)).includes(find))
		if (sort === "title")
			keys.sort((a, b) => sortKey(nameOf(a)).localeCompare(sortKey(nameOf(b)), "en"))
	}
	if (sort === "waiting") keys.reverse()
	return { ranked: keys, sort: sort === "waiting" || sort === "title" ? "relevance" : sort }
}
