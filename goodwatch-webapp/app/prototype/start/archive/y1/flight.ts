// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y1: where a loved poster flies from.
// A tap on a result's poster notes where that poster stands on the screen; the small poster that then appears in the
// fan starts its life there and flies home (Fan.tsx). Nothing here is state: a note is taken once, and only while
// it is fresh.
import type { RecKey } from "~/prototype/start/kit"

type From = { left: number; top: number; width: number; height: number; at: number }

const notes = new Map<RecKey, From>()
/** ms a note stays good: the fan's poster appears within a frame or two of the tap. */
const FRESH = 1200

export function noteFlight(key: RecKey, rect: DOMRect): void {
	notes.set(key, { left: rect.left, top: rect.top, width: rect.width, height: rect.height, at: performance.now() })
}

/** Where this title's poster was tapped just now, or null (loved earlier, restored from the session). */
export function takeFlight(key: RecKey): From | null {
	const from = notes.get(key)
	notes.delete(key)
	return from && performance.now() - from.at < FRESH ? from : null
}
