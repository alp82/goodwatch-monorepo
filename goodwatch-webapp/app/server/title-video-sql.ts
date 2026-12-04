// YouTube uploads that must never be offered, whatever TMDB says. Add an ID here when a notice or check names one.
// - j2hiC9BmJlQ: Naruto's AnimeLab upload named in a copyright notice (authorization unverified; VIZ uploads remain).
// - aRDEd1BAdc8: Inception upload whose YouTube oEmbed answers 401 (embedding refused).
export const EXCLUDED_YOUTUBE_IDS = ["j2hiC9BmJlQ", "aRDEd1BAdc8"] as const

/** A YouTube upload with a valid ID that isn't excluded; callers that pick one trailer order official first. */
export const PLAYABLE_YOUTUBE = `site = 'YouTube'
	AND site_key ~ '([A-Za-z0-9_]|-){11}'
	AND site_key NOT IN (${EXCLUDED_YOUTUBE_IDS.map((id) => `'${id}'`).join(", ")})`

/**
 * Selects one title's videos of one category (trailers, clips or featurettes): YouTube only, official first.
 * When the category has an official upload, only official uploads are shown; when it has none, the category
 * falls back to its unofficial uploads (owner Q117, 2026-12-04). The choice is per category so a title whose
 * studio only posted featurettes still gets its trailer. `sameTitleAndCategory` filters media_video to that
 * title and category; it is repeated inside the subquery, which counts the category's official uploads.
 */
export function titleVideoPredicate(sameTitleAndCategory: string) {
	return `${PLAYABLE_YOUTUBE}
	AND coalesce(official, false) = (
		SELECT count(*) > 0 FROM media_video
		WHERE ${sameTitleAndCategory} AND official = true AND ${PLAYABLE_YOUTUBE}
	)`
}
