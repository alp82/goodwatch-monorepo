// PROTOTYPE (start page, round 4) - throwaway, never merge. GET only, reads only, free, nothing stored: what variant
// q's duel needs to know about a title beyond its poster, straight from the title snapshot in memory.
// /prototype/start-q-facts?ids=movie:603,show:1396  ->  { traits: string[], titles: { "movie:603": { votes, genres, raw, z } } }
//
// - `traits`: the fingerprint keys that say what a title is like (the Browse traits), in the order of `raw` and `z`.
// - `raw`: the title's own scores for them, 0 to 10 (-1: none).
// - `z`: how far each stands from the average well-known title, in standard deviations (movies and shows on one
//   scale; 0 for a missing score). Two titles' `z` rows say how alike they are; one title's says what sets it apart.
// - `votes`: how many ratings it has, a show's scaled to stand beside a movie's: how well known it is.
// - `genres`: the title's genres.
// Up to 120 titles a call; a title the snapshot doesn't know is left out.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { MISSING, TRAIT_KEYS, TRAIT_NAMES, base, votesOf } from "~/server/browse/rows.server"
import { titleKey } from "~/utils/title-key"

const headers = { "Cache-Control": "private, no-store" }
const MAX = 120

export type DuelFact = { votes: number; genres: string[]; raw: number[]; z: number[] }
export type DuelFactsResponse = { traits: string[]; titles: Record<string, DuelFact> }

export async function loader({ request }: LoaderFunctionArgs) {
	const out: DuelFactsResponse = { traits: [...TRAIT_NAMES], titles: {} }
	try {
		const asked = (new URL(request.url).searchParams.get("ids") ?? "").split(",").slice(0, MAX)
		const b = base("all")
		if (!b) return json(out, { headers })
		for (const id of asked) {
			const match = /^(movie|show):(\d{1,9})$/.exec(id.trim())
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
			out.titles[id.trim()] = {
				votes: Math.round(votesOf(b, row)),
				genres: [...(b.snap.factsAt(row).genres ?? [])].slice(0, 4),
				raw,
				z,
			}
		}
	} catch (error) {
		console.error("Start prototype (q): reading the duel's facts failed", error)
	}
	return json(out, { headers })
}
