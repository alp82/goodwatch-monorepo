// Where a pinned trait's line runs on a phone, where the recommendations stand under a heading: from the trait's
// mark along its line to the left gutter, down the gutter past the heading, and over each row of cards to the ones
// that have the trait. Measured from the page; SmallRecommendations.tsx draws it.

/** px from the base's left edge to the wire's riser: in the gutter, left of every word. */
const GUTTER = 7

/** The wire's last stretch over one row of cards, in its list's own coordinates. */
export type Bus = { left: number; top: number; width: number }
/** The run and the riser in px from `base`'s top left corner, and a bus per row of cards that has a hit. */
export type Wire = {
	run: { left: number; top: number; width: number }
	riser: { left: number; top: number; height: number }
	buses: Bus[]
}

/**
 * `base`: the positioned box the run and the riser are drawn in. `mark`: the trait's mark. `list`: the positioned
 * list whose cards are its children (a bus is drawn inside it, `busUp` px over its row's top edge); the cards that
 * have the trait carry `data-start-hit`. Null when no card has the trait.
 */
export function wireOf(
	base: HTMLElement,
	mark: HTMLElement,
	list: HTMLElement,
	busUp: number,
): Wire | null {
	const origin = base.getBoundingClientRect()
	const from = mark.getBoundingClientRect()
	const y = from.top + from.height / 2 - origin.top
	const box = list.getBoundingClientRect()
	// The list's own left edge can stand left of the base's.
	const left = GUTTER + origin.left - box.left
	// The last hit of each row: the bus ends over its middle.
	const rows = new Map<number, HTMLElement>()
	for (const hit of list.querySelectorAll<HTMLElement>("[data-start-hit]"))
		rows.set(hit.offsetTop, hit)
	const buses: Bus[] = []
	let low = 0
	for (const [top, last] of rows) {
		const width = last.offsetLeft + last.offsetWidth / 2 - left
		if (width <= 0) continue
		buses.push({ left, top: top - busUp, width })
		low = Math.max(low, box.top - origin.top + top - busUp)
	}
	if (!buses.length || low <= y) return null
	return {
		run: { left: GUTTER, top: y - 1.5, width: Math.max(3, from.right - origin.left - GUTTER) },
		riser: { left: GUTTER, top: y, height: low - y + 2 },
		buses,
	}
}
