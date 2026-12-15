import { useCommunityOpened } from "~/ui/community/useCommunityOpened"
import { type LoaderFunctionArgs, type MetaFunction, json, redirect } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { COMMUNITY_PATHS, SHOW_COMMUNITY_LEADERBOARDS } from "~/domain/member-paths"
import { loadLeaderboards } from "~/server/leaderboards/page.server"
import { Leaderboards } from "~/ui/leaderboards/Leaderboards"
import { WRAP } from "~/ui/my-pages/style"
import { buildMeta } from "~/utils/meta"
export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request }: LoaderFunctionArgs) {
	if (!SHOW_COMMUNITY_LEADERBOARDS) {
		throw redirect(COMMUNITY_PATHS.activity, { headers: { "Cache-Control": "no-store" } })
	}
	return json(await loadLeaderboards(request), {
		headers: { "Cache-Control": "private, no-store" },
	})
}

export const meta: MetaFunction = () =>
	buildMeta({
		pageMeta: {
			title: "Leaderboards · GoodWatch",
			description:
				"Who wrote the most reviews, got the most helpful reactions, made share lists, saw shows through and found hidden gems this month.",
			url: "https://goodwatch.app/community/leaderboards",
			image: "",
			alt: "GoodWatch leaderboards",
		},
		robots: "noindex, follow",
	}) as ReturnType<MetaFunction>

export default function LeaderboardsPage() {
	const data = useLoaderData<typeof loader>()
	const scope = data.ready && data.signedIn && data.people.length ? "following" : "everyone"
	useCommunityOpened("leaderboards", scope)
	return (
		<div className={`${WRAP} pt-6 pb-16 sm:pt-10`}>
			{data.ready ? (
				<Leaderboards
					ranges={data.ranges}
					signedIn={data.signedIn}
					people={data.people}
					faces={data.faces}
				/>
			) : (
				<p className="text-gray-300">The leaderboards are being counted. Try again in a minute.</p>
			)}
		</div>
	)
}
