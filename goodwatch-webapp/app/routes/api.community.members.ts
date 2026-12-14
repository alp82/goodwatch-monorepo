import { json, type LoaderFunctionArgs } from "@remix-run/node"
import { memberLists, searchMembers } from "~/server/community/member-search.server"
import { getUserIdFromRequest } from "~/utils/auth"

export async function loader({ request }: LoaderFunctionArgs) {
	const viewer = (await getUserIdFromRequest({ request })) ?? null
	const params = new URL(request.url).searchParams
	const data =
		params.get("part") === "lists"
			? { lists: await memberLists(viewer) }
			: { members: await searchMembers(viewer, params.get("q") ?? "") }
	return json(data, {
		headers: {
			"Cache-Control": viewer ? "private, no-store" : "public, max-age=60",
			Vary: "Cookie",
		},
	})
}
