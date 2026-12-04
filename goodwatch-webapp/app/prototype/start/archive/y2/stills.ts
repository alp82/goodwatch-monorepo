// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y2, "Different shapes": a recommendation's still.
// A recommendation is a wide card around a 16:9 still of the title (TMDB's backdrop). One file serves every width:
// the widest card is 395 px (three across at 1279 px), so the site's size rule (twice the drawn width, ratios above
// 2 count as 2) lands on the 780 px step everywhere, and the card never shows the soft 300 px one.
// What is known about a still is learned by loading it, ahead of the cards (usePicks.ts): whether it is there at all,
// and whether it is a real wide still (TMDB serves a small original as it is). Nothing in the data says whether a
// still carries burnt-in words; TMDB's own rule keeps lettered images out of a title's main backdrop.
import { MAX_PIXEL_RATIO, tmdbImageUrl, tmdbSizeFor } from "~/utils/tmdb-image"

/** The widest a wide card is drawn, in px. */
const WIDEST = 390
const STEP = tmdbSizeFor("backdrop", WIDEST, MAX_PIXEL_RATIO)

export const stillUrl = (path: string) => tmdbImageUrl(path, STEP)

/** "good": a sharp wide still. "poor": small, or not wide. "none": no still, or it couldn't be loaded. */
export type StillState = "good" | "poor" | "none"

const known = new Map<string, StillState>()
const asking = new Map<string, Promise<StillState>>()

/** Sharp enough for the widest card at a pixel ratio of 2 (the 780 px step, less a little). */
const SHARP = 700
/** 16:9 is 1.78; a still much squarer or much wider is cropped hard by the card. */
const WIDE: readonly [number, number] = [1.55, 2.1]

/** Loads a still and says what it is; asked once per still. */
export function probeStill(path: string | null): Promise<StillState> {
	if (!path || typeof window === "undefined") return Promise.resolve("none")
	const had = known.get(path)
	if (had) return Promise.resolve(had)
	let ask = asking.get(path)
	if (!ask) {
		ask = new Promise<StillState>((resolve) => {
			const image = new Image()
			image.decoding = "async"
			image.onload = () => {
				const ratio = image.naturalHeight ? image.naturalWidth / image.naturalHeight : 0
				resolve(image.naturalWidth >= SHARP && ratio >= WIDE[0] && ratio <= WIDE[1] ? "good" : "poor")
			}
			image.onerror = () => resolve("none")
			image.src = stillUrl(path)
		}).then((state) => {
			known.set(path, state)
			asking.delete(path)
			return state
		})
		asking.set(path, ask)
	}
	return ask
}

/** What is known of a still so far (a still not loaded yet counts as good: most are). */
export const stillOf = (path: string | null): StillState => (path ? (known.get(path) ?? "good") : "none")

/** A card found its still broken: the next ranking knows. */
export function markStill(path: string, state: StillState): void {
	known.set(path, state)
}

/** Done when these stills are loaded (so cards arrive as pictures), or after `wait` ms at the latest. */
export function loadStills(titles: readonly { backdrop_path: string | null }[], wait: number): Promise<void> {
	if (typeof window === "undefined") return Promise.resolve()
	return Promise.race([
		Promise.all(titles.map((title) => probeStill(title.backdrop_path))).then(() => {}),
		new Promise<void>((resolve) => window.setTimeout(resolve, wait)),
	])
}
