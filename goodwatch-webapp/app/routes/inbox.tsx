// The Inbox page (/inbox, Q92): every kept line, 30 at a time with Show older back to a year, the same lines and day
// groups as the bell, with a kind filter whose options carry their own new counts. Lines are viewed here the same way
// as in the bell and lower its number. Members only, never cached.
import { type LoaderFunctionArgs, type MetaFunction, json, redirect } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { useState } from "react"
import { INBOX_PAGE_LINES, type InboxPage, KIND_FILTERS, type KindGroup } from "~/domain/inbox"
import { INBOX_PATH } from "~/domain/member-paths"
import { readInbox } from "~/server/inbox/read.server"
import { PageTitle } from "~/ui/heading"
import { DayGroups, GearLink, InboxEmpty, MarkAllRead } from "~/ui/inbox/InboxList"
import {
	ViewingProvider,
	fetchInboxPage,
	linesKey,
	useInboxCount,
	useViewingState,
} from "~/ui/inbox/useInbox"
import { WRAP } from "~/ui/my-pages/style"
import { Segmented } from "~/ui/selection/Segmented"
import { getUserIdFromRequest, useUser } from "~/utils/auth"

export { pageHeaders as headers } from "~/utils/headers"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const userId = await getUserIdFromRequest({ request })
	if (!userId) throw redirect(`/sign-in?redirectTo=${encodeURIComponent(INBOX_PATH)}`, { headers })
	return json(await readInbox(request, userId, { limit: INBOX_PAGE_LINES }), { headers })
}

export const meta: MetaFunction = () => [
	{ title: "Inbox | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

type Show = "all" | KindGroup

function useLines(first: InboxPage, show: Show) {
	const { user } = useUser()
	const group = show === "all" ? null : show
	return useInfiniteQuery({
		queryKey: [...linesKey(user?.id ?? "", "page"), group],
		queryFn: ({ pageParam }) => fetchInboxPage(group, pageParam),
		initialPageParam: undefined as number | undefined,
		getNextPageParam: (last: InboxPage) =>
			last.more && last.lines.length ? last.lines[last.lines.length - 1].at : undefined,
		initialData: show === "all" ? { pages: [first], pageParams: [undefined] } : undefined,
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: 0,
	})
}

export default function Inbox() {
	const first = useLoaderData<typeof loader>() as InboxPage
	const [show, setShow] = useState<Show>("all")
	const live = useInboxCount()
	const count = live?.count ?? first.count
	const fresh = live?.fresh ?? first.fresh
	const query = useLines(first, show)
	const lines = query.data?.pages.flatMap((p) => p.lines) ?? []
	const viewing = useViewingState(lines, "page")
	const [now] = useState(() => Date.now())
	const filters = KIND_FILTERS.filter((f) => first.groups.includes(f.key))
	return (
		<ViewingProvider value={viewing}>
			<div className={`${WRAP} pt-5 pb-24 lg:pt-8`}>
				<div className="mx-auto max-w-3xl">
					<div className="flex min-h-10 items-center gap-1">
						<PageTitle className="flex-1 text-3xl text-white max-lg:sr-only sm:text-4xl">
							Inbox
						</PageTitle>
						<span className="flex-1 lg:hidden" />
						<MarkAllRead count={count} />
						<GearLink />
					</div>
					{filters.length > 1 && (
						<Segmented
							label="Show"
							size="sm"
							className="mt-4 w-fit"
							value={show}
							onChange={setShow}
							options={[
								{ key: "all", label: "All", count: count || undefined },
								...filters.map((f) => ({
									key: f.key,
									label: f.label,
									count: fresh[f.key] || undefined,
								})),
							]}
						/>
					)}
					{query.isError ? (
						<p className="mt-8 px-3 text-gray-300">
							Couldn't load your Inbox.{" "}
							<button
								type="button"
								onClick={() => void query.refetch()}
								className="cursor-pointer font-semibold text-white underline underline-offset-2"
							>
								Try again
							</button>
						</p>
					) : query.isPending ? (
						<div aria-busy="true" className="mt-6 space-y-2">
							{[0, 1, 2, 3].map((i) => (
								<div key={i} className="h-16 rounded-xl bg-white/[0.04]" />
							))}
						</div>
					) : !lines.length ? (
						show === "all" ? (
							<InboxEmpty />
						) : (
							<p className="mt-8 px-3 text-gray-400">Nothing here in the last year.</p>
						)
					) : (
						<>
							<DayGroups lines={lines} now={now} />
							{query.hasNextPage && (
								<div className="mt-6 flex justify-center">
									<button
										type="button"
										disabled={query.isFetchingNextPage}
										onClick={() => void query.fetchNextPage()}
										className="h-10 cursor-pointer rounded-full px-5 text-sm font-bold text-gray-100 ring-1 ring-white/15 ring-inset hover:bg-white/[0.07] disabled:cursor-wait disabled:opacity-60"
									>
										{query.isFetchingNextPage ? "Loading…" : "Show older"}
									</button>
								</div>
							)}
						</>
					)}
				</div>
			</div>
		</ViewingProvider>
	)
}
