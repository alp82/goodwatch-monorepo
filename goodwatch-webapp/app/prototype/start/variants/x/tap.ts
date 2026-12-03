// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant x, "The tray": the poster a guest just loved.
// The tray rises from the screen's foot on the first loved title. Where it would stand over the very poster that
// was tapped, the page moves up by just that much (Tray.tsx), the way a phone's keyboard keeps the field in sight.
// For that the tray has to know which poster it was.

let last: { box: Element; at: number } | null = null

/** A poster was just marked as loved: `box` is the poster's own box in the grid. */
export function noteTap(box: Element | null): void {
	last = box ? { box, at: Date.now() } : null
}

/** The poster loved within the last `within` ms, if it is still on the page. */
export function lastTap(within = 1500): Element | null {
	if (!last || Date.now() - last.at > within || !last.box.isConnected) return null
	return last.box
}
