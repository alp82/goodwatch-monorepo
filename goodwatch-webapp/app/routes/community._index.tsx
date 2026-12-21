// The Community Overview: an overview of what makes the community great (owner, 2026-12-18), the first of the
// Community tabs. Activity moved to /community/activity; its old filtered addresses (/community?scope=…, ?show=…)
// redirect there. Everything here is read from caches: the week (overview.server.ts), the fun facts (the daily /stats
// snapshot), the Discord counts (never waited for long) and the sample Weekly email (rendered once a week).
import {
	json,
	type LinksFunction,
	type LoaderFunctionArgs,
	type MetaFunction,
} from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { COMMUNITY_PATHS, GUEST, handleOf, moveResponse, oldToNew } from "~/domain/member-paths"
import { discordCounts } from "~/server/community/discord-counts.server"
import { membersFun } from "~/server/community/members-fun.server"
import { communityOverview } from "~/server/community/overview.server"
import { weeklyEmailSample } from "~/server/community/weekly-email-sample.server"
import overviewCss from "~/ui/community/overview/overview.css?url"
import { OverviewPage } from "~/ui/community/overview/OverviewPage"
import { useCommunityOpened } from "~/ui/community/useCommunityOpened"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { assetBase, assetUrl } from "~/utils/asset-url"
import { buildMeta } from "~/utils/meta"

export { pageHeaders as headers } from "~/utils/headers"

export const meta: MetaFunction = () =>
	buildMeta({
		pageMeta: {
			title: "Community · GoodWatch",
			description: "What GoodWatch members rated, loved and finished in the last 7 days.",
			url: `https://goodwatch.app${COMMUNITY_PATHS.overview}`,
			image: "",
			alt: "This week's ratings on GoodWatch, by score",
		},
		robots: "noindex, follow",
	}) as ReturnType<MetaFunction>

export const links: LinksFunction = () => [
	{
		rel: "stylesheet",
		href: assetUrl(overviewCss),
		...(assetBase() ? { crossOrigin: "anonymous" as const } : {}),
	},
]

export async function loader({ request }: LoaderFunctionArgs) {
	const url = new URL(request.url)
	const move = oldToNew(url.pathname, url.search, GUEST)
	if (move) return moveResponse(move)
	const start = performance.now()
	const [week, fun, discord] = await Promise.all([
		communityOverview(),
		membersFun().catch((error) => {
			console.warn("Community overview: fun facts unavailable", error)
			return null
		}),
		discordCounts(),
	])
	const email = weeklyEmailSample()
	return json(
		{ week, fun, discord, email: email && { subject: email.subject, sent: email.sent } },
		{
			headers: {
				"Cache-Control": "public, max-age=60, s-maxage=60",
				"Server-Timing": `overview;dur=${(performance.now() - start).toFixed(1)}`,
			},
		},
	)
}

export default function CommunityOverview() {
	const { week, fun, discord, email } = useLoaderData<typeof loader>()
	const viewer = usePathViewer()
	const handle = handleOf(viewer)
	useCommunityOpened("overview", "everyone")
	return (
		<OverviewPage
			week={week}
			fun={fun}
			discord={discord}
			email={email}
			guest={viewer.kind === "guest"}
			invite={handle ? `/u/${encodeURIComponent(handle)}/taste/invite` : null}
		/>
	)
}
