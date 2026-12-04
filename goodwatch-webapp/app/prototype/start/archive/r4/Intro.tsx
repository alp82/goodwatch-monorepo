// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r4: the slogan's "How it works".
// It opens the intro film right here (the real one: ui/start/how/IntroTheater, the same lazy chunk the How it works
// corner loads), plainly, without the camera push from the TV corner. Without scripts it is a link to /how-it-works.
import { type ComponentType, type MouseEvent, useCallback, useRef, useState } from "react"
import type { IntroTheaterProps } from "~/ui/start/how/IntroTheater"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"

type Theater = ComponentType<IntroTheaterProps>

const loadTheater = reloadOnStaleChunk(() => import("~/ui/start/how/IntroTheater").then((m) => m.IntroTheater))

export function IntroLink({ children }: { children: string }) {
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
		document.querySelector<HTMLElement>("[data-r4-dice]")?.focus({ preventScroll: true })
	}, [])

	return (
		<>
			<a
				ref={link}
				href="/how-it-works"
				aria-haspopup="dialog"
				data-r4-intro=""
				onPointerDown={() => {
					load().catch(() => {})
				}}
				onClick={onClick}
			>
				{children}
			</a>
			{Theater ? <Theater from={null} onClose={close} onTryIt={tryIt} /> : null}
		</>
	)
}
