// The facts behind the start page's taste read (taste-read.ts), in their pure parts: one title's facts from its scores
// and what it belongs to, and which titles a request names. server/start-page/taste-facts.server.ts reads them from
// the title snapshot.
import { MOODS } from "~/domain/moods"
import { parseTitleRef } from "~/domain/start-roll/roll"
import type { TasteFact } from "~/domain/taste-read"

/** The most titles one request reads. */
export const MAX_TASTE_FACTS = 200

const slug = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")

const MOOD_SLUG = new Map(MOODS.map((mood) => [mood.key as string, slug(mood.name)]))

/**
 * One title's facts. `scores`: its fingerprint scores (0 to 10, `missing` for none) in the traits' order, with the
 * average and the spread of well-known titles beside them. The tags are spelled as a roll's id spells its tags
 * ("mood-dark", "theme-money", "style-slow-burn", "genre-comedy"), and the country as its code ("country-jp").
 */
export function tasteFactOf(title: {
	scores: ArrayLike<number>
	missing: number
	mean: ArrayLike<number>
	sd: ArrayLike<number>
	moods: readonly string[]
	themes: readonly string[]
	styles: readonly string[]
	genres: readonly string[]
	origin: string | null | undefined
}): TasteFact {
	const raw: number[] = []
	const z: number[] = []
	for (let i = 0; i < title.scores.length; i++) {
		const value = title.scores[i]
		if (value === title.missing) {
			raw.push(-1)
			z.push(0)
		} else {
			raw.push(value)
			z.push(Math.round(((value - title.mean[i]) / (title.sd[i] || 1)) * 100) / 100)
		}
	}
	return {
		raw,
		z,
		tags: [
			...title.moods.flatMap((key) => (MOOD_SLUG.has(key) ? [`mood-${MOOD_SLUG.get(key)}`] : [])),
			...title.themes.map((name) => `theme-${slug(name)}`),
			...title.styles.map((name) => `style-${slug(name)}`),
			...title.genres.map((genre) => `genre-${slug(genre)}`),
			...(title.origin ? [`country-${slug(title.origin)}`] : []),
		],
	}
}

/** The refs a request names, each once, at most MAX_TASTE_FACTS; anything that isn't a title ref is left out. */
export function tasteFactRefs(ids: string | null): string[] {
	const refs = new Set<string>()
	for (const part of (ids ?? "").split(",", MAX_TASTE_FACTS * 2)) {
		const ref = part.trim()
		if (parseTitleRef(ref)) refs.add(ref)
		if (refs.size >= MAX_TASTE_FACTS) break
	}
	return [...refs]
}
