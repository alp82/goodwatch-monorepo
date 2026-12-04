// PROTOTYPE (start page, round 9) - throwaway, never merge. Variants s1 to s5: the one trait that is pointed at.
// A wide screen: a mouse over a trait's word (or the keyboard's focus on it). A phone: a tap on the word, which pins
// it (ROUND9 point 5: "tapping the attributes should work like in desktop mode"); a tap on it again, a tap anywhere
// else, or Escape lets it go. The page's band (Horizon.tsx) and the dock's tray (Dock.tsx) each have one.
// Also here: where a pinned trait's line runs on a phone, where the recommendations are a rail under a heading: from
// the trait's mark along the horizon to the page's left gutter, down the gutter past the heading, and over the rail to
// the cards that have the trait (the wire).
import { type FocusEvent, type PointerEvent, type RefObject, useEffect, useState } from "react"

export function useTrait(keys: readonly string[], inside: RefObject<HTMLElement | null>) {
	const [hover, setHover] = useState<string | null>(null)
	const [pinned, setPinned] = useState<string | null>(null)
	const wanted = hover ?? pinned
	const active = wanted && keys.includes(wanted) ? wanted : null
	useEffect(() => {
		if (!pinned) return
		const off = (event: Event) => {
			if (!inside.current?.contains(event.target as Node)) setPinned(null)
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setPinned(null)
		}
		document.addEventListener("pointerdown", off)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("pointerdown", off)
			document.removeEventListener("keydown", onKey)
		}
	}, [pinned, inside])
	return {
		active,
		pinned,
		/** A trait word's button. */
		bind: (key: string) => ({
			"aria-pressed": pinned === key,
			"data-s-trait": key,
			onPointerEnter: (event: PointerEvent) => {
				if (event.pointerType === "mouse") setHover(key)
			},
			onFocus: (event: FocusEvent<HTMLElement>) => {
				if (event.currentTarget.matches(":focus-visible")) setHover(key)
			},
			onBlur: () => setHover((was) => (was === key ? null : was)),
			onClick: () => setPinned((was) => (was === key ? null : key)),
		}),
		/** The words' box: a mouse that leaves it points at nothing. */
		leave: (event: PointerEvent) => {
			if (event.pointerType === "mouse") setHover(null)
		},
		release: () => {
			setHover(null)
			setPinned(null)
		},
	}
}

/** px from the base's left edge to the wire's riser: in the page's gutter, left of every word. */
const GUTTER = 7

/** A phone's wire, in px from `base`'s top left corner; the bus in the rail's own (scrolling) coordinates. */
export type Wire = {
	run: { left: number; top: number; width: number }
	riser: { left: number; top: number; height: number }
	bus: { left: number; width: number }
}

/**
 * Where the wire runs. `base`: the positioned box the run and the riser are drawn in. `mark`: the trait's mark.
 * `list`: the rail (its bus is its own child, `busTop` px under its top edge). `hits`: the rail's cards that have the trait.
 */
export function wireOf(base: HTMLElement, mark: HTMLElement, list: HTMLElement, hits: readonly HTMLElement[], busTop: number): Wire | null {
	if (!hits.length) return null
	const origin = base.getBoundingClientRect()
	const from = mark.getBoundingClientRect()
	const rail = list.getBoundingClientRect()
	const y = from.top + from.height / 2 - origin.top
	const busY = rail.top - origin.top + busTop
	if (busY <= y) return null
	const last = hits[hits.length - 1]
	// The rail's own left edge can stand left of the base's (it bleeds to the screen's edge).
	const busLeft = GUTTER + origin.left - rail.left
	return {
		run: { left: GUTTER, top: y - 1.5, width: Math.max(3, from.right - origin.left - GUTTER) },
		riser: { left: GUTTER, top: y, height: busY - y + 2 },
		bus: { left: busLeft, width: Math.max(0, last.offsetLeft + last.offsetWidth / 2 - busLeft) },
	}
}
