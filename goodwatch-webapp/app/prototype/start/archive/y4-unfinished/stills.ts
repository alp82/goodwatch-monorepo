// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y4, "The one for you": a recommendation's still.
// The hero shows one recommendation on its 16:9 still (TMDB's backdrop), up to 782 px wide on a desktop and as wide
// as the screen on a phone: the 780 px file covers a phone (pixel ratios above 2 count as 2, the site's rule) and a
// desktop at a ratio of 1, the 1280 px file the rest. The thumbnails of "Up next for you" take the 300 px file.
// What is known about a still is learned by loading it, ahead of the hero (usePicks.ts): whether it is there at all,
// and whether it is a real wide still (TMDB serves a small original as it is). Nothing in the data says whether a
// still carries burnt-in words; TMDB's own rule keeps lettered images out of a title's main backdrop.
import { tmdbImageUrl } from "~/utils/tmdb-image"

/** The file that is probed, and the hero's `src`. */
export const stillUrl = (path: string) => tmdbImageUrl(path, "w780")
/**
 * The hero's files and which one a width takes (y4.css: from 1024 px the still is 64.3% of the hero, 782 px at most,
 * which counts as 780 so a desktop at a ratio of 1 shows the file the probe has already loaded; stacked, it is as
 * wide as the card).
 */
export const stillSet = (path: string) => `${tmdbImageUrl(path, "w780")} 780w, ${tmdbImageUrl(path, "w1280")} 1280w`
export const STILL_SIZES = "(min-width: 1280px) 780px, (min-width: 1024px) 60vw, (min-width: 640px) 100vw, 50vw"
/** A thumbnail in "Up next for you" (96 to 132 px wide), and the soft light behind the hero. */
export const thumbUrl = (path: string) => tmdbImageUrl(path, "w300")

/** "good": a sharp wide still. "poor": small, or not wide. "none": no still, or it couldn't be loaded. */
export type StillState = "good" | "poor" | "none"

const known = new Map<string, StillState>()
const asking = new Map<string, Promise<StillState>>()

/** Sharp enough for the hero (the 780 px step, less a little). */
const SHARP = 700
/** 16:9 is 1.78; a still much squarer or much wider is cropped hard by the hero. */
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

/** The hero found its still broken: the next ranking knows. */
export function markStill(path: string, state: StillState): void {
	known.set(path, state)
}

/** Done when these stills are loaded (so the hero arrives as a picture), or after `wait` ms at the latest. */
export function loadStills(titles: readonly { backdrop_path: string | null }[], wait: number): Promise<void> {
	if (typeof window === "undefined") return Promise.resolve()
	return Promise.race([
		Promise.all(titles.map((title) => probeStill(title.backdrop_path))).then(() => {}),
		new Promise<void>((resolve) => window.setTimeout(resolve, wait)),
	])
}

const warmed = new Set<string>()

/** Fetches the file the hero will show for a still (the one this screen takes), ahead of the handover. */
export function warmStill(path: string | null | undefined): void {
	if (!path || typeof window === "undefined" || warmed.has(path)) return
	warmed.add(path)
	const image = new Image()
	image.decoding = "async"
	image.sizes = STILL_SIZES
	image.srcset = stillSet(path)
	image.src = stillUrl(path)
}
