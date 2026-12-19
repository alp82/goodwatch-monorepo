// Talk on a title page (spec, section 7): the stream of reviews and comments with Best, Newest and Following, five
// posts and "Show N more", replies under their post, and on shows a scope row (The show, then a season's episodes as
// chips with a dot where there's talk) whose episode discussions wait behind a gate until watched. Guests and the
// first paint read the cached preview from the loader; members get their own stream from /api/talk after paint.
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useLocation } from "@remix-run/react"
import { type ReactNode, Suspense, lazy, useEffect, useRef, useState } from "react"
import { SHOW_TALK_EPISODE_PICKER, type Sort } from "~/domain/talk"
import { useUrlSort } from "~/hooks/useUrlSort"
import type { TalkPreview } from "~/server/talk/stream.server"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { useUser } from "~/utils/auth"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import { HiddenLine, type HiddenHow } from "./Report"
import { StaticPills, TalkCard } from "./TalkCard"
import { firstView, readsStream } from "./stream-view"
import { GuestInvite } from "./WriteReview"
import {
	type Card,
	type MemberStream,
	type TalkPlaceRef,
	fetchStream,
	streamUrl,
	talkAnchor,
	talkKey,
} from "./talk-api"

const SORTS: readonly Sort[] = ["best", "newest", "following"]

export interface TalkExtras {
	/** The composer and the import prompt above the stream (members). */
	top?: (ctx: TalkContext) => ReactNode
	/** A card's footer: reactions and Reply. */
	footer?: (card: Card, ctx: TalkContext) => ReactNode
	/** Under a card, after its replies: the reply box. */
	under?: (card: Card, ctx: TalkContext) => ReactNode
}

export interface TalkContext {
	place: TalkPlaceRef
	scope: "title" | "episode" | "list"
	stream: MemberStream | null
	signedIn: boolean
	/** Fetch the member stream again (after a write). */
	refresh: () => Promise<void>
	setSort: (sort: Sort) => void
	titleName: string
	/** Posts hidden or reported in this visit: each leaves a slim line with Undo where it was. */
	hiddenNow: Record<string, HiddenHow>
	hideHere: (target: string, how: HiddenHow) => void
	unhideHere: (target: string) => void
}

/** A stream URL without the visit's hidden posts: what decides whether the loaded pages still apply. */
function withoutKeep(url: string) {
	const [path, query = ""] = url.split("?")
	const params = new URLSearchParams(query)
	params.delete("keep")
	return `${path}?${params}`
}
const isShowPlace = (place: TalkPlaceRef) => !("listId" in place) && place.mediaType === "show"

