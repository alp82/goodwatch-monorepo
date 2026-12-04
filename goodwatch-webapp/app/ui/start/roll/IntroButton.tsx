// "How it works": a small round play button on the back of the room's sofa that opens the intro film right here
// (how/IntroTheater.tsx, the same lazy chunk the How it works corner loads). Quiet beside the dice: a dark disc with a
// thin amber ring that breathes slowly. Without scripts it is a link to /how-it-works.
// roll.css places it from the scene's own numbers (room/scene.ts `sofaBack`), so it stays on the sofa at every width.
import { type ComponentType, type MouseEvent, useCallback, useRef, useState } from "react"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import type { IntroTheaterProps } from "../how/IntroTheater"
import { bringToDice } from "../how/hand-off"

type Theater = ComponentType<IntroTheaterProps>

const loadTheater = reloadOnStaleChunk(() =>
	import("../how/IntroTheater").then((module) => module.IntroTheater),
)

export function IntroButton() {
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
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
			return
		event.preventDefault()
		load()
			.then((component) => setTheater(() => component))
			.catch(() => {
				window.location.assign("/how-it-works")
			})
	}
	const close = useCallback(() => {
		setTheater(null)
		link.current?.focus({ preventScroll: true })
	}, [])
	const tryIt = useCallback(() => {
		setTheater(null)
		bringToDice()
	}, [])

	return (
		<div className="roll-intro-box">
			<a
				ref={link}
				href="/how-it-works"
				aria-haspopup="dialog"
				aria-label="How it works: watch the intro"
				className="roll-intro"
				onPointerDown={() => {
					load().catch(() => {})
				}}
				onClick={onClick}
			>
				<span className="roll-intro-disc">
					<svg viewBox="0 0 24 24" aria-hidden="true" className="roll-intro-play">
						<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
					</svg>
				</span>
				<span className="roll-intro-title">How it works</span>
			</a>
			{Theater ? <Theater from={null} onClose={close} onTryIt={tryIt} /> : null}
		</div>
	)
}
