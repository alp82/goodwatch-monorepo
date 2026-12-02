// PROTOTYPE (start page, round 1) - throwaway, never merge.
// A spark's full results, paged from /prototype/start-spark: the final list, growing as the visitor scrolls.
import { useCallback, useEffect, useRef, useState } from "react"
import { type Spark, type SparkResponse, type SparkTitle, titleId } from "./types"

export interface UseSparkResults {
	/** Everything loaded so far, in order, no title twice. Starts with `first` (the spark's own titles) when given. */
	titles: SparkTitle[]
	/** The spark as the server knows it (label, line, parts, href); null until the first page arrives. */
	spark: Spark | null
	hasMore: boolean
	/** A page is on its way. */
	loading: boolean
	failed: boolean
	/** Loads the next page; does nothing while one is loading or when there is no more. */
	loadMore(): void
}

type State = {
	id: string | null
	titles: SparkTitle[]
	spark: Spark | null
	page: number
	hasMore: boolean
	loading: boolean
	failed: boolean
}

const empty = (id: string | null, first: readonly SparkTitle[] = []): State => ({
	id,
	titles: [...first],
	spark: null,
	page: 0,
	hasMore: id !== null,
	loading: false,
	failed: false,
})

/**
 * `sparkId` null shows nothing. A change of id drops the old list and aborts its request. Pass the spark's own
 * `titles` as `first` so the posters already on screen stay while the first page loads (page 1 starts with exactly
 * those titles, so nothing jumps). The first page loads by itself; later ones on `loadMore()`.
 */
export function useSparkResults(
	sparkId: string | null,
	first?: readonly SparkTitle[],
	/** Round 3. `lines: true`: the spark always comes with a line and a hue (a free blend's line is composed). */
	options: { lines?: boolean } = {},
): UseSparkResults {
	const lines = options.lines ? "&lines=1" : ""
	const [state, setState] = useState<State>(() => empty(sparkId, first))
	const request = useRef<AbortController | null>(null)
	const latest = useRef(state)
	latest.current = state
	const seed = useRef(first)
	seed.current = first

	const load = useCallback((id: string, page: number) => {
		request.current?.abort()
		const controller = new AbortController()
		request.current = controller
		setState((s) => (s.id === id ? { ...s, loading: true, failed: false } : s))
		fetch(`/prototype/start-spark?id=${encodeURIComponent(id)}&page=${page}${lines}`, {
			signal: controller.signal,
		})
			.then((response) => {
				if (!response.ok) throw new Error(`spark ${response.status}`)
				return response.json() as Promise<SparkResponse>
			})
			.then((data) => {
				if (controller.signal.aborted) return
				setState((s) => {
					if (s.id !== id) return s
					// Page 1 is the whole start of the list: it replaces the titles shown meanwhile.
					const base = page === 1 ? [] : s.titles
					const seen = new Set(base.map(titleId))
					const fresh = data.titles.filter((title) => {
						const key = titleId(title)
						if (seen.has(key)) return false
						seen.add(key)
						return true
					})
					return {
						...s,
						titles: [...base, ...fresh],
						spark: data.spark ?? s.spark,
						page,
						hasMore: data.hasMore,
						loading: false,
					}
				})
			})
			.catch((error) => {
				if (controller.signal.aborted) return
				console.error("Start prototype: loading a spark's results failed", error)
				setState((s) => (s.id === id ? { ...s, loading: false, failed: true } : s))
			})
	}, [lines])

	useEffect(() => {
		request.current?.abort()
		setState(empty(sparkId, seed.current))
		if (sparkId) load(sparkId, 1)
		return () => request.current?.abort()
	}, [sparkId, load])

	const loadMore = useCallback(() => {
		const s = latest.current
		if (!s.id || s.loading || !s.hasMore || s.page < 1) return
		load(s.id, s.page + 1)
	}, [load])

	// While the id changes, the old list never shows under the new id.
	const shown = state.id === sparkId ? state : empty(sparkId, first)
	return {
		titles: shown.titles,
		spark: shown.spark,
		hasMore: shown.hasMore,
		loading: shown.loading || (sparkId !== null && shown.page === 0 && !shown.failed),
		failed: shown.failed,
		loadMore,
	}
}
