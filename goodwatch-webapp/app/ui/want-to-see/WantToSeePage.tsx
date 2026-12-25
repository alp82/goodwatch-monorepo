// Watch › Want to See: every movie and show on the member's list, in Discover's grid, 40 more as they scroll. The
// controls are the page's own few (ListControls.tsx); the results come from Discover's endpoint, which runs the
// filters over the list (server/want-to-see-list.server.ts). A title taken off stays in place until the list loads
// again, so the same button puts it back.
import { Link, useLocation, useSearchParams } from "@remix-run/react"
import { MotionConfig } from "framer-motion"
import { useEffect, useMemo } from "react"
import { useInView } from "react-intersection-observer"
import { DISCOVER_DEFAULTS, type SearchScope } from "~/domain/discover-search"
import { useUserData } from "~/routes/api.user-data"
import { discoveryProperties } from "~/telemetry/product-events"
import { useProductExposure } from "~/telemetry/useProductAnalytics"
import { DiscoverGrid } from "~/ui/discover/DiscoverGrid"
import { type InitialBrowse, useDiscoverBrowse } from "~/ui/discover/useDiscoverBrowse"
import { NextPageLink } from "~/ui/explore/GridUtils"
import { sortShown, tasteStateOf, wantSorts } from "~/ui/filter-bar/labels"
import { useFilterState } from "~/ui/filter-bar/useFilterState"
import { Spinner } from "~/ui/wait/Spinner"
import { type TitleKey, titleKey } from "~/utils/title-key"
import { PremiereRow } from "./PremiereRow"
import { ListControls } from "./ListControls"
import { wantQuery } from "./list-query"

const TEXT_BUTTON =
	"cursor-pointer font-bold text-amber-400 underline-offset-4 hover:text-amber-300 hover:underline"

export interface WantToSeePageProps {
	initial: InitialBrowse | null
	/** The viewer's country and saved services. */
	searchScope: SearchScope
}

export function WantToSeePage({ initial, searchScope }: WantToSeePageProps) {
	const [params, setParams] = useSearchParams()
	const find = params.get("find") ?? ""
	const filters = useFilterState({ defaults: DISCOVER_DEFAULTS, member: true, listed: true })
	const { data: mine } = useUserData()
	const saved = useMemo(
		() =>
			mine
				? new Set(
						Object.keys(mine.wishlist ?? {}).map((key) => {
							const [type, id] = key.split("-")
							return titleKey(type as "movie" | "show", Number(id))
						}),
					)
				: null,
		[mine],
	)
	const query = wantQuery(filters.query, find)
	const browse = useDiscoverBrowse({
		query,
		forYou: false,
		member: true,
		guest: null,
		initial,
		onList: (key: TitleKey) => !saved || saved.has(key),
	})
	const first = browse.data?.pages[0] ?? null
	// Each title once: a page may repeat one when the list changed between the two requests.
	const cards = useMemo(
		() => [
			...new Map(
				(browse.data?.pages ?? []).flatMap((page) => page.cards).map((card) => [card.key, card]),
			).values(),
		],
		[browse.data],
	)
	const answered = !browse.isPlaceholderData && Boolean(first)

	const setFind = (text: string) =>
		setParams(
			(previous) => {
				const out = new URLSearchParams(previous)
				if (text) out.set("find", text)
				else out.delete("find")
				out.delete("page")
				return out
			},
			{ replace: true, preventScrollReset: true },
		)

	useProductExposure(
		"discovery results shown",
		answered ? `${params.toString()}:${cards.map((card) => card.key).join(",")}` : null,
		{
			...discoveryProperties(params),
			result_count: cards.length,
			source: "want to see",
			on_my_services: filters.state.onMyServices,
			for_you: false,
			sort: filters.sort,
			moods: filters.state.moods,
			country: searchScope.country,
			service_ids: searchScope.services,
		},
	)

	const { ref: moreRef, inView } = useInView({ rootMargin: "600px 0px" })
	const { hasNextPage, isFetching, isFetchNextPageError, isPlaceholderData, fetchNextPage } = browse
	useEffect(() => {
		if (inView && hasNextPage && !isFetching && !isFetchNextPageError && !isPlaceholderData)
			void fetchNextPage()
	}, [inView, hasNextPage, isFetching, isFetchNextPageError, isPlaceholderData, fetchNextPage])

	// The way on without scripts.
	const { pathname, search } = useLocation()
	const lastPage = browse.data?.pages.at(-1)?.page
	const nextPageUrl = useMemo(() => {
		if (!hasNextPage) return null
		const next = new URLSearchParams(search)
		next.set("page", String((lastPage ?? 0) + 1))
		return `${pathname}?${next}`
	}, [hasNextPage, lastPage, pathname, search])

	const taste = tasteStateOf(first)
	const narrowed = Boolean(find) || Boolean(first?.hidden)
	const nothing = answered && first?.total === 0
	return (
		<MotionConfig reducedMotion="user">
			<div className="mx-auto max-w-7xl px-4 pt-5 lg:pt-8">
				<ListControls
					filters={filters}
					counts={first}
					total={saved?.size ?? null}
					query={query}
					find={find}
					onFind={setFind}
					sort={{
						options: wantSorts(taste),
						value: sortShown(filters.sort, true, taste),
					}}
				/>
				{filters.state.onMyServices && first?.premieres && (
					<div className="mt-3 lg:mt-5">
						<PremiereRow cards={first.premieres} />
					</div>
				)}
				<div className="mt-3 lg:mt-5" aria-busy={isFetching && !browse.isFetchingNextPage}>
					{browse.isError && !first ? (
						<p className="py-16 text-center text-gray-400">
							Your list couldn't load.{" "}
							<button type="button" className={TEXT_BUTTON} onClick={() => browse.refetch()}>
								Try again
							</button>
						</p>
					) : !first ? (
						<div className="flex justify-center py-16">
							<Spinner size="large" />
						</div>
					) : nothing ? (
						<div className="py-16 text-center">
							<p className="text-lg font-bold text-white">
								{narrowed ? "Nothing on your list matches" : "Your Want to See list is empty"}
							</p>
							<p className="mt-2">
								{narrowed ? (
									<Link to={pathname} replace preventScrollReset className={TEXT_BUTTON}>
										Show the whole list
									</Link>
								) : (
									<Link to="/discover" className={TEXT_BUTTON}>
										Find something in Discover
									</Link>
								)}
							</p>
						</div>
					) : (
						<DiscoverGrid cards={cards} marks={null} />
					)}
					<output
						ref={moreRef}
						className="flex min-h-24 items-center justify-center gap-3 text-sm text-gray-400"
					>
						{browse.isFetchingNextPage ? (
							<>
								<Spinner size="large" />
								<span className="sr-only">Loading more titles.</span>
							</>
						) : isFetchNextPageError ? (
							<>
								<span>Couldn't load more titles.</span>
								<button type="button" className={TEXT_BUTTON} onClick={() => fetchNextPage()}>
									Retry
								</button>
							</>
						) : null}
					</output>
					<NextPageLink url={nextPageUrl} />
				</div>
			</div>
		</MotionConfig>
	)
}
