// PROTOTYPE (start page, round 2) - throwaway, never merge. GET only, reads only: what a reel of variant g can land on.
// /prototype/start-g-reels?media=movies&keep=mood-cozy,genre-comedy&reels=story,kind
//   -> { any, reels: { story: Choice[], kind: Choice[] }, pool: string[] }
//
// `keep` are the ingredients that stay (the other reels, or the kept ones). For every reel asked for, the answer lists
// the words of that reel that make a real Browse blend together with them: a spark of the pool where there is one (in
// any of movies, shows, both), otherwise a blend with enough well-known titles (the pool's own floor, a little higher).
// The words are the pool's vocabulary only. `any` is the kept ingredients alone; `pool` the pool's sparks that hold
// all of them. Every id answers on /prototype/start-spark.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { type Family, type Ingredient, type Kind, sortParts } from "~/domain/browse/address"
import { parseSparkId, poolSummary, sparkId } from "~/prototype/start/kit/sparks.server"
import { type Places, placesForContext } from "~/server/browse/places.server"
import { base, released, rowsOf, valueOf, votesOf } from "~/server/browse/rows.server"
import { ensureTropes } from "~/server/browse/tropes.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { guestContext } from "~/server/viewer.server"

const headers = { "Cache-Control": "private, no-store" }

const REELS = {
	mood: ["mood"],
	story: ["trope", "theme"],
	kind: ["genre", "decade", "country", "style"],
} as const satisfies Record<string, readonly Family[]>
type ReelKey = keyof typeof REELS
const FAMILIES = new Set<string>(Object.values(REELS).flat())

const PART_KIND: Partial<Record<Family, string>> = {
	mood: "mood",
	theme: "theme",
	style: "style",
	trope: "trope",
	genre: "genre",
	decade: "era",
	country: "place",
}

/** A free blend needs this many released well-known titles, and this many most people have heard of. */
const MIN_TITLES = 16
const MIN_KNOWN = 6
const HEARD: Record<Kind, number> = { movie: 200_000, show: 40_000, all: 200_000 }
const MEDIA: readonly Kind[] = ["movie", "all", "show"]
const MERGED = new Set(["action-adventure", "sci-fi-fantasy", "war-politics"])
const SPLIT = new Set(["action", "adventure", "science-fiction", "fantasy", "war"])

type Atlases = Record<Kind, Places>
let atlases: { version: unknown; places: Promise<Atlases> } | null = null
const validity = new Map<string, boolean>()

function openAtlases(): Promise<Atlases> | null {
	const snap = getTitleSnapshot()
	if (!snap) return null
	if (atlases?.version !== snap.version) {
		validity.clear()
		const guest = guestContext(undefined, "US")
		const places = Promise.all(
			(["movie", "show", "all"] as const).map((kind) => placesForContext(kind, "us", () => guest)),
		).then(([movie, show, all]) => ({ movie, show, all }))
		places.catch(() => {
			atlases = null
		})
		atlases = { version: snap.version, places }
	}
	return atlases.places
}

/** The ingredients under a kind's own slugs, sorted; null when the kind doesn't know one of them. */
function under(atlas: Places, parts: readonly Ingredient[]): Ingredient[] | null {
	const out: Ingredient[] = []
	for (const p of parts) {
		const value = valueOf(atlas.catalog, p)
		if (!value) return null
		out.push({ family: p.family, slug: value.slug })
	}
	const sorted = sortParts(out)
	return sorted.length === parts.length ? sorted : null
}

function enough(media: Kind, atlas: Places, parts: Ingredient[], id: string): boolean {
	const hit = validity.get(id)
	if (hit !== undefined) return hit
	const b = base(media)
	let titles = 0
	let known = 0
	if (b)
		for (const r of rowsOf(b, atlas.catalog, parts, "us")) {
			if (!released(b, r)) continue
			titles++
			if (votesOf(b, r) >= HEARD[media]) known++
		}
	const ok = titles >= MIN_TITLES && known >= MIN_KNOWN
	if (validity.size > 20_000) validity.clear()
	validity.set(id, ok)
	return ok
}

