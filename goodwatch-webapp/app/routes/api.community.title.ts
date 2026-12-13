// The people you follow who scored a title (?key=movie:603), fetched after paint for the piece beside the score.
// Members only, private and never stored: the title page's HTML stays the same for everyone and keeps its caching.
import { json, type LoaderFunctionArgs } from "@remix-run/node"
import { followsOnTitle } from "~/server/community/title-follows.server"
import { getUserIdFromRequest } from "~/utils/auth"

const PRIVATE = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const key = /^(movie|show):(\d{1,10})$/.exec(new URL(request.url).searchParams.get("key") ?? "")
	if (!key) return json({ error: "Unknown title" }, { status: 400, headers: PRIVATE })
	const viewer = await getUserIdFromRequest({ request })
	if (!viewer) return json({ people: [], more: 0 }, { status: 401, headers: PRIVATE })
	const place = { mediaType: key[1] as "movie" | "show", tmdbId: Number(key[2]) }
	return json(await followsOnTitle(viewer, place), { headers: PRIVATE })
}
