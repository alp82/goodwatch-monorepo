// PROTOTYPE (start page, round 3) - throwaway, never merge.
// What a spark's tag can become, from /prototype/start-tag-choices: only choices that make a real spark of two or
// three tags with the tags that stay.
import { useEffect, useState } from "react"
import type { SparkPartKind, TagChoice, TagChoicesResponse } from "./types"

export interface UseTagChoices {
	/** The tag's own kind first, then the other kinds. Empty while loading, and when nothing can change. */
	choices: TagChoice[]
	/** A spark of three tags: the spark the other two make without this one, when it is one. */
	remove: TagChoicesResponse["remove"]
	loading: boolean
	failed: boolean
}

const NOTHING: UseTagChoices = { choices: [], remove: null, loading: false, failed: false }
/** Answers kept for the page's life: opening the same tag again shows its choices at once. */
const kept = new Map<string, TagChoicesResponse>()

/**
 * `slot` is the index of the tag to change in `spark.parts`, or "add" for a third tag (a spark of two), or null
 * while no tag is open (nothing is asked). `kind` narrows to one kind of tag; `limit` is 24 by default (60 at most).
 */
export function useTagChoices(
	sparkId: string | null,
	slot: number | "add" | null,
	{ limit, kind }: { limit?: number; kind?: SparkPartKind } = {},
): UseTagChoices {
	const url =
		sparkId === null || slot === null
			? null
			: `/prototype/start-tag-choices?id=${encodeURIComponent(sparkId)}&slot=${slot}${
					limit ? `&limit=${limit}` : ""
				}${kind ? `&kind=${kind}` : ""}`
	const [state, setState] = useState<{ url: string | null; failed: boolean; data: TagChoicesResponse | null }>({
		url: null,
		failed: false,
		data: null,
	})

	useEffect(() => {
		if (!url) return
		const hit = kept.get(url)
		if (hit) {
			setState({ url, failed: false, data: hit })
			return
		}
		const controller = new AbortController()
		fetch(url, { signal: controller.signal })
			.then((response) => {
				if (!response.ok && response.status !== 404) throw new Error(`tag choices ${response.status}`)
				return response.json() as Promise<TagChoicesResponse>
			})
			.then((data) => {
				if (controller.signal.aborted) return
				if (kept.size > 300) kept.clear()
				kept.set(url, data)
				setState({ url, failed: false, data })
			})
			.catch((error) => {
				if (controller.signal.aborted) return
				console.error("Start prototype: reading a tag's choices failed", error)
				setState({ url, failed: true, data: null })
			})
		return () => controller.abort()
	}, [url])

	if (!url) return NOTHING
	// Another tag's answer never shows under this one.
	const data = state.url === url ? state.data : (kept.get(url) ?? null)
	const failed = state.url === url && state.failed
	return {
		choices: data?.choices ?? [],
		remove: data?.remove ?? null,
		loading: !data && !failed,
		failed,
	}
}