const tokenParts = (tokens: readonly string[]): Ingredient[] | null => {
	const out: Ingredient[] = []
	for (const token of tokens) {
		const cut = token.indexOf("-")
		const family = token.slice(0, cut)
		const slug = token.slice(cut + 1)
		if (cut < 1 || !slug || !FAMILIES.has(family) || !/^[a-z0-9-]{1,80}$/.test(slug)) return null
		out.push({ family: family as Family, slug })
	}
	return out
}

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const list = (name: string) => (params.get(name) ?? "").split(",").filter(Boolean)
	const none = { any: null, reels: {}, pool: [] as string[] }
	const seg = params.get("media")
	const first: Kind = seg === "shows" ? "show" : seg === "all" ? "all" : "movie"
	const keep = tokenParts(list("keep").slice(0, 3))
	const reels = list("reels").filter((key): key is ReelKey => key in REELS)
	const opening = openAtlases()
	if (!keep || !opening) return json(none, { headers })
	try {
		const [places, summary] = await Promise.all([opening, poolSummary(), ensureTropes()])
		const order = [first, ...MEDIA.filter((kind) => kind !== first)]

		// The pool: its ids, and its words by family.
		const poolIds = new Set<string>()
		const words = new Map<Family, Set<string>>()
		const pool: string[] = []
		for (const spark of summary.sparks) {
			poolIds.add(spark.id)
			const parsed = parseSparkId(spark.id)
			if (!parsed) continue
			for (const p of parsed.parts) {
				const set = words.get(p.family)
				if (set) set.add(p.slug)
				else words.set(p.family, new Set([p.slug]))
			}
			const kept = keep.length ? under(places[parsed.media], keep) : null
			if (kept?.every((k) => parsed.parts.some((p) => p.family === k.family && p.slug === k.slug)))
				pool.push(spark.id)
		}

		/** The blend of these ingredients that the page should land on: a pool spark first, else one with enough titles. */
		const blend = (parts: readonly Ingredient[]) => {
			const tried = order.flatMap((media) => {
				const sorted = under(places[media], parts)
				return sorted ? [{ media, sorted, id: sparkId(media, sorted) }] : []
			})
			const found =
				tried.find((t) => poolIds.has(t.id)) ??
				tried.find((t) => enough(t.media, places[t.media], t.sorted, t.id))
			return found ? { ...found, pool: poolIds.has(found.id) } : null
		}

		const alone = keep.length ? blend(keep) : null
		const out: Record<string, unknown[]> = {}
		for (const reel of reels) {
			const choices: {
				id: string
				token: string
				kind: string
				name: string
				hue: string | null
				pool: boolean
				sort: [number, number, string]
			}[] = []
			const seen = new Set<string>()
			if (keep.length < 3)
				(REELS[reel] as readonly Family[]).forEach((family, at) => {
					for (const slug of words.get(family) ?? []) {
						if (keep.some((k) => k.family === family && k.slug === slug)) continue
						// Movies split the genres that shows merge: only the reel's own side of each pair.
						if (family === "genre" && (first === "movie" ? MERGED : SPLIT).has(slug)) continue
						const found = blend([...keep, { family, slug }])
						if (!found || seen.has(found.id)) continue
						const atlas = places[found.media]
						const value = valueOf(atlas.catalog, { family, slug })
						if (!value || keep.some((k) => k.family === family && valueOf(atlas.catalog, k)?.slug === value.slug))
							continue
						seen.add(found.id)
						const ref = atlas.ref({ family, slug: value.slug })
						const within =
							family === "mood"
								? atlas.catalog.mood.findIndex((v) => v.slug === value.slug)
								: family === "decade"
									? Number.parseInt(value.id, 10) || 0
									: 0
						choices.push({
							id: found.id,
							token: `${family}-${value.slug}`,
							kind: PART_KIND[family] ?? family,
							name: ref.label,
							hue: ref.hue ?? null,
							pool: found.pool,
							sort: [at, within, ref.label],
						})
					}
				})
			choices.sort(
				(a, b) => a.sort[0] - b.sort[0] || a.sort[1] - b.sort[1] || a.sort[2].localeCompare(b.sort[2]),
			)
			// The same word once (movies know "Science Fiction", both kinds together "Sci-Fi & Fantasy": both stay).
			const named = new Set<string>()
			out[reel] = choices
				.filter((c) => {
					const key = `${c.kind}:${c.name}`
					if (named.has(key)) return false
					named.add(key)
					return true
				})
				.map(({ sort: _sort, ...choice }) => choice)
		}
		return json(
			{ any: alone ? { id: alone.id, pool: alone.pool } : null, reels: out, pool },
			{ headers },
		)
	} catch (error) {
		console.error("Start prototype g: reading a reel's choices failed", error)
		return json(none, { headers })
	}
}