export function TalkStream({
	place,
	titleName,
	preview,
	coverReason,
	extras = {},
	scope: baseScope = "title",
	empty,
}: {
	place: TalkPlaceRef
	titleName: string
	preview: TalkPreview | null
	coverReason: string
	extras?: TalkExtras
	scope?: "title" | "list"
	/** Words when nothing is there yet. */
	empty?: { title: string; body?: ReactNode } | null
}) {
	const { user } = useUser()
	const signedIn = Boolean(user?.id)
	const queryClient = useQueryClient()
	const [picked, setSort] = useUrlSort(SORTS, "best", baseScope === "list" ? "sort" : "talk-sort")
	// A guest follows nobody.
	const sort = picked === "following" && !signedIn ? "best" : picked
	const [episode, setEpisode] = useState<{
		tmdbId: number
		season: number
		number: number
		name: string | null
	} | null>(null)
	const [season, setSeason] = useState<number | null>(null)
	const [anyway, setAnyway] = useState(false)
	const [more, setMore] = useState<Card[]>([])
	const [nextOffset, setNextOffset] = useState<number | null>(null)
	const [threads, setThreads] = useState<Record<string, Card[]>>({})
	const [near, setNear] = useState(false)
	const [hiddenNow, setHiddenNow] = useState<Record<string, HiddenHow>>({})
	const slot = useRef<HTMLDivElement>(null)
	const location = useLocation()

	const here: TalkPlaceRef =
		"listId" in place
			? place
			: {
					...place,
					episode: episode
						? { tmdbId: episode.tmdbId, season: episode.season, number: episode.number }
						: null,
				}
	const scope = episode ? "episode" : baseScope
	const cover = episode ? "Covered until you've watched the episode" : coverReason
	// The server drops posts you've hidden; the ones hidden in this visit stay listed so their Undo line keeps its place.
	const keep = Object.keys(hiddenNow)
	const base = streamUrl(here, { sort, anyway, cover, season })
	const url = streamUrl(here, { sort, anyway, cover, season, keep })
	const key = [...talkKey(place), user?.id ?? null, url] as const

	useEffect(() => {
		if (!slot.current) return
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					setNear(true)
					observer.disconnect()
				}
			},
			{ rootMargin: "800px 0px" },
		)
		observer.observe(slot.current)
		return () => observer.disconnect()
	}, [])

	// Members always read their own stream: blocks, covers, the Following sort, held posts and their own reactions.
	const member = useQuery({
		queryKey: key,
		queryFn: () => fetchStream(url),
		// Guests on shows still need the full stream for spoiler covers omitted from the preview.
		enabled:
			near &&
			readsStream({
				signedIn,
				episode: Boolean(episode),
				sort,
				list: "listId" in place,
				show: isShowPlace(place),
				preview,
			}),
		staleTime: 15_000,
		// Hiding a post changes only `keep` in the URL: the stream stays on screen while that one loads.
		placeholderData: (previous, query) =>
			query &&
			query.queryKey.at(-2) === (user?.id ?? null) &&
			withoutKeep(String(query.queryKey[query.queryKey.length - 1])) === base
				? previous
				: undefined,
	})
	const stream = member.data ?? null
	// The scope row stays put while another episode's discussion loads.
	const [chips, setChips] = useState<MemberStream | null>(null)
	useEffect(() => {
		if (stream?.seasons.length) setChips(stream)
	}, [stream])

	useEffect(() => {
		setMore([])
		setNextOffset(null)
		setThreads({})
	}, [base])
	useEffect(() => {
		if (stream) setNextOffset(stream.nextOffset)
	}, [stream])

	const refresh = async () => {
		await queryClient.invalidateQueries({ queryKey: talkKey(place) })
	}
	const ctx: TalkContext = {
		place: here,
		scope,
		stream,
		signedIn,
		refresh,
		setSort,
		titleName,
		hiddenNow,
		hideHere: (target, how) => setHiddenNow((h) => ({ ...h, [target]: how })),
		unhideHere: (target) => setHiddenNow(({ [target]: _gone, ...rest }) => rest),
	}

	const shown = stream ?? firstView(preview, { episode: Boolean(episode), sort })
	const cards = [...(shown?.cards ?? []), ...more]
	const total = shown?.total ?? 0
	const loading = !shown

	const showMore = async () => {
		if (nextOffset === null) return
		const page = await fetchStream(
			streamUrl(here, { sort, anyway, cover, season, keep, offset: nextOffset }),
		)
		setMore((m) => [...m, ...page.cards])
		setNextOffset(page.nextOffset)
	}
	const openThread = async (target: string) => {
		const page = await fetchStream(
			streamUrl(here, { sort, anyway, cover, season, keep, thread: target }),
		)
		const card = page.cards.find((c) => c.target === target)
		if (card) setThreads((t) => ({ ...t, [target]: card.replies }))
	}

	const showPicker = SHOW_TALK_EPISODE_PICKER && isShowPlace(place)
	const remaining = nextOffset !== null ? total - cards.length : 0

	return (
		<div ref={slot} className="flex flex-col gap-5">
			{showPicker && chips && (
				<ScopeRow
					stream={chips}
					episode={episode}
					onShow={() => {
						setEpisode(null)
						setAnyway(false)
					}}
					onSeason={(s) => setSeason(s)}
					onEpisode={(e) => {
						setEpisode(e)
						setAnyway(false)
					}}
				/>
			)}
			{episode && (
				<p className="text-sm font-semibold text-white">
					S{episode.season} E{episode.number}
					{episode.name ? `: ${episode.name}` : ""}
				</p>
			)}
			{signedIn ? (
				<div key={user?.id} className="contents">
					{extras.top?.(ctx)}
				</div>
			) : (
				baseScope === "title" && <GuestInvite titleName={titleName} posts={total} />
			)}
			{stream?.gate ? (
				<EpisodeGate
					placeholders={stream.gate.placeholders}
					episode={episode}
					showId={"listId" in place ? 0 : place.tmdbId}
					onWatched={async () => {
						captureProductEvent("talk uncovered", { scope: "episode", how: "watched" })
						await refresh()
					}}
					onAnyway={() => {
						captureProductEvent("talk uncovered", { scope: "episode", how: "show anyway" })
						setAnyway(true)
					}}
				/>
			) : (
				<>
					{(total > 0 || sort !== "best") && (
						<div className="flex flex-wrap items-center justify-between gap-3">
							<span className="text-[11px] font-semibold tracking-[0.14em] text-gray-500 uppercase">
								Sorted by
							</span>
							<SegmentedTabs
								label="Sort"
								value={sort}
								onChange={(k) => {
									setSort(k as Sort)
									captureProductEvent("talk sort changed", { sort: k })
								}}
								tabs={[
									{ key: "best", label: "Best" },
									{ key: "newest", label: "Newest" },
									...(signedIn
										? [
												{
													key: "following",
													label: "Following",
													count: stream ? stream.followingCount : undefined,
												},
											]
										: []),
								]}
							/>
						</div>
					)}
					{loading ? (
						<div aria-busy className="h-24 animate-pulse rounded-2xl bg-white/[0.03]" />
					) : cards.length ? (
						<div className="flex flex-col gap-7">
							{cards.map((card) => {
								const replies = threads[card.target] ?? card.replies
								const hiddenHow = hiddenNow[card.target]
								if (hiddenHow)
									return (
										<HiddenLine key={card.target} target={card.target} how={hiddenHow} ctx={ctx} />
									)
								return (
									<TalkCard
										key={card.target}
										card={card}
										scope={scope}
										highlight={location.hash === `#${talkAnchor(card.target)}`}
										ctx={stream ? ctx : undefined}
										footer={
											stream && extras.footer ? (
												extras.footer(card, ctx)
											) : (
												<StaticPills card={card} />
											)
										}
									>
										{replies.length > 0 && (
											<div className="mt-4 flex flex-col gap-4 border-l border-white/10 pl-4">
												{replies.map((reply) =>
													hiddenNow[reply.target] ? (
														<HiddenLine
															key={reply.target}
															target={reply.target}
															how={hiddenNow[reply.target]}
															ctx={ctx}
														/>
													) : (
														<TalkCard
															key={reply.target}
															card={reply}
															scope={scope}
															compact
															highlight={location.hash === `#${talkAnchor(reply.target)}`}
															ctx={stream ? ctx : undefined}
															footer={
																stream && extras.footer ? (
																	extras.footer(reply, ctx)
																) : (
																	<StaticPills card={reply} />
																)
															}
														/>
													),
												)}
												{card.replyCount > replies.length && (
													<button
														type="button"
														onClick={() => void openThread(card.target)}
														className="w-fit cursor-pointer text-sm font-semibold text-gray-400 hover:text-white"
													>
														{card.replyCount - replies.length} more{" "}
														{card.replyCount - replies.length === 1 ? "reply" : "replies"}
													</button>
												)}
											</div>
										)}
										{stream && extras.under?.(card, ctx)}
									</TalkCard>
								)
							})}
							{remaining > 0 && (
								<button
									type="button"
									onClick={() => void showMore()}
									className="h-10 w-fit cursor-pointer rounded-full bg-white/[0.06] px-4 text-sm font-bold text-gray-200 ring-1 ring-white/10 hover:bg-white/10"
								>
									Show {remaining} more
								</button>
							)}
						</div>
					) : sort === "following" ? (
						<Empty title="Nobody you follow has talked about it yet." />
					) : empty === null || (!signedIn && scope === "title") ? null : (
						// A guest's invitation above already says nobody has reviewed it yet.
						<Empty
							title={
								empty?.title ??
								(scope === "title"
									? "No reviews yet. Yours would be the first."
									: `Nobody has talked about ${titleName} yet.`)
							}
						>
							{empty?.body}
						</Empty>
					)}
				</>
			)}
		</div>
	)
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
	return (
		<div className="rounded-2xl border border-dashed border-white/15 px-4 py-6 text-center">
			<p className="font-semibold text-gray-200">{title}</p>
			{children && (
				<div className="mt-3 flex flex-wrap justify-center gap-2 text-sm text-gray-400">
					{children}
				</div>
			)}
		</div>
	)
}

