// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant v, "One screen": the motion that ties a tap to
// the picks. A small copy of the loved poster leaves it and drops into its place among "Because you loved" (or into
// the picks' bar at the screen's foot, while the list is open and the panel is out of sight). Transform and opacity
// only; one short flight; nothing at all with reduced motion.
import { reducedMotion } from "./model"

/** ms from the tap to the copy's landing: the place it lands in shows itself then (v.css `.v-chip[data-new]`). */
export const FLIGHT = 460

/**
 * Flies a copy of `from` (a poster) to `to` (where it lands). The copy lives in `page` (position: relative) in the
 * page's own coordinates, so it stays true while the page scrolls under it.
 */
export function fly(page: HTMLElement, from: HTMLElement, to: HTMLElement, src: string | null): void {
	if (reducedMotion() || !src || typeof page.animate !== "function") return
	const base = page.getBoundingClientRect()
	const a = from.getBoundingClientRect()
	const b = to.getBoundingClientRect()
	if (!a.width || !b.width) return
	const copy = document.createElement("div")
	copy.className = "v-fly"
	copy.setAttribute("aria-hidden", "true")
	copy.style.left = `${a.left - base.left}px`
	copy.style.top = `${a.top - base.top}px`
	copy.style.width = `${a.width}px`
	copy.style.height = `${a.height}px`
	const image = document.createElement("img")
	image.alt = ""
	image.decoding = "sync"
	image.src = src
	copy.append(image)
	page.append(copy)

	// The copy starts small, in the poster's middle, and ends as large as its place, on its place's middle (the
	// place may be drawn smaller at this moment: it shows itself when the copy lands).
	const start = 0.44
	const width = to.offsetWidth || b.width
	const height = to.offsetHeight || b.height
	const end = Math.min(width / a.width, height / a.height)
	const dx = b.left + b.width / 2 - a.left - (a.width * end) / 2
	const dy = b.top + b.height / 2 - a.top - (a.height * end) / 2
	const from0 = `translate(${(a.width * (1 - start)) / 2}px, ${(a.height * (1 - start)) / 2}px) scale(${start})`
	const to0 = `translate(${dx}px, ${dy}px) scale(${end})`
	const flight = copy.animate(
		[
			{ transform: from0, opacity: 0 },
			{ opacity: 1, offset: 0.18 },
			{ transform: to0, opacity: 1, offset: 0.9 },
			{ transform: to0, opacity: 0 },
		],
		{ duration: FLIGHT + 50, fill: "both", easing: "cubic-bezier(0.5, 0, 0.2, 1)" },
	)
	const done = () => copy.remove()
	flight.onfinish = done
	flight.oncancel = done
}

/** One soft beat on an element (the seam lighting up, the bar's heart): opacity and transform only. */
export function beat(el: Element | null, frames: Keyframe[], duration: number, delay = 0): void {
	if (!el || reducedMotion() || typeof el.animate !== "function") return
	el.animate(frames, { duration, delay, easing: "ease-out" })
}
