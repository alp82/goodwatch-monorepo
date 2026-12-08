import { type SizeRule, tmdbImageUrl, tmdbSizes } from "./tmdb-image.ts"

// Card grids and rows use posters from 100 to 230 CSS pixels.
export const POSTER_CARD_MIN_WIDTH = 100
export const POSTER_CARD_MAX_WIDTH = 230
const PHONE_MAX_WIDTH = 479
export const PHONE_THUMBNAIL_MEDIA = `(max-width: ${PHONE_MAX_WIDTH}px)`

/** The phone-only picture source can never match desktop min-width rules. */
export function phonePosterSizes(rules: SizeRule[]) {
	return tmdbSizes(
		rules.filter(([condition]) => {
			const minWidth = condition?.match(/^\(min-width: (\d+(?:\.\d+)?)px\)$/)
			return !minWidth || Number(minWidth[1]) <= PHONE_MAX_WIDTH
		}),
	)
}

export function phonePosterSrcSet(path: string) {
	return [92, 154, 185].map((w) => `${tmdbImageUrl(path, `w${w}`)} ${w}w`).join(", ")
}
