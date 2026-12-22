// The movies to see had a list of their own here; they are on the Want to See page now, with the shows.
import type { LoaderFunctionArgs } from "@remix-run/node"
import { GUEST, moveResponse, oldToNew } from "~/domain/member-paths"

export function loader({ request }: LoaderFunctionArgs) {
	const url = new URL(request.url)
	const move = oldToNew(url.pathname, url.search, GUEST)
	if (!move) throw new Response("Not found", { status: 404 })
	return moveResponse(move)
}
