import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { moveResponse, tastePath } from "~/domain/member-paths"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { getReviewQueue } from "~/server/my-scores.server"
import { loadProfileShell } from "~/server/profile/page.server"
import { ReviewMore } from "~/ui/my-library/scores/ReviewMore"
import { START_AFTER_PAINT } from "~/utils/start-after-paint"

export const handle = START_AFTER_PAINT
export { pageHeaders as headers } from "~/utils/headers"
export const meta: MetaFunction = ({ params }) => [
	{ title: `Review more · @${params.handle} · GoodWatch` },
	{ name: "robots", content: "noindex, nofollow" },
]

export const loader = presentCatalogLoader(
	async ({ request, params }: LoaderFunctionArgs) => {
		const loaded = await loadProfileShell(request, params.handle ?? "")
		if (loaded instanceof Response) return loaded
		const { shell, ownerId } = loaded
		if (shell.viewer !== "owner")
			throw moveResponse({
				to: tastePath(shell.handle, "reviews", { as: new URL(request.url).searchParams.get("as") }),
				status: 302,
				private: true,
			})
		const { queue } = await getReviewQueue(ownerId)
		queue.sort((a, b) => (b.ratedAt ?? "").localeCompare(a.ratedAt ?? ""))
		return json({ ownerId, titles: queue }, { headers: { "Cache-Control": "private, no-store" } })
	},
	{ live: true },
)

export default function ProfileReviewMore() {
	const { ownerId, titles } = useLoaderData<typeof loader>()
	return <ReviewMore key={ownerId} ownerId={ownerId} titles={titles} />
}