const SeasonPicker = lazy(reloadOnStaleChunk(() => import("./SeasonPicker")))

function ScopeRow({
	stream,
	episode,
	onShow,
	onSeason,
	onEpisode,
}: {
	stream: MemberStream
	episode: { tmdbId: number } | null
	onShow: () => void
	onSeason: (season: number) => void
	onEpisode: (e: { tmdbId: number; season: number; number: number; name: string | null }) => void
}) {
	const chip =
		"relative flex h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg px-2 text-sm font-bold tabular-nums ring-1 transition-colors"
	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center gap-2">
				<button
					type="button"
					onClick={onShow}
					aria-pressed={!episode}
					className={`${chip} px-3 ${!episode ? "bg-white text-gray-950 ring-white" : "bg-white/[0.05] text-gray-300 ring-white/10 hover:bg-white/10"}`}
				>
					The show
				</button>
				{stream.seasons.length > 1 && stream.season !== null && (
					<Suspense
						fallback={<span aria-hidden className="h-10 w-32 rounded-lg bg-white/[0.05]" />}
					>
						<SeasonPicker seasons={stream.seasons} season={stream.season} onSeason={onSeason} />
					</Suspense>
				)}
			</div>
			<fieldset className="-mx-4 min-w-0 overflow-x-auto px-4 [scrollbar-width:none]">
				<legend className="sr-only">Season {stream.season} episodes</legend>
				<div className="flex w-max gap-1.5">
					{stream.episodes.map((e) => {
						const on = episode?.tmdbId === e.tmdbId
						return (
							<button
								key={e.tmdbId}
								type="button"
								aria-pressed={on}
								title={e.name ?? undefined}
								aria-label={`Episode ${e.number}${e.count ? `, ${e.count} ${e.count === 1 ? "post" : "posts"}` : ""}`}
								onClick={() =>
									onEpisode({
										tmdbId: e.tmdbId,
										season: stream.season ?? 1,
										number: e.number,
										name: e.name,
									})
								}
								className={`${chip} ${on ? "bg-white text-gray-950 ring-white" : "bg-white/[0.05] text-gray-300 ring-white/10 hover:bg-white/10"}`}
							>
								{e.number}
								{e.count > 0 && (
									<span
										aria-hidden
										className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-amber-400"
									/>
								)}
							</button>
						)
					})}
				</div>
			</fieldset>
		</div>
	)
}

