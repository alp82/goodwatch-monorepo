// The people you follow who scored this title, beside the GoodWatch score (community page spec, "Beside the score on
// title pages"): up to three faces and "@ana 8 and 2 more" over "People you follow"; pressing it opens their scores
// and review previews. Members only, fetched after paint. It renders no HTML on the server and takes no room in the
// layout: it sits after the score ring, absolutely placed, so neither the title page's HTML nor the hero moves.
import { ChatBubbleLeftRightIcon, EyeSlashIcon } from "@heroicons/react/24/outline"
import { useQuery } from "@tanstack/react-query"
import { Link, useNavigate } from "@remix-run/react"
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import type { TitleFollows } from "~/domain/title-follows"
import type { TitlePerson } from "~/server/community/title-follows.server"
import type { Score } from "~/server/scores.server"
import { useBelowFold } from "~/ui/details/below-fold"
import { smooth, useJump } from "~/ui/details/reading"
import { Face, ScoreChip } from "~/ui/talk/TalkCard"
import { useUser } from "~/utils/auth"
import { selectedScoreStyle } from "~/utils/ratings"
import { titlePage, toReview } from "./talk-jump"

type Answer = TitleFollows<TitlePerson>

/** Space between the score ring's caption and the faces. */
const GAP = 28
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

async function fetchFollows(key: string): Promise<Answer> {
	const response = await fetch(`/api/community/title?key=${encodeURIComponent(key)}`, {
		credentials: "same-origin",
	})
	if (!response.ok) return { people: [], more: 0 }
	return response.json()
}

function ScoreBox({ score }: { score: number }) {
	return (
		<span
			className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md px-1 text-[11px] font-extrabold tabular-nums"
			style={selectedScoreStyle(score as Score)}
		>
			{score}
		</span>
	)
}

/** Where the piece goes: after the ring's own width, as tall as the ring, as wide as the row allows. */
function usePlacement(on: boolean) {
	const ref = useRef<HTMLDivElement>(null)
	const [box, setBox] = useState<{ left: number; height: number; width: number } | null>(null)
	useIsoLayoutEffect(() => {
		const el = ref.current
		const ring = el?.previousElementSibling as HTMLElement | null
		const row = el?.parentElement
		if (!on || !el || !ring || !row) return
		const measure = () => {
			const left = ring.offsetWidth + GAP
			// Hidden copies (the phone row on desktop and the other way round) measure 0 and stay hidden.
			setBox(
				ring.offsetWidth
					? { left, height: ring.offsetHeight, width: row.clientWidth - left }
					: null,
			)
		}
		measure()
		const observer = new ResizeObserver(measure)
		observer.observe(row)
		observer.observe(ring)
		return () => observer.disconnect()
	}, [on])
	return { ref, box }
}

