// PROTOTYPE (start page, round 10) - throwaway, never merge. Variants t1 to t5: "How it works" as a mini trailer
// button under the dice (ROUND10 point 2: "below the Roll again like in s5, but with more padding and like a mini
// trailer button. Variations."). It opens the intro film right here (the real one: ui/start/how/IntroTheater, the same
// lazy chunk the How it works corner loads), plainly, without the camera push from the TV corner. Without scripts it
// is a link to /how-it-works. Four looks (model.ts `Options.trailer`), none with an amber fill (the dice has it):
// - `still`: a small 16:9 still, the words beside it. The still is the site's own picture of the room the film plays
//   in (img/start-room/tv-corner, the How it works corner's painting), cut to its TV with a play triangle on the
//   screen. (The prototype loads the corner's full file for it; production would cut a small one.)
// - `pill`: a compact dark pill: a tiny TV-screen glyph with a play triangle, the words, the film's length.
// - `ticket`: text-led, "Watch how it works" between two thin film-strip edges.
// - `ring`: a round play button with a slow breathing ring (the site's own `start-how-glow`, the "Watch the intro"
//   pill's idle cue), the words under it.
import { type ComponentType, type MouseEvent, useCallback, useRef, useState } from "react"
import type { IntroTheaterProps } from "~/ui/start/how/IntroTheater"
import { TV_CORNER_ART } from "~/ui/start/room/room-pictures"
import { assetUrl } from "~/utils/asset-url"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import { type Options, filmLength } from "./model"

type Theater = ComponentType<IntroTheaterProps>

const loadTheater = reloadOnStaleChunk(() => import("~/ui/start/how/IntroTheater").then((m) => m.IntroTheater))

const Play = ({ className }: { className: string }) => (
	<svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
		<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
	</svg>
)

export function Trailer({ look }: { look: Options["trailer"] }) {
	const link = useRef<HTMLAnchorElement>(null)
	const [Theater, setTheater] = useState<Theater | null>(null)
	const loading = useRef<Promise<Theater> | null>(null)

	// The film's code loads on the press itself: a finger or a mouse going down starts it. A load that fails is
	// forgotten, and the link then simply goes to the page that explains GoodWatch.
	const load = useCallback(() => {
		if (!loading.current) {
			const next = loadTheater()
			loading.current = next
			next.catch(() => {
				if (loading.current === next) loading.current = null
			})
		}
		return loading.current
	}, [])
	const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
		event.preventDefault()
		load()
			.then((C) => setTheater(() => C))
			.catch(() => {
				window.location.assign("/how-it-works")
			})
	}
	const close = useCallback(() => {
		setTheater(null)
		link.current?.focus({ preventScroll: true })
	}, [])
	// Try it: back on the page, at the dice.
	const tryIt = useCallback(() => {
		setTheater(null)
		window.scrollTo({ top: 0 })
		document.querySelector<HTMLElement>("[data-t-dice]")?.focus({ preventScroll: true })
	}, [])

	const length = filmLength()
	return (
		<div className="t-trailer" data-t-trailer={look}>
			<a
				ref={link}
				href="/how-it-works"
				aria-haspopup="dialog"
				aria-label={`How it works: watch the intro, ${length}`}
				className={`t-tr t-tr-${look}`}
				data-t-intro=""
				onPointerDown={() => {
					load().catch(() => {})
				}}
				onClick={onClick}
			>
				{look === "still" ? (
					<>
						<span className="t-tr-thumb">
							<picture>
								<source type="image/avif" srcSet={assetUrl(TV_CORNER_ART.avif)} />
								<img src={assetUrl(TV_CORNER_ART.webp)} alt="" loading="lazy" decoding="async" draggable={false} />
							</picture>
							<span className="t-tr-still-play">
								<Play className="t-tr-tri" />
							</span>
						</span>
						<span className="t-tr-words">
							<span className="t-tr-title">How it works</span>
							<span className="t-tr-sub">Watch the intro · {length}</span>
						</span>
					</>
				) : look === "pill" ? (
					<>
						<span className="t-tr-screen">
							<Play className="t-tr-tri" />
						</span>
						<span className="t-tr-title">How it works</span>
						<span className="t-tr-len">{length}</span>
					</>
				) : look === "ticket" ? (
					<>
						<Play className="t-tr-tri" />
						<span className="t-tr-title">Watch how it works</span>
						<span className="t-tr-len">{length}</span>
					</>
				) : (
					<>
						<span className="t-tr-disc">
							<Play className="t-tr-tri" />
						</span>
						<span className="t-tr-title">How it works</span>
					</>
				)}
			</a>
			{Theater ? <Theater from={null} onClose={close} onTryIt={tryIt} /> : null}
		</div>
	)
}
