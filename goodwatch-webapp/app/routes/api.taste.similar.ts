import { json, type LoaderFunctionArgs } from "@remix-run/node"
import { getSimilarTaste } from "~/server/community/similar-taste.server"
import { getUserIdFromRequest } from "~/utils/auth"

// Deferred separately from the portrait. Never accept a subject id or share this response.
export async function loader({ request }: LoaderFunctionArgs) {
	const headers = { "Cache-Control": "private, no-store" }
	const viewer = await getUserIdFromRequest({ request })
	if (!viewer || new URL(request.url).searchParams.get("as") === "visitor")
		return json(null, { status: 404, headers })
	const view = new URL(request.url).searchParams.get("view")
	return json(
		await getSimilarTaste(viewer, view === "activity" || view === "find" ? view : "taste"),
		{ headers },
	)
}
