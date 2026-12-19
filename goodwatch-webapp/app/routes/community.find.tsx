import { MagnifyingGlassIcon } from "@heroicons/react/24/outline"
import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node"
import { Link, useLoaderData } from "@remix-run/react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { COMMUNITY_PATHS, tastePath, tasteHome } from "~/domain/member-paths"
import {
	memberLists,
	type MemberLists,
	type MemberResult,
} from "~/server/community/member-search.server"
import type { SimilarTasteData } from "~/server/community/similar-taste.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { CommunitySignIn } from "~/ui/community/CommunitySignIn"
import { FollowButton } from "~/ui/community/FollowButton"
import { useCommunityOpened } from "~/ui/community/useCommunityOpened"
import { SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { MatchBasis } from "~/ui/profile/MatchBasis"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { TierWord } from "~/ui/profile/TierWord"
import { ShareListTile } from "~/ui/share-lists/ShareListTile"
import { similarTasteCards } from "~/ui/taste/portrait/similar-taste-cards"
import { SimilarTasteCard } from "~/ui/taste/portrait/SimilarTaste"
import { useUser, getUserIdFromRequest } from "~/utils/auth"
import { HANDLE_MAX, normalizeHandle } from "~/utils/handles"
import { buildMeta } from "~/utils/meta"
export { pageHeaders as headers } from "~/utils/headers"

export const meta: MetaFunction = () =>
	buildMeta({
		pageMeta: {
			title: "Find members · GoodWatch",
			description: "Find GoodWatch members who rate movies and shows like you.",
			url: `https://goodwatch.app${COMMUNITY_PATHS.find}`,
			image: "",
			alt: "Find people who rate like you on GoodWatch",
		},
		robots: "noindex, follow",
	}) as ReturnType<MetaFunction>

export async function loader({ request }: LoaderFunctionArgs) {
	if (await getUserIdFromRequest({ request }))
		return json(null, { headers: { "Cache-Control": "private, no-store" } })
	return json(
		{ lists: await memberLists(null) },
		{ headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
	)
}

async function get<T>(url: string, signal: AbortSignal): Promise<T> {
	const res = await fetch(url, { signal, cache: "no-store" })
	if (!res.ok) throw Error("Unable to load members")
	return res.json()
}

function MemberRow({
	member: m,
	guest,
	onFollow,
}: {
	member: MemberResult
	guest: boolean
	onFollow: () => void
}) {
	return (
		<li className="flex items-center gap-3 py-2">
			<Link
				to={tastePath(m.handle)}
				className="flex min-w-0 flex-1 items-center gap-3 hover:underline"
			>
				<ProfileAvatar
					handle={m.handle}
					avatar={m.avatar ?? { url: null, color: "amber" }}
					size="sm"
				/>
				<span className="min-w-0">
					<span className="block truncate font-bold text-white">@{m.handle}</span>
					{m.match && (
						<span className="flex flex-col items-start text-xs">
							<TierWord percent={m.match.percent} className="font-bold" />
							<MatchBasis {...m.match} compact />
						</span>
					)}
				</span>
			</Link>
			{!m.self && (
				<FollowButton
					key={m.state}
					guest={guest}
					handle={m.handle}
					state={m.state ?? "none"}
					size="sm"
					onChange={(_, count) => {
						if (count !== undefined) onFollow()
					}}
				/>
			)}
		</li>
	)
}

function HandleSearch({
	viewer,
	guest,
	onFollow,
}: {
	viewer: string | undefined
	guest: boolean
	onFollow: () => void
}) {
	const [input, setInput] = useState("")
	const q = normalizeHandle(input)
	const [term, setTerm] = useState("")
	useEffect(() => {
		const timer = setTimeout(() => setTerm(q), 250)
		return () => clearTimeout(timer)
	}, [q])
	const search = useQuery({
		queryKey: ["community", "members", viewer, term],
		enabled: !!viewer && !!term && term === q,
		gcTime: 0,
		queryFn: async ({ signal }) => {
			const { members } = await get<{ members: MemberResult[] }>(
				"/api/community/members?q=" + encodeURIComponent(term),
				signal,
			)
			return members
		},
	})
	// A Follow refreshes these same results without starting another search.
	const reported = useRef("")
	useEffect(() => {
		if (!q) reported.current = ""
		if (!search.data || term !== q || reported.current === term) return
		reported.current = term
		captureProductEvent(
			"member search used",
			{ results: search.data.length },
			guest ? null : viewer,
		)
	}, [q, term, search.data, guest, viewer])
	return (
		<section className="search-private ph-no-capture sentry-mask min-w-0">
			<SectionHeading size="group">Search by handle</SectionHeading>
			<label className="mt-3 flex h-12 items-center gap-3 rounded-2xl bg-white/[0.06] px-4 ring-1 ring-white/10 focus-within:ring-amber-400/60">
				<MagnifyingGlassIcon className="size-5 text-amber-300" aria-hidden />
				<span className="sr-only">Search by handle</span>
				<input
					type="search"
					autoCapitalize="none"
					autoComplete="off"
					spellCheck={false}
					maxLength={HANDLE_MAX + 1}
					value={input}
					onChange={(e) => setInput(e.target.value)}
					placeholder="@handle"
					className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-gray-500"
				/>
			</label>
			<div aria-live="polite" className="text-sm text-gray-400">
				{q &&
					term === q &&
					(search.isError ? (
						<button type="button" className="mt-3 underline" onClick={() => void search.refetch()}>
							Retry search
						</button>
					) : !search.data ? (
						<p className="mt-3">Searching…</p>
					) : search.data.length ? (
						<ul className="mt-2 grid gap-x-6 md:grid-cols-2 xl:grid-cols-3">
							{search.data.map((m) => (
								<MemberRow key={m.handle} member={m} guest={guest} onFollow={onFollow} />
							))}
						</ul>
					) : (
						<p className="mt-3 break-words">Nobody goes by @{q}.</p>
					))}
			</div>
		</section>
	)
}

export default function Page() {
	useCommunityOpened("find", "everyone")
	const initial = useLoaderData<typeof loader>()
	const { user } = useUser()
	const guest = !!initial && !user
	const viewer = guest ? "guest" : user?.id
	const pathViewer = usePathViewer()
	const client = useQueryClient()
	const lists = useQuery({
		queryKey: ["community", "lists", viewer],
		enabled: !!viewer,
		initialData: guest ? initial : undefined,
		gcTime: 0,
		refetchOnMount: !guest,
		queryFn: ({ signal }) =>
			get<{ lists: MemberLists }>("/api/community/members?part=lists", signal),
	})
	const similar = useQuery({
		queryKey: ["community", "suggestions", viewer, "find"],
		enabled: !!user,
		gcTime: 0,
		queryFn: ({ signal }) => get<SimilarTasteData>("/api/taste/similar?view=find", signal),
	})
	const cards = similar.data ? similarTasteCards(similar.data.matches) : []
	function refreshFollows() {
		void client.invalidateQueries({ queryKey: ["community", "members", viewer] })
		void similar.refetch()
	}
	return (
		<div className={`${WRAP} flex flex-col gap-10 pt-5 pb-16 lg:pt-8`}>
			<h1 className="sr-only">Find members</h1>
			<HandleSearch viewer={viewer} guest={guest} onFollow={refreshFollows} />
			<section>
				<div className="mb-3 flex items-center justify-between">
					<SectionHeading size="group">Similar taste</SectionHeading>
					{user && (
						<Link
							className="text-sm font-bold text-amber-300 hover:underline"
							to={tasteHome(pathViewer) + "#similar-taste"}
						>
							See all
						</Link>
					)}
				</div>
				{guest ? (
					<CommunitySignIn label="Members who score like you." panel />
				) : similar.isError ? (
					<button
						type="button"
						className="text-sm text-gray-300 underline"
						onClick={() => void similar.refetch()}
					>
						Retry Similar taste
					</button>
				) : cards.length ? (
					<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
						{cards.map((m) => (
							<SimilarTasteCard key={m.handle} match={m} onFollow={refreshFollows} />
						))}
					</div>
				) : (
					<p className="text-sm text-gray-400">
						{similar.data ? "No matches yet." : "Finding matches…"}
					</p>
				)}
			</section>
			<section>
				<SectionHeading size="group">Share lists by members</SectionHeading>
				{lists.isError ? (
					<button
						type="button"
						className="mt-4 text-sm text-gray-300 underline"
						onClick={() => void lists.refetch()}
					>
						Retry share lists
					</button>
				) : lists.data?.lists.length ? (
					<ul className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
						{lists.data.lists.map(({ handle, avatar, list }) => (
							<ShareListTile key={list.id} list={list} handle={handle} imagePriority="lazy">
								<Link
									to={tastePath(handle)}
									className="mt-1 flex items-center gap-2 text-sm text-gray-300 hover:underline"
								>
									<ProfileAvatar
										size="xs"
										handle={handle}
										avatar={avatar ?? { url: null, color: "amber" }}
									/>
									<span className="truncate">@{handle}</span>
								</Link>
							</ShareListTile>
						))}
					</ul>
				) : (
					<p className="mt-4 text-sm text-gray-400">
						{lists.data ? "No share lists yet." : "Loading share lists…"}
					</p>
				)}
			</section>
		</div>
	)
}