/** An episode's whole discussion stays covered until the reader has watched it (Picks, spec section 4). */
/** Line widths for the placeholder cards: fixed shapes, so the cover never carries a post's words or length. */
const PLACEHOLDER_LINES = [
	["92%", "78%", "54%"],
	["85%", "62%"],
	["96%", "88%", "71%"],
]

/** A comment's shape under the cover: a face, a name and a few lines, all blurred blocks with no text in them. */
function PlaceholderCard({ lines }: { lines: string[] }) {
	return (
		<div className="flex gap-3 blur-[2px]">
			<div className="size-9 shrink-0 rounded-full bg-white/25" />
			<div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
				<div className="h-3 w-24 rounded-full bg-white/30" />
				{lines.map((width) => (
					<div key={width} className="h-2.5 rounded-full bg-white/[0.18]" style={{ width }} />
				))}
			</div>
		</div>
	)
}

function EpisodeGate({
	placeholders,
	episode,
	showId,
	onWatched,
	onAnyway,
}: {
	/** How many comments wait under the cover, up to three: shown as shapes, never as words. */
	placeholders: number
	episode: { season: number; number: number; name: string | null } | null
	showId: number
	onWatched: () => Promise<void>
	onAnyway: () => void
}) {
	const [busy, setBusy] = useState(false)
	const [failed, setFailed] = useState(false)
	const name = episode?.name ?? (episode ? `S${episode.season} E${episode.number}` : "this episode")
	return (
		<div className="relative isolate overflow-hidden rounded-2xl ring-1 ring-white/10">
			<div aria-hidden className="flex flex-col gap-6 p-5 pb-44 select-none sm:pb-36">
				{PLACEHOLDER_LINES.slice(0, Math.max(1, placeholders)).map((lines) => (
					<PlaceholderCard key={lines.join()} lines={lines} />
				))}
			</div>
			<div className="absolute inset-0 flex flex-col items-center justify-end bg-linear-to-b from-gray-950/0 via-gray-950/50 to-gray-950/90 p-5 text-center">
				<p className="font-display text-lg font-semibold text-white">Seen “{name}”?</p>
				<p className="mx-auto mt-1 max-w-sm text-sm text-gray-400">
					Covered until you mark it watched.
				</p>
				{failed && <p className="mt-2 text-sm text-red-300">That didn't save. Try again.</p>}
				<div className="mt-4 flex flex-wrap justify-center gap-2">
					<button
						type="button"
						disabled={busy || !episode}
						onClick={async () => {
							if (!episode) return
							setBusy(true)
							setFailed(false)
							const response = await fetch("/api/tracking/show", {
								method: "POST",
								credentials: "same-origin",
								body: JSON.stringify({
									id: showId,
									event: {
										type: "watch",
										season: episode.season,
										number: episode.number,
										when: { precision: "moment" },
									},
									actionId: crypto.randomUUID?.() ?? String(Date.now()),
								}),
							}).catch(() => null)
							setBusy(false)
							if (!response?.ok) return setFailed(true)
							await onWatched()
						}}
						className="h-10 cursor-pointer rounded-full bg-amber-400 px-5 text-sm font-bold text-gray-950 hover:bg-amber-300 disabled:cursor-wait disabled:opacity-60"
					>
						I've watched it
					</button>
					<button
						type="button"
						onClick={onAnyway}
						className="h-10 cursor-pointer rounded-full bg-white/10 px-4 text-sm font-bold text-gray-100 hover:bg-white/20"
					>
						Show anyway
					</button>
				</div>
			</div>
		</div>
	)
}
