// The facts behind the start page's taste read (domain/taste-read.ts): what the title snapshot says a title is like.
// For each title asked: its own fingerprint scores for the Browse traits, how far each stands from the average
// well-known title, and the moods, themes, styles and genres it belongs to by the site's own rules, with where it is
// from. A lookup in the snapshot in memory (microseconds a title), the same for everyone, nothing stored.
import { parseTitleRef } from "~/domain/start-roll/roll"
import { MAX_TASTE_FACTS, tasteFactOf } from "~/domain/taste-facts"
import type { TasteFacts } from "~/domain/taste-read"
import {
	STYLE_BY_KEY,
	THEME_BY_KEY,
	styleMaskOf,
	stylesInMask,
	themeMaskOf,
	themesInMask,
} from "~/domain/themes-styles"
import { MISSING, TRAIT_KEYS, TRAIT_NAMES, base } from "~/server/browse/rows.server"
import { titleKey } from "~/utils/title-key"

/**
 * The facts of these titles ("movie:603"). A title the snapshot doesn't know is left out. `ready` is false while the
 * title snapshot loads (nothing can be said yet, and nothing should keep the empty answer). Never throws.
 */
export function loadTasteFacts(refs: readonly string[]): TasteFacts & { ready: boolean } {
	const out: TasteFacts & { ready: boolean } = {
		traits: [...TRAIT_NAMES],
		titles: {},
		ready: false,
	}
	try {
		// Movies and shows on one scale: the average well-known title of both.
		const b = base("all")
		if (!b) return out
		out.ready = true
		for (const ref of refs.slice(0, MAX_TASTE_FACTS)) {
			const title = parseTitleRef(ref)
			if (!title || out.titles[ref]) continue
			const row = b.snap.rowOf(titleKey(title.media_type, title.tmdb_id))
			if (row < 0) continue
			const fingerprint = b.snap.fingerprintAt(row)
			const facts = b.snap.factsAt(row)
			const genres = [...(facts.genres ?? [])]
			out.titles[ref] = tasteFactOf({
				scores: TRAIT_KEYS.map((k) => fingerprint[k]),
				missing: MISSING,
				mean: TRAIT_KEYS.map((k) => b.mean[k]),
				sd: TRAIT_KEYS.map((k) => b.sd[k]),
				moods: facts.moods,
				themes: themesInMask(themeMaskOf(fingerprint, genres)).map((key) => THEME_BY_KEY[key].name),
				styles: stylesInMask(styleMaskOf(fingerprint, genres)).map((key) => STYLE_BY_KEY[key].name),
				genres,
				origin: facts.origin,
			})
		}
	} catch (error) {
		console.error("Start page: reading the taste facts failed", error)
	}
	return out
}
