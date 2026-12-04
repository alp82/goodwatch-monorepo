// Where a loved poster flies from, and where to. A tap on a result's poster notes where that poster stands on the
// screen; the small poster that then appears starts its life there and flies home: into the dock at the foot of the
// screen (its pill's tiny fan, or the fan of its risen tray) while the dock is on show, into the taste band's own row
// once the band has taken over. Nothing here is state: a note is taken once, by the place that is in sight, and only
// while it is fresh.
import type { TitleRef } from "../../../domain/start-roll/roll.ts"

type From = { left: number; top: number; width: number; height: number; at: number }
export type FlightHome = "band" | "dock"

const notes = new Map<TitleRef, From>()
/** ms a note stays good: the small poster appears within a frame or two of the tap. */
const FRESH_MS = 1200
let home: FlightHome = "dock"
let tappedAt = 0

/** Where a loved poster flies to from now on (the dock says: itself while it is on show, else the band). */
export function setFlightHome(next: FlightHome): void {
	home = next
}

/** A result's poster was tapped: where it stands, for the small poster that is about to appear. */
export function noteFlight(
	ref: TitleRef,
	rect: Pick<DOMRect, "left" | "top" | "width" | "height">,
): void {
	tappedAt = performance.now()
	notes.set(ref, {
		left: rect.left,
		top: rect.top,
		width: rect.width,
		height: rect.height,
		at: tappedAt,
	})
}

/** A result's poster was tapped a moment ago (so a title that is loved now was loved by hand, not restored). */
export const tappedJustNow = () => tappedAt > 0 && performance.now() - tappedAt < FRESH_MS

/** Where this title's poster was tapped just now, for the place it flies to; null for the other place, or no tap. */
export function takeFlight(ref: TitleRef, who: FlightHome): From | null {
	if (who !== home) return null
	const from = notes.get(ref)
	notes.delete(ref)
	return from && performance.now() - from.at < FRESH_MS ? from : null
}
