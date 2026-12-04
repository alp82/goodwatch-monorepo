// PROTOTYPE (start page, round 9) - throwaway, never merge. Variants s1 to s5: what says "this scrolls sideways" on a
// phone's rails (ROUND9 points 4 and 5: "indicator for scrolling is not obvious", "indicator for side scrolling is
// missing"). Every rail cuts its last poster in sight; on top of that, per variant (model.ts `Options.cue`):
// - `fade`: the cut poster fades out at the edge (t.css, by the rail's `data-t-at`), nothing else;
// - `track`: a thin track under the rail whose thumb moves with the rail;
// - `dots`: pager dots under the rail (five at most: a long rail's dots say how far along it is).
// Round 10: the round blue arrows are gone (ROUND10 point 1); rows that page have two pills instead (Pager.tsx).
// The rail's scroll is followed once a frame and written straight to the thumb (a transform): scrolling renders
// nothing. Where the rail stands ("start", "mid", "end", or "none" when everything fits) is an attribute on the rail
// itself, so the edge fade follows it.
import { type RefObject, useEffect, useRef, useState } from "react"
import type { Options } from "./model"

type At = "none" | "start" | "mid" | "end"

const DOTS_MOST = 5

/**
 * Under (or over) a rail. `scroller`: the rail's own scrolling element. `watch`: whatever changes the rail's width
 * (its cards), so it is read again.
 */
export function ScrollCue({
	scroller,
	mode,
	watch,
	className = "",
}: {
	scroller: RefObject<HTMLElement | null>
	mode: Options["cue"]
	/** What the rail holds (unused since the arrows went; kept so callers stay as they are). */
	name?: string
	watch?: unknown
	className?: string
}) {
	const thumb = useRef<HTMLElement>(null)
	const [at, setAt] = useState<At>("none")
	const [dots, setDots] = useState({ count: 0, on: 0 })

	// biome-ignore lint/correctness/useExhaustiveDependencies: `watch` says the rail's cards changed
	useEffect(() => {
		const el = scroller.current
		if (!el) return
		let frame = 0
		const read = () => {
			frame = 0
			const max = el.scrollWidth - el.clientWidth
			const left = Math.max(0, Math.min(max, el.scrollLeft))
			const next: At = max <= 6 ? "none" : left <= 3 ? "start" : left >= max - 3 ? "end" : "mid"
			if (el.dataset.tAt !== next) el.dataset.tAt = next
			setAt((was) => (was === next ? was : next))
			const share = el.scrollWidth ? Math.min(1, el.clientWidth / el.scrollWidth) : 1
			const progress = max > 0 ? left / max : 0
			if (thumb.current) {
				const width = Math.max(0.2, share)
				thumb.current.style.width = `${width * 100}%`
				thumb.current.style.transform = `translateX(${progress * (1 / width - 1) * 100}%)`
			}
			if (mode === "dots") {
				const count = max <= 6 ? 0 : Math.max(2, Math.min(DOTS_MOST, Math.round(1 / share + 0.2)))
				const on = Math.round(progress * (count - 1))
				setDots((was) => (was.count === count && was.on === on ? was : { count, on }))
			}
		}
		const later = () => {
			if (!frame) frame = requestAnimationFrame(read)
		}
		read()
		el.addEventListener("scroll", later, { passive: true })
		window.addEventListener("resize", later)
		const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(later)
		sizes?.observe(el)
		return () => {
			cancelAnimationFrame(frame)
			el.removeEventListener("scroll", later)
			window.removeEventListener("resize", later)
			sizes?.disconnect()
		}
	}, [scroller, mode, watch])

	if (mode === "fade") return null
	if (mode === "dots")
		return (
			<span aria-hidden className={`t-cue t-cue-dots ${className}`} data-t-cue-at={at}>
				{Array.from({ length: dots.count }, (_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: one dot per step of the rail
					<i key={i} {...(i === dots.on ? { "data-on": "" } : {})} />
				))}
			</span>
		)
	return (
		<span aria-hidden className={`t-cue t-cue-track ${className}`} data-t-cue-at={at}>
			<i ref={thumb} />
		</span>
	)
}
