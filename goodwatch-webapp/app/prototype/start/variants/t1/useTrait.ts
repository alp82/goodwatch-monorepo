// PROTOTYPE (start page, round 9) - throwaway, never merge. Variants s1 to s5: the one trait that is pointed at.
// A wide screen: a mouse over a trait's word (or the keyboard's focus on it). A phone: a tap on the word, which pins
// it (ROUND9 point 5: "tapping the attributes should work like in desktop mode"); a tap on it again, a tap anywhere
// else, or Escape lets it go. The page's band (Horizon.tsx) and the dock's tray (Dock.tsx) each have one.
// Also here: where a pinned trait's line runs on a phone, where the recommendations stand under a heading: from the
// trait's mark along the horizon to the page's left gutter, down the gutter past the heading, and over each row of
// cards to the ones that have the trait (the wire; round 10: any number of rows, for the grid and the marquee).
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
			"data-t-trait": key,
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

/** The wire's last stretch over one row of cards: in its list's own (scrolling) coordinates. */
export type Bus = { list: number; left: number; top: number; width: number }
/** A phone's wire: the run and the riser in px from `base`'s top left corner, and a bus per row of cards with a hit. */
export type Wire = {
	run: { left: number; top: number; width: number }
	riser: { left: number; top: number; height: number }
	buses: Bus[]
}

/**
 * Where the wire runs (round 10: over any number of rows, a grid's two or a marquee's two lists). `base`: the
 * positioned box the run and the riser are drawn in. `mark`: the trait's mark. `lists`: the positioned lists whose
 * cards are their children (a bus is drawn inside its list, `busUp` px over its row's top edge, so it scrolls with
 * the cards); the cards that have the trait carry `data-t-hit`.
 */
export function wireOf(base: HTMLElement, mark: HTMLElement, lists: readonly HTMLElement[], busUp: number): Wire | null {
	const origin = base.getBoundingClientRect()
	const from = mark.getBoundingClientRect()
	const y = from.top + from.height / 2 - origin.top
	const buses: Bus[] = []
	let low = 0
	lists.forEach((list, at) => {
		const box = list.getBoundingClientRect()
		// The list's own left edge can stand left of the base's (it bleeds to the screen's edge).
		const left = GUTTER + origin.left - box.left
		const rows = new Map<number, HTMLElement>()
		// The last hit of each row: the bus ends over its middle.
		for (const hit of list.querySelectorAll<HTMLElement>("[data-t-hit]")) rows.set(hit.offsetTop, hit)
		for (const [top, last] of rows) {
			const width = last.offsetLeft + last.offsetWidth / 2 - left
			if (width <= 0) continue
			buses.push({ list: at, left, top: top - busUp, width })
			low = Math.max(low, box.top - origin.top + top - busUp)
		}
	})
	if (!buses.length || low <= y) return null
	return {
		run: { left: GUTTER, top: y - 1.5, width: Math.max(3, from.right - origin.left - GUTTER) },
		riser: { left: GUTTER, top: y, height: low - y + 2 },
		buses,
	}
}
