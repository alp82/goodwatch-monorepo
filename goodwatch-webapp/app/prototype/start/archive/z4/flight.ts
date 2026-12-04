// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z4 (from y1, z1): where a loved poster flies
// from, and where to. A tap on a result's poster notes where that poster stands on the screen; the small poster that
// then appears starts its life there and flies home: into the dock at the foot of the screen (Dock.tsx: its slim
// pill's tiny fan, or the fan of its risen tray) while the dock is on show, into the panel's fan (Fan.tsx) once the
// panel has taken over. Nothing here is state: a note is taken once, by the place that is in sight, and only while
// it is fresh.
import type { RecKey } from "~/prototype/start/kit"

type From = { left: number; top: number; width: number; height: number; at: number }
export type FlightHome = "panel" | "dock"

const notes = new Map<RecKey, From>()
/** ms a note stays good: the small poster appears within a frame or two of the tap. */
const FRESH = 1200
let home: FlightHome = "dock"
let tappedAt = 0

/** Where a loved poster flies to from now on (the dock says: itself while it is on show, else the panel). */
export function setFlightHome(next: FlightHome): void {
	home = next
}

export function noteFlight(key: RecKey, rect: DOMRect): void {
	tappedAt = performance.now()
	notes.set(key, { left: rect.left, top: rect.top, width: rect.width, height: rect.height, at: tappedAt })
}

/** A result's poster was tapped a moment ago (so a title that is loved now was loved by hand, not restored). */
export const tappedJustNow = () => tappedAt > 0 && performance.now() - tappedAt < FRESH

/** Where this title's poster was tapped just now, for the place it flies to; null for the other place, or no tap. */
export function takeFlight(key: RecKey, who: FlightHome): From | null {
	if (who !== home) return null
	const from = notes.get(key)
	notes.delete(key)
	return from && performance.now() - from.at < FRESH ? from : null
}
