// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant c, "Pull a thread".
// First, Last, Invert, Play for the posters that move between the wall and a followed thread: where they were on
// screen is remembered, and after the page has changed they glide from there to their new place. Transforms only
// (the Web Animations API, on the compositor); nothing moves for a visitor who asked for reduced motion.
import { useEffect, useLayoutEffect } from "react"

/** A layout effect in the browser; nothing on the server (where React warns about `useLayoutEffect`). */
export const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

export type Rects = Map<string, DOMRect>

export const reducedMotion = () =>
	typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

const cellOf = (root: ParentNode, id: string) =>
	root.querySelector<HTMLElement>(`[data-c-id="${id.replace(/["\\]/g, "")}"]`)

/** Where these cells are on screen now. */
export function captureRects(root: ParentNode | null, ids: readonly string[]): Rects {
	const rects: Rects = new Map()
	if (!root) return rects
	for (const id of ids) {
		const element = cellOf(root, id)
		if (element) rects.set(id, element.getBoundingClientRect())
	}
	return rects
}

/** Glides each cell from where it was (`from`, screen coordinates) to where it is now. */
export function playFlip(root: ParentNode | null, from: Rects): void {
	if (!root || reducedMotion()) return
	let order = 0
	for (const [id, first] of from) {
		const element = cellOf(root, id)
		if (!element || typeof element.animate !== "function") continue
		const last = element.getBoundingClientRect()
		if (!last.width || !first.width) continue
		// A poster that was (or lands) screens away would only streak across the page.
		const away = window.innerHeight * 1.5
		if (Math.abs(first.top) > away || Math.abs(last.top) > away) continue
		const dx = first.left - last.left
		const dy = first.top - last.top
		if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
		const scale = first.width / last.width
		element.style.transformOrigin = "0 0"
		element.style.zIndex = "30"
		const animation = element.animate(
			[
				{ transform: `translate(${dx}px, ${dy}px) scale(${scale})` },
				{ transform: "translate(0, 0) scale(1)" },
			],
			{
				duration: 560,
				delay: order * 45,
				easing: "cubic-bezier(0.22, 0.8, 0.24, 1)",
				fill: "backwards",
			},
		)
		const done = () => {
			element.style.transformOrigin = ""
			element.style.zIndex = ""
		}
		animation.finished.then(done, done)
		order += 1
	}
}

/** The bottom of the site's bar, which stays on screen (px from the viewport's top). */
export function barBottom(): number {
	const bar = document.querySelector("[data-site-header]")
	return bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 64
}
