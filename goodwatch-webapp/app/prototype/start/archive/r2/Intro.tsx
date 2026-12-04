// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r2: "How it works" in the guest's one line on
// top. It opens the intro film, the real one: the theater today's page opens from How GoodWatch works' TV corner
// ("Watch the intro", ui/start/how/HowItWorksCorner.tsx -> IntroTheater), loaded on the press, so nothing of the
// film is on the page's first load. Here there is no TV corner on screen to push the camera into, so the film opens
// plainly (`from: null`: its box fades in). Without scripts, and with a modifier key, it is the link to the page
// that explains GoodWatch.
import { type ComponentType, type MouseEvent, useCallback, useRef, useState } from "react"
import type { IntroTheaterProps } from "~/ui/start/how/IntroTheater"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"

type Theater = ComponentType<IntroTheaterProps>

const loadTheater = reloadOnStaleChunk(() => import("~/ui/start/how/IntroTheater").then((m) => m.IntroTheater))

export function HowLink() {
	const link = useRef<HTMLAnchorElement>(null)
	const [Theater, setTheater] = useState<Theater | null>(null)
	const [failed, setFailed] = useState(false)
	const loading = useRef<Promise<Theater> | null>(null)

	// A finger or a mouse going down starts the load, so the film's code is often there by the click. A load that
	// fails is forgotten: the next press asks again (and that press, being a link, still leads somewhere).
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
	const play = (event: MouseEvent) => {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0 || failed) return
		event.preventDefault()
		load()
			.then((C) => setTheater(() => C))
			.catch((error) => {
				console.error("Start prototype (r2): the intro couldn't be loaded", error)
				// The next press follows the link.
				setFailed(true)
			})
	}
	const close = useCallback(() => {
		setTheater(null)
		link.current?.focus({ preventScroll: true })
	}, [])

	return (
		<>
			<a
				ref={link}
				href="/how-it-works"
				className="r2-how"
				aria-haspopup="dialog"
				data-r2-how=""
				onPointerDown={() => void load().catch(() => {})}
				onClick={play}
			>
				<svg viewBox="0 0 16 16" aria-hidden>
					<path d="M5.2 3.3v9.4L12.6 8z" fill="currentColor" />
				</svg>
				How it works
			</a>
			{Theater ? <Theater from={null} onClose={close} onTryIt={close} /> : null}
		</>
	)
}
