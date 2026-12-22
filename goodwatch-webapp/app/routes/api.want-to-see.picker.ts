// The Want to See page's Mood menu: My movies' choices, counted over the titles the page's other filters leave.
// Members only: GET /api/want-to-see/picker?type=show&find=dune&services=mine&moods=funny&taste=movie-603
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { listSortFromParams, listStateFromParams } from "~/domain/filter-state"
import { discoverFilterDefaults } from "~/server/discover-results.server"
import { getViewerContext } from "~/server/viewer.server"
import { wantToSeeList } from "~/server/want-to-see-list.server"
import { type WatchNextPicker, getTastePicker } from "~/server/watch-next.server"
import { parseTitleKey } from "~/utils/title-key"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const ctx = await getViewerContext(request)
	if (ctx.viewer.kind !== "member") return json({ error: "Sign in" }, { status: 401, headers })
	const state = listStateFromParams(params, discoverFilterDefaults(ctx))
	const { ranked } = await wantToSeeList(ctx, params, listSortFromParams(params))
	const wishlist = new Map(
		ranked.flatMap((key) => {
			const added = ctx.wishlist.get(key)
			const kept = state.type === "all" || parseTitleKey(key).mediaType === state.type
			return added && kept ? [[key, added] as const] : []
		}),
	)
	const picker = await getTastePicker(
		{ ...ctx, wishlist },
		{
			moods: state.moods,
			themes: state.themes,
			styles: state.styles,
			taste: state.tasteGroups,
			onMyServices: state.onMyServices,
		},
	)
	return json<WatchNextPicker>(picker, { headers })
}