export function FollowsBesideScore({
	media,
}: {
	media: { mediaType: "movie" | "show"; details: { tmdb_id: number; title: string } }
}) {
	const { mediaType } = media
	const tmdbId = media.details.tmdb_id
	const titleName = media.details.title
	const { user } = useUser()
	// The server and the first client render are the same: nothing.
	const [mounted, setMounted] = useState(false)
	useEffect(() => setMounted(true), [])
	const key = `${mediaType}:${tmdbId}`
	const { data } = useQuery({
		queryKey: ["community-title", key, user?.id ?? null],
		queryFn: () => fetchFollows(key),
		enabled: mounted && Boolean(user?.id),
		staleTime: 60_000,
	})
	const people = user?.id ? (data?.people ?? []) : []
	const { ref, box } = usePlacement(mounted && people.length > 0)
	const [open, setOpen] = useState(false)
	const trigger = useRef<HTMLButtonElement>(null)
	const panel = useRef<HTMLElement>(null)
	const panelId = useId()
	const navigate = useNavigate()
	const { layOutAll } = useBelowFold()
	const jumpTo = useJump()
	// A review link keeps following its card while Talk loads; a new jump or leaving the page ends that.
	const following = useRef(() => {})
	useEffect(() => () => following.current(), [])

	useEffect(() => {
		if (!open) return
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return
			setOpen(false)
			trigger.current?.focus()
		}
		const onDown = (e: PointerEvent) => {
			const target = e.target as Node
			if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false)
		}
		document.addEventListener("keydown", onKey)
		document.addEventListener("pointerdown", onDown)
		return () => {
			document.removeEventListener("keydown", onKey)
			document.removeEventListener("pointerdown", onDown)
		}
	}, [open])

	if (!mounted || !people.length) return null

	const total = people.length + (data?.more ?? 0)
	const first = people[0]
	// Narrow rows (phones) keep the words and leave the faces to the panel.
	const compact = (box?.width ?? 0) < 250
	const faces = compact ? [] : people.slice(0, 3)

	// Talk, the way On this page goes there: every section laid out, below the sticky bars, #talk in the address.
	const openTalk = () => {
		setOpen(false)
		following.current()
		jumpTo("talk")
	}
	// A review's card may not be in Talk yet: land on Talk, follow the card in, and light it up (its hash) once there.
	const toCard = (anchor: string) => {
		setOpen(false)
		following.current()
		following.current = toReview(titlePage(layOutAll, smooth), anchor, (a) =>
			navigate(
				{ search: window.location.search, hash: `#${a}` },
				{ replace: true, preventScrollReset: true },
			),
		)
	}

	return (
		<div
			ref={ref}
			data-follows-beside-score
			className="absolute z-20 flex items-center transition-opacity duration-200 ease-out motion-reduce:transition-none"
			style={{
				marginLeft: box?.left ?? 0,
				height: box?.height ?? 0,
				maxWidth: box ? Math.max(0, box.width) : 0,
				opacity: box ? 1 : 0,
				visibility: box ? undefined : "hidden",
			}}
		>
			<button
				ref={trigger}
				type="button"
				aria-expanded={open}
				aria-controls={panelId}
				onClick={() => setOpen((v) => !v)}
				className="group flex min-w-0 cursor-pointer items-center gap-2.5 rounded-xl py-1 pr-2 pl-1 text-left transition-colors hover:bg-white/[0.04]"
			>
				{faces.length > 0 && (
					<span className="flex shrink-0 items-center">
						{faces.map((p, i) => (
							<span
								key={p.handle}
								className={`rounded-full ring-2 ring-gray-950 ${i ? "-ml-2.5" : ""}`}
							>
								<Face handle={p.handle} avatar={p.avatar} size={30} />
							</span>
						))}
					</span>
				)}
				<span className="flex min-w-0 flex-col leading-tight">
					<span className="flex min-w-0 items-center gap-1.5 text-base font-semibold text-white">
						<span className="truncate">@{first.handle}</span>
						<ScoreBox score={first.score} />
						{total > 1 && (
							<span className="shrink-0 whitespace-nowrap">
								{compact ? `+${total - 1}` : `and ${total - 1} more`}
							</span>
						)}
					</span>
					<span className="truncate text-xs text-gray-300 group-hover:text-white">
						People you follow
					</span>
				</span>
			</button>
			<section
				ref={panel}
				id={panelId}
				aria-label={`People you follow on ${titleName}`}
				hidden={!open}
				className="absolute top-full mt-2 max-h-[min(28rem,70vh)] overflow-y-auto rounded-2xl bg-gray-900/95 p-2 shadow-2xl ring-1 ring-white/10 backdrop-blur"
				style={{
					left: -(box?.left ?? 0),
					width: `min(26rem, ${(box?.left ?? 0) + (box?.width ?? 0)}px)`,
				}}
			>
				<ul className="divide-y divide-white/[0.06]">
					{people.map((p) => (
						<li key={p.handle} className="flex gap-3 px-2 py-3">
							<Link to={`/u/${p.handle}`} className="shrink-0 rounded-full" tabIndex={-1}>
								<Face handle={p.handle} avatar={p.avatar} size={30} />
							</Link>
							<div className="min-w-0 flex-1">
								<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
									<Link
										to={`/u/${p.handle}`}
										className="truncate text-sm font-semibold text-white decoration-white/30 underline-offset-2 hover:underline"
									>
										@{p.handle}
									</Link>
									<ScoreChip score={p.score} small />
								</div>
								{p.review && (
									<a
										href={`#${p.review.anchor}`}
										onClick={(e) => {
											e.preventDefault()
											toCard(p.review!.anchor)
										}}
										className="mt-1.5 block rounded-lg text-sm text-gray-300 hover:text-white"
									>
										{p.review.text ? (
											<span className="line-clamp-3">{p.review.text}</span>
										) : (
											<span className="flex items-center gap-1.5 text-gray-400">
												<EyeSlashIcon className="h-4 w-4 shrink-0" />
												Covered until you've seen {titleName}
											</span>
										)}
										<span className="mt-1 block text-xs font-semibold text-amber-300">
											Read in Talk
										</span>
									</a>
								)}
							</div>
						</li>
					))}
				</ul>
				<div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-2 pt-2">
					<a
						href="#talk"
						onClick={(e) => {
							e.preventDefault()
							openTalk()
						}}
						className="inline-flex items-center gap-1.5 rounded-lg py-1.5 text-sm font-semibold text-amber-300 hover:text-amber-200"
					>
						<ChatBubbleLeftRightIcon className="h-4 w-4 shrink-0" />
						Open Talk
					</a>
					{(data?.more ?? 0) > 0 && <p className="text-xs text-gray-400">And {data!.more} more</p>}
				</div>
			</section>
		</div>
	)
}
