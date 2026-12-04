// Small browser helpers the start page's roll and taste parts share.
import { useEffect, useLayoutEffect } from "react"
import { PHONE_THUMBNAIL_MEDIA, phonePosterSrcSet } from "~/utils/poster-thumbnail"
import { type SizeRule, tmdbFluidImage } from "~/utils/tmdb-image"

/** A layout effect in the browser; on the server, where there is no layout, a plain effect (which never runs). */
export const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect

export const reducedMotion = () =>
	typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** The widest a poster of the page is drawn, in px. */
export const POSTER_MAX = 200

/**
 * Loads posters as the cards that will show them ask for them (`sizes`); done when they are there, or after `wait`
 * ms at the latest. So a roll lands on pictures, and recommendations arrive as pictures, not as frames that fill in.
 */
export function loadPosters(
	titles: readonly { poster_path: string | null }[],
	sizes: SizeRule[],
	wait: number,
): Promise<void> {
	if (typeof window === "undefined") return Promise.resolve()
	const phone = window.matchMedia(PHONE_THUMBNAIL_MEDIA).matches
	const loads = titles.flatMap((title) => {
		const path = title.poster_path
		if (!path) return []
		const source = tmdbFluidImage("poster", path, sizes, {
			fallbackWidth: POSTER_MAX,
			minWidth: 100,
			maxWidth: POSTER_MAX,
		})
		return [
			new Promise<void>((resolve) => {
				const image = new Image()
				image.onload = () => resolve()
				image.onerror = () => resolve()
				image.decoding = "async"
				if (source.sizes) image.sizes = source.sizes
				const srcset = phone ? phonePosterSrcSet(path) : source.srcSet
				if (srcset) image.srcset = srcset
				image.src = source.src
			}),
		]
	})
	return Promise.race([
		Promise.all(loads).then(() => {}),
		new Promise<void>((resolve) => window.setTimeout(resolve, wait)),
	])
}
