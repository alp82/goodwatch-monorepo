// PROTOTYPE (start page, round 1) - throwaway, never merge.
import { useEffect, useRef } from "react"

/**
 * An invisible mark at the end of a growing list: calls `onReach` whenever it comes within `margin` of the viewport
 * (and again after each load while it is still there). Render it only while there is more.
 */
export function EndlessSentinel({
	onReach,
	margin = "600px",
	className,
}: {
	onReach: () => void
	margin?: string
	className?: string
}) {
	const mark = useRef<HTMLDivElement>(null)
	const reach = useRef(onReach)
	reach.current = onReach
	useEffect(() => {
		const element = mark.current
		if (!element || typeof IntersectionObserver === "undefined") return
		let near = false
		const observer = new IntersectionObserver(
			([entry]) => {
				near = entry.isIntersecting
				if (near) reach.current()
			},
			{ rootMargin: margin },
		)
		observer.observe(element)
		// A page that didn't push the mark out of reach needs the next one without a scroll.
		const again = window.setInterval(() => {
			if (near) reach.current()
		}, 400)
		return () => {
			observer.disconnect()
			window.clearInterval(again)
		}
	}, [margin])
	return <div ref={mark} aria-hidden className={className} style={{ height: 1 }} />
}
