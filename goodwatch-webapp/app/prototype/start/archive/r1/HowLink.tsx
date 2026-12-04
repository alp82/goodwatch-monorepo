// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r1, "Taste row": "How it works" in the strip on
// top. It opens the intro film right here (the real one: ui/start/how/IntroTheater, the theater that How GoodWatch
// works' TV corner opens with "Watch the intro"), instead of leading away to /how-it-works. The theater's code comes
// with the press (a finger or a mouse going down starts the load), never with the page. Without scripts it is a
// plain link to /how-it-works.
import { type ComponentType, useCallback, useRef, useState } from "react"
import type { IntroTheaterProps } from "~/ui/start/how/IntroTheater"

type Theater = ComponentType<IntroTheaterProps>

export function HowLink() {
	const link = useRef<HTMLAnchorElement>(null)
	const loading = useRef<Promise<Theater> | null>(null)
	const [Theater, setTheater] = useState<Theater | null>(null)
	const [failed, setFailed] = useState(false)

	// A load that fails is forgotten, so the next press asks again.
	const load = useCallback(() => {
		if (!loading.current) {
			const next = import("~/ui/start/how/IntroTheater").then((m) => m.IntroTheater as Theater)
			loading.current = next
			next.catch(() => {
				if (loading.current === next) loading.current = null
			})
		}
		return loading.current
	}, [])
	const close = useCallback(() => {
		setTheater(null)
		link.current?.focus({ preventScroll: true })
	}, [])
	// "Try it" at the film's end: this page has no search to hand over to; its turn is the dice.
	const tryIt = useCallback(() => {
		setTheater(null)
		window.scrollTo({ top: 0 })
		document.querySelector<HTMLElement>("[data-r1-dice]")?.focus({ preventScroll: true })
	}, [])

	return (
		<>
			<a
				ref={link}
				href="/how-it-works"
				className="r1-how"
				aria-haspopup="dialog"
				data-r1-how=""
				onPointerDown={() => {
					load().catch(() => {})
				}}
				onClick={(event) => {
					// A new tab, a new window: the page it names.
					if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
					event.preventDefault()
					load()
						.then((C) => {
							setFailed(false)
							setTheater(() => C)
						})
						.catch((error) => {
							console.error("Start prototype (r1): the intro couldn't be loaded", error)
							setFailed(true)
						})
				}}
			>
				{failed ? "Couldn't load. Try again" : "How it works"}
			</a>
			{/* No corner on screen to push the camera from: the film's box fades in. */}
			{Theater ? <Theater from={null} onClose={close} onTryIt={tryIt} /> : null}
		</>
	)
}
