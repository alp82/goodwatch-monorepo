// PROTOTYPE (start page, round 1) - throwaway, never merge.
// The current deal of sparks: the server's first deal, and `shuffle()` for another one.
import { useCallback, useEffect, useRef, useState } from "react"
import { type Spark, type SparkKind, type SparksResponse, newSeed } from "./types"

export interface UseSparks {
	sparks: Spark[]
	seed: string
	/** A re-deal is on its way; the current sparks stay until it arrives. */
	loading: boolean
	/** True when the last re-deal failed (the sparks on show stay). */
	failed: boolean
	/**
	 * Deals again: a new seed, nothing that is showing now (nor anything in `keep`, which stays in front).
	 * `count` defaults to how many are showing; `kinds` narrows the deal.
	 */
	shuffle(options?: { count?: number; kinds?: readonly SparkKind[]; keep?: readonly Spark[] }): void
}

/**
 * `initial` and `seed` come from the loader, so the server's HTML and hydration show the same deal. A member's own
 * sparks (`personal`) stay in front through a shuffle unless `keepPersonal` is false.
 */
export function useSparks(
	initial: Spark[],
	seed: string,
	{
		keepPersonal = true,
		parts,
	}: {
		keepPersonal?: boolean
		/** Round 3. "2-3": a shuffle deals only sparks of two or three tags, like the loader's deal for the variant. */
		parts?: "2-3"
	} = {},
): UseSparks {
	const [deal, setDeal] = useState({ sparks: initial, seed })
	const [loading, setLoading] = useState(false)
	const [failed, setFailed] = useState(false)
	const request = useRef<AbortController | null>(null)
	const current = useRef(deal)
	current.current = deal

	// A new first deal from the loader (another `?seed=`, the Guest | Member toggle) replaces the one on show.
	const first = useRef(seed)
	useEffect(() => {
		if (first.current === seed) return
		first.current = seed
		request.current?.abort()
		setLoading(false)
		setDeal({ sparks: initial, seed })
	}, [initial, seed])
	useEffect(() => () => request.current?.abort(), [])

	const shuffle = useCallback<UseSparks["shuffle"]>(
		(options = {}) => {
			request.current?.abort()
			const controller = new AbortController()
			request.current = controller
			const shown = current.current.sparks
			const keep = options.keep ?? (keepPersonal ? shown.filter((spark) => spark.personal) : [])
			const next = newSeed()
			const params = new URLSearchParams({
				seed: next,
				count: String(options.count ?? Math.max(1, shown.length - keep.length)),
				exclude: shown.map((spark) => spark.id).join(","),
			})
			if (options.kinds?.length) params.set("kinds", options.kinds.join(","))
			if (parts) params.set("parts", parts)
			setLoading(true)
			setFailed(false)
			fetch(`/prototype/start-sparks?${params}`, { signal: controller.signal })
				.then((response) => {
					if (!response.ok) throw new Error(`sparks ${response.status}`)
					return response.json() as Promise<SparksResponse>
				})
				.then((data) => {
					if (controller.signal.aborted) return
					if (!data.sparks.length) throw new Error("no sparks")
					setDeal({ sparks: [...keep, ...data.sparks], seed: next })
					setLoading(false)
				})
				.catch((error) => {
					if (controller.signal.aborted) return
					console.error("Start prototype: shuffle failed", error)
					setFailed(true)
					setLoading(false)
				})
		},
		[keepPersonal, parts],
	)

	return { sparks: deal.sparks, seed: deal.seed, loading, failed, shuffle }
}

/**
 * Each spark's first `count` titles with nothing twice on the screen: a title an earlier spark shows is skipped for
 * the spark's next one. (The server already keeps every spark's first six apart; use this to show more than six.)
 */
export function distinctTitles(sparks: readonly Spark[], count: number): Map<string, Spark["titles"]> {
	const used = new Set<string>()
	const out = new Map<string, Spark["titles"]>()
	for (const spark of sparks) {
		const picked: Spark["titles"] = []
		for (const title of spark.titles) {
			if (picked.length >= count) break
			const id = `${title.media_type}-${title.tmdb_id}`
			if (used.has(id)) continue
			used.add(id)
			picked.push(title)
		}
		out.set(spark.id, picked)
	}
	return out
}
