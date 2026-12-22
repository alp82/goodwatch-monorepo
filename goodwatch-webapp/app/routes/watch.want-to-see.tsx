// Watch › Want to See. The member's whole list, movies and shows, with Discover's filters,
// sorts and grid over it (server/want-to-see-list.server.ts).
import type { LoaderFunctionArgs, MetaFunction } from "@remix-run/node"
import { type ShouldRevalidateFunction, useLoaderData } from "@remix-run/react"
import { filterQuery, filterStateFromParams, listSortFromParams } from "~/domain/filter-state"
import {
	SnapshotNotLoaded,
	discoverFilterDefaults,
	getDiscoverResults,
} from "~/server/discover-results.server"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { getViewerContext } from "~/server/viewer.server"
import { wantToSeeList } from "~/server/want-to-see-list.server"
import { DiscoverPage, wantQuery } from "~/ui/discover/DiscoverPage"
import { type InitialBrowse, browseKey } from "~/ui/discover/useDiscoverBrowse"

import { WRAP } from "~/ui/my-pages/bits"
import { SignUpPrompt } from "~/ui/sign-up-prompt/SignUpPrompt"

export { pageHeaders as headers } from "~/utils/headers"

export const meta: MetaFunction = () => [
	{ title: "Want to See | GoodWatch" },
	{ name: "description", content: "Every movie and show you want to see." },
	{ name: "robots", content: "noindex, follow" },
]

export const shouldRevalidate: ShouldRevalidateFunction = ({
	currentUrl,
	nextUrl,
	formMethod,
	defaultShouldRevalidate,
}) => (currentUrl.pathname === nextUrl.pathname && !formMethod ? false : defaultShouldRevalidate)

async function canonicalLoader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const ctx = await getViewerContext(request)
	const defaults = discoverFilterDefaults(ctx)
	const state = filterStateFromParams(params, defaults)
	const sort = listSortFromParams(params)
	const list = await wantToSeeList(ctx, params, sort)
	let initial: InitialBrowse | null = null
	try {
		initial = {
			key: browseKey(
				wantQuery(filterQuery(state, sort, defaults), params.get("find") ?? ""),
				false,
				undefined,
				ctx.language ?? "en",
			),
			pages: [
				await getDiscoverResults(ctx, {
					state,
					sort: list.sort,
					ranked: list.ranked,
					list: true,
					forYou: false,
					page: 1,
				}),
			],
		}
	} catch (error) {
		if (!(error instanceof SnapshotNotLoaded)) throw error
	}
	return {
		initial,
		member: ctx.viewer.kind === "member",
		hasServices: ctx.services.length > 0,
		savedForYou: ctx.forYou,
		searchScope: { country: ctx.country, services: ctx.services },
	}
}

export const loader = presentCatalogLoader(canonicalLoader, { live: true })

export default function WantToSee() {
	const data = useLoaderData<Awaited<ReturnType<typeof canonicalLoader>>>()
	if (!data.member)
		return (
			<div className={`${WRAP} pt-6 pb-24`}>
				<SignUpPrompt
					feature="watchNext"
					words={{
						title: "Sign up to keep what you want to see",
						detail: "Every movie and show you save, with filters, on every device.",
					}}
					size="card"
					className="max-w-xl"
				/>
			</div>
		)
	return <DiscoverPage {...data} list="want" />
}
