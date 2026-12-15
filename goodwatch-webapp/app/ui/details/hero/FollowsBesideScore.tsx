// Shared by the phone and desktop hero rows. Neither server rendering nor
// score-ring placement depends on the viewer or the community request.
import { useQuery } from "@tanstack/react-query"
import { useNavigate } from "@remix-run/react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import type { TitleFollows } from "~/domain/title-follows"
import type { TitlePerson } from "~/server/community/title-follows.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { useBelowFold } from "~/ui/details/below-fold"
import { smooth, useJump } from "~/ui/details/reading"
import { Face } from "~/ui/talk/TalkCard"
import { useUser } from "~/utils/auth"
import { MemberScoreLabel } from "./MemberScoreChart"
import { MemberScoreDialog } from "./MemberScoreDialog"
import { titlePage, toReview } from "./talk-jump"

type Answer = TitleFollows<TitlePerson>

/** Space between the score ring's caption and the faces. */
const GAP = 20
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

async function fetchScores(key: string, signal: AbortSignal): Promise<Answer | null> {
	const response = await fetch(`/api/community/title?key=${encodeURIComponent(key)}`, {
		credentials: "same-origin",
		signal,
	})
	if (!response.ok) return null
	return response.json()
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
			const left = ring.offsetWidth + (row.clientWidth < 410 ? 12 : GAP)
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
	const { user, loading } = useUser()
	const [mounted, setMounted] = useState(false)
	useEffect(() => setMounted(true), [])
	const key = mediaType + ":" + tmdbId
	const { data, refetch } = useQuery({
		queryKey: ["community-title", key, user?.id ?? null],
		queryFn: ({ signal }) => fetchScores(key, signal),
		enabled: mounted && !loading,
		gcTime: 0,
		staleTime: 0,
		retry: false,
	})
	const { ref, box } = usePlacement(mounted && !loading && !!data?.line)
	const [panel, setPanel] = useState<{ left: number; top: number; key: string } | null>(null)
	const panelKey = key + ":" + user?.id
	const navigate = useNavigate()
	const { layOutAll } = useBelowFold()
	const jumpTo = useJump()
	// A review link keeps following its card while Talk loads; a new jump or leaving the page ends that.
	const following = useRef(() => {})
	useEffect(() => () => following.current(), [])

	if (!mounted || loading || !data?.line) return null
	const { people, line, bins } = data
	const total = people.length + data.more
	const width = box?.width ?? 0
	const compact = width < 285
	const faces = people.slice(0, width < 142 ? 1 : width < 160 ? 2 : 3)
	const close = () => setPanel(null)
	const toTalk = (anchor?: string) => {
		close()
		following.current()
		if (!anchor) return jumpTo("talk")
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
				type="button"
				aria-haspopup="dialog"
				aria-expanded={panel?.key === panelKey}
				onClick={(event) => {
					const rect = event.currentTarget.getBoundingClientRect()
					setPanel({ left: rect.left, top: Math.max(12, rect.bottom + 8), key: panelKey })
					captureProductEvent(
						"title member scores opened",
						{ count: total, tmdb_id: tmdbId, media_type: mediaType },
						user?.id ?? null,
					)
				}}
				className="flex min-w-0 cursor-pointer items-center gap-2 rounded-xl py-1 text-left hover:bg-white/5"
			>
				<span aria-hidden className="flex shrink-0 items-center pl-0.5">
					{faces.map((p) => (
						<span
							key={p.handle}
							className={
								"relative inline-flex rounded-full not-first:-ml-2 " +
								(p.group === "following"
									? "z-10 ring-3 ring-amber-300 sm:ring-4"
									: "ring-2 ring-gray-950")
							}
						>
							<Face handle={p.handle} avatar={p.avatar} size={compact ? 24 : 30} />
						</span>
					))}
				</span>
				<MemberScoreLabel
					line={line}
					bins={bins}
					total={total}
					compact={compact}
					following={people[0].group === "following"}
				/>
			</button>
			{panel?.key === panelKey && (
				<MemberScoreDialog
					data={data}
					guest={!user}
					title={titleName}
					position={panel}
					close={close}
					toTalk={toTalk}
					refresh={() => void refetch()}
				/>
			)}
		</div>
	)
}
