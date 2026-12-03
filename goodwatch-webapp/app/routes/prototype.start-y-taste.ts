// PROTOTYPE (start page, round 5) - throwaway, never merge. GET only, reads only, free, nothing stored: what variant
// y ("It learns you") needs to say what loved titles share, straight from the title snapshot in memory. Variant q's
// facts read (prototype.start-q-facts.ts), plus the Browse words a title belongs to.
// /prototype/start-y-taste?ids=movie:603,show:1396  ->  { traits: string[], titles: { "movie:603": { raw, z, tags } } }
//
// - `traits`: the fingerprint keys that say what a title is like (the Browse traits), in the order of `raw` and `z`.
// - `raw`: the title's own scores for them, 0 to 10 (-1: none).
// - `z`: how far each stands from the average well-known title, in standard deviations (movies and shows on one
//   scale; 0 for a missing score).
// - `tags`: the moods, themes, styles and genres the title belongs to by the site's own rules, and where it is from,
//   spelled as a spark's id spells its tags ("mood-dark", "theme-money", "style-slow-burn", "genre-comedy",
//   "country-japan").
// Up to 260 titles a call; a title the snapshot doesn't know is left out.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { MOODS } from "~/domain/moods"
import { STYLE_BY_KEY, THEME_BY_KEY, styleMaskOf, stylesInMask, themeMaskOf, themesInMask } from "~/domain/themes-styles"
import { MISSING, TRAIT_KEYS, TRAIT_NAMES, base } from "~/server/browse/rows.server"
import { titleKey } from "~/utils/title-key"

const headers = { "Cache-Control": "private, no-store" }
const MAX = 260

export type TasteFact = { raw: number[]; z: number[]; tags: string[] }
export type TasteFactsResponse = { traits: string[]; titles: Record<string, TasteFact> }

const slug = (name: string) =>
	name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")

const MOOD_SLUG = new Map(MOODS.map((mood) => [mood.key as string, slug(mood.name)]))

export async function loader({ request }: LoaderFunctionArgs) {
	const out: TasteFactsResponse = { traits: [...TRAIT_NAMES], titles: {} }
	try {
		const asked = (new URL(request.url).searchParams.get("ids") ?? "").split(",").slice(0, MAX)
		const b = base("all")
		if (!b) return json(out, { headers })
		for (const part of asked) {
			const id = part.trim()
			const match = /^(movie|show):(\d{1,9})$/.exec(id)
			if (!match || out.titles[id]) continue
			const row = b.snap.rowOf(titleKey(match[1] as "movie" | "show", Number(match[2])))
			if (row < 0) continue
			const fp = b.snap.fingerprintAt(row)
			const raw: number[] = []
			const z: number[] = []
			for (const k of TRAIT_KEYS) {
				const value = fp[k]
				if (value === MISSING) {
					raw.push(-1)
					z.push(0)
				} else {
					raw.push(value)
					z.push(Math.round(((value - b.mean[k]) / b.sd[k]) * 100) / 100)
				}
			}
			const facts = b.snap.factsAt(row)
			const genres = [...(facts.genres ?? [])]
			out.titles[id] = {
				raw,
				z,
				tags: [
					...facts.moods.flatMap((key) => (MOOD_SLUG.has(key) ? [`mood-${MOOD_SLUG.get(key)}`] : [])),
					...themesInMask(themeMaskOf(fp, genres)).map((key) => `theme-${slug(THEME_BY_KEY[key].name)}`),
					...stylesInMask(styleMaskOf(fp, genres)).map((key) => `style-${slug(STYLE_BY_KEY[key].name)}`),
					...genres.map((genre) => `genre-${slug(genre)}`),
					...(facts.origin ? [`country-${slug(facts.origin)}`] : []),
				],
			}
		}
	} catch (error) {
		console.error("Start prototype (y): reading the taste facts failed", error)
	}
	return json(out, { headers })
}
