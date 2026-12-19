import { useCommunityOpened } from "~/ui/community/useCommunityOpened"
import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node"
import { useLoaderData, useSearchParams } from "@remix-run/react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import { ACTIVITY_FILTERS, activityFilter, type ActivityScope } from "~/domain/activity"
import { COMMUNITY_PATHS } from "~/domain/member-paths"
import { readActivity, type ActivityPage } from "~/server/community/activity.server"
import { weekStats, type WeekStats } from "~/server/community/week.server"
import type { SimilarTasteData } from "~/server/community/similar-taste.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { Suggestions, ThisWeek } from "~/ui/community/ActivityAside"
import { ActivityRows } from "~/ui/community/ActivityRows"
import { CommunitySignIn } from "~/ui/community/CommunitySignIn"
import { WRAP } from "~/ui/my-pages/style"
import { Segmented } from "~/ui/selection/Segmented"
import { getUserIdFromRequest, useUser } from "~/utils/auth"
import { buildMeta } from "~/utils/meta"
export { pageHeaders as headers } from "~/utils/headers"
export const meta: MetaFunction = () =>
	buildMeta({
		pageMeta: {
			title: "Activity · GoodWatch",
			description: "The newest ratings, reviews and finished shows from GoodWatch members.",
			url: `https://goodwatch.app${COMMUNITY_PATHS.activity}`,
			image: "",
			alt: "The newest ratings from GoodWatch members",
		},
		robots: "noindex, follow",
	}) as ReturnType<MetaFunction>

export async function loader({ request }: LoaderFunctionArgs) {
	if (await getUserIdFromRequest({ request }))
		return json(null, { headers: { "Cache-Control": "private, no-store" } })
	const kind = activityFilter(new URL(request.url).searchParams.get("show"))
	const [page, week] = await Promise.all([
		readActivity(null, { kinds: kind ? [kind] : [] }),
		weekStats(),
	])
	return json({ page, week }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } })
}

async function get<T>(url: string, signal: AbortSignal): Promise<T> {
	const res = await fetch(url, { signal, cache: "no-store" })
	if (!res.ok) throw Error("Unable to load activity")
	return res.json()
}

export default function Activity() {
	const initial = useLoaderData<typeof loader>()
	const { user } = useUser()
	const guest = !!initial && !user
	const [params, setParams] = useSearchParams()
	const show = ACTIVITY_FILTERS.find((f) => f.key === params.get("show")) ?? ACTIVITY_FILTERS[0]
	const requested = guest ? "everyone" : params.get("scope")
	const viewer = guest ? "guest" : user?.id
	const activity = useInfiniteQuery({
		queryKey: ["community", "activity", viewer, requested, show.kind],
		initialPageParam: null as string | null,
		initialData: guest ? { pages: [initial.page], pageParams: [null] } : undefined,
		enabled: !!viewer,
		gcTime: 0,
		refetchOnMount: !guest,
		queryFn: ({ signal, pageParam }) => {
			const query = new URLSearchParams()
			if (requested) query.set("scope", requested)
			if (show.kind) query.set("kinds", show.kind)
			if (pageParam) query.set("before", pageParam)
			return get<ActivityPage>("/api/community/activity?" + query, signal)
		},
		getNextPageParam: (last: ActivityPage) => last.more,
	})
	const { data: week } = useQuery({
		queryKey: ["community", "week"],
		initialData: initial?.week,
		queryFn: ({ signal }) => get<WeekStats>("/api/community/week", signal),
	})
	const similar = useQuery({
		queryKey: ["community", "suggestions", viewer, "activity"],
		enabled: !!user,
		gcTime: 0,
		queryFn: ({ signal }) => get<SimilarTasteData>("/api/taste/similar?view=activity", signal),
	})
	const pages = activity.data?.pages
	const first = pages?.[0]
	const scope = first?.scope
	useCommunityOpened("activity", scope)
	const controls = useRef<HTMLDivElement>(null)
	// Keep a linked filter visible in the phone's horizontal control without moving the page.
	useEffect(() => {
		const selected = controls.current?.querySelector<HTMLElement>(
			'[aria-label="Show"] [aria-checked="true"]',
		)
		const track = selected?.parentElement
		if (!selected || !track) return
		const offset = selected.getBoundingClientRect().left - track.getBoundingClientRect().left
		if (offset < 0 || offset + selected.offsetWidth > track.clientWidth)
			track.scrollLeft += offset - (track.clientWidth - selected.offsetWidth) / 2
	}, [show.key, scope])
	if (!first || !scope)
		return (
			<div className={`${WRAP} py-8 text-gray-400`}>
				{activity.isError ? (
					<button type="button" onClick={() => void activity.refetch()}>
						Retry Activity
					</button>
				) : (
					"Loading activity…"
				)}
			</div>
		)
	const page = { ...first, rows: pages.flatMap((p) => p.rows) }
	const remaining = pages[pages.length - 1].remaining
	const suggest = scope === "following" && !page.follows
	const people = (
		<Suggestions
			page={page}
			guest={guest}
			similar={similar.data}
			onFollow={() => {
				void activity.refetch()
				void similar.refetch()
			}}
		/>
	)
	return (
		<div
			className={`${WRAP} grid grid-cols-1 gap-5 pt-5 pb-16 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10 lg:pt-8`}
		>
			<div className="min-w-0">
				<h1 className="sr-only">Activity</h1>
				<div ref={controls} className="flex flex-wrap items-center gap-2">
					{guest ? (
						<CommunitySignIn />
					) : (
						<Segmented<ActivityScope>
							label="Whose activity"
							size="sm"
							options={[
								{ key: "following", label: "People you follow", count: page.follows },
								{ key: "everyone", label: "Everyone" },
							]}
							value={scope}
							onChange={(next) => {
								if (next === scope) return
								captureProductEvent("activity scope changed", { scope: next })
								setParams({ scope: next, show: show.key }, { preventScrollReset: true })
							}}
						/>
					)}
					<Segmented
						label="Show"
						className="max-sm:grid max-sm:w-full max-sm:grid-cols-[1fr_1fr_1.35fr] max-sm:rounded-2xl max-sm:[&>button]:justify-center max-sm:[&>button]:px-1 max-[375px]:[&>button]:text-xs"
						size="sm"
						value={show.key}
						options={[...ACTIVITY_FILTERS]}
						onChange={(next) => {
							if (next === show.key) return
							captureProductEvent("activity filter changed", { show: next })
							setParams({ scope, show: next }, { preventScrollReset: true })
						}}
					/>
				</div>
				{suggest ? <div className="mt-6">{people}</div> : <ActivityRows page={page} />}
				{activity.hasNextPage && (
					<button
						type="button"
						disabled={activity.isFetchingNextPage}
						onClick={() => void activity.fetchNextPage()}
						className="mt-4 rounded-full bg-white/10 px-5 py-3 text-sm font-bold text-white hover:bg-white/15"
					>
						{activity.isFetchNextPageError
							? "Try again"
							: page.follows >= 10 && scope === "following"
								? "Show " + Math.min(remaining, 12) + " more"
								: "Show more"}
					</button>
				)}
			</div>
			<aside className="min-w-0 space-y-8">
				{week && <ThisWeek week={week} />}
				{!suggest && people}
			</aside>
		</div>
	)
}
