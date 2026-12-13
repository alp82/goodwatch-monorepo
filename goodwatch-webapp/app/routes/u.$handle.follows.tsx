import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { loadFollows } from "~/server/community/lists.server"
import { FollowLists } from "~/ui/community/FollowLists"
import { getUserIdFromRequest } from "~/utils/auth"

export { pageHeaders as headers } from "~/utils/headers"
export async function loader({ request, params }: LoaderFunctionArgs) {
	const viewer = await getUserIdFromRequest({ request })
	const data = await loadFollows(
		viewer ?? null,
		params.handle ?? "",
		new URL(request.url).searchParams,
	)
	return json(data, { headers: { "Cache-Control": "private, no-store" } })
}
export const meta: MetaFunction = () => [
	{ title: "Following and followers | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

export default function Follows() {
	return <FollowLists {...useLoaderData<typeof loader>()} />
}
