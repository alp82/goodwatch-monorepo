// PROTOTYPE (start page, round 4) - throwaway, never merge. Recommendations for demos (README.md, "Round 4"):
// `useRecs` (picks for any 1 to 10 loved titles, from the whole catalog or one spark), `matchFor` / `useMatches` (the
// site's match percent for titles already on screen), `<MatchBadge>` (the site's own taste-match pill, placed on a
// poster) and `<LovePoster>` (the whole poster is the love toggle: today's real one). Free reads only
// (/prototype/start-recs), nothing stored, never the typed search.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { LovedToggle } from "~/ui/start/spotlight/card-parts"
import { TasteMatchPill } from "~/ui/title-card/TasteMatchPill"
import { quizCard } from "./quiz"
import "./tag-picker.css"
import { type MatchResponse, type RecKey, type RecTitle, type RecsResponse, type SparkTitle, recKey } from "./types"

type Lovable = Pick<SparkTitle, "media_type" | "tmdb_id"> | RecKey
const keyOf = (title: Lovable): RecKey => (typeof title === "string" ? title : recKey(title))
const keysOf = (titles: readonly Lovable[] | undefined) => (titles ?? []).map(keyOf)

export type RecsInput = {
	/** 1 to 10 loved titles (`SparkTitle`s, or keys like "movie:603"). Empty: nothing is asked. */
	loved: readonly Lovable[]
	disliked?: readonly Lovable[]
	/** A spark id: rank that spark's titles for this taste. Without it: the best picks of the whole catalog. */
	within?: string | null
	/** Whole catalog only: "movie", "show" or "all". By default the kinds of the loved titles. */
	media?: "movie" | "show" | "all"
	/** 1 to 40, 12 by default. */
	count?: number
	/** Titles never to answer (what is on screen already). The loved and disliked ones are left out anyway. */
	exclude?: readonly Lovable[]
	/** How long a change waits before it is asked, in ms (150). */
	debounce?: number
}

export interface UseRecs {
	/** Best match first. The previous answer stays while a new one loads (`stale` says so). */
	titles: RecTitle[]
	/** The loved titles the answer was made for, as cards. */
	loved: SparkTitle[]
	loading: boolean
	/** `titles` belong to an earlier `loved` (the new answer is on its way). */
	stale: boolean
	failed: boolean
}

const recsKept = new Map<string, RecsResponse>()

export const recsUrl = ({ loved, disliked, within, media, count, exclude }: RecsInput) => {
	const params = new URLSearchParams({ loved: keysOf(loved).join(",") })
	if (disliked?.length) params.set("disliked", keysOf(disliked).join(","))
	if (within) params.set("within", within)
	if (media) params.set("media", media)
	if (count) params.set("count", String(count))
	if (exclude?.length) params.set("exclude", keysOf(exclude).join(","))
	return `/prototype/start-recs?${params}`
}

/** One read of the recommendations, outside React (a hover preview, a prefetch). */
export async function fetchRecs(input: RecsInput, signal?: AbortSignal): Promise<RecsResponse> {
	const url = recsUrl(input)
	const hit = recsKept.get(url)
	if (hit) return hit
	const response = await fetch(url, { signal })
	if (!response.ok) throw new Error(`recs ${response.status}`)
	const data = (await response.json()) as RecsResponse
	if (recsKept.size > 200) recsKept.clear()
	recsKept.set(url, data)
	return data
}

/**
 * Picks for a taste. Debounced (a tap on a second poster within 150 ms asks once), the request of an earlier taste
 * is aborted, and the previous picks stay on screen until the new ones arrive. Answers are kept for the page's life.
 */
export function useRecs(input: RecsInput): UseRecs {
	const url = input.loved.length ? recsUrl(input) : null
	const wait = input.debounce ?? 150
	const [state, setState] = useState<{ url: string | null; data: RecsResponse | null; failed: boolean }>({
		url: null,
		data: null,
		failed: false,
	})
	const latest = useRef(input)
	latest.current = input

	useEffect(() => {
		if (!url) {
			setState({ url: null, data: null, failed: false })
			return
		}
		const hit = recsKept.get(url)
		if (hit) {
			setState({ url, data: hit, failed: false })
			return
		}
		const controller = new AbortController()
		const timer = setTimeout(() => {
			fetchRecs(latest.current, controller.signal)
				.then((data) => {
					if (!controller.signal.aborted) setState({ url, data, failed: false })
				})
				.catch((error) => {
					if (controller.signal.aborted) return
					console.error("Start prototype: reading recommendations failed", error)
					setState((was) => ({ url, data: was.data, failed: true }))
				})
		}, wait)
		return () => {
			clearTimeout(timer)
			controller.abort()
		}
	}, [url, wait])

	const current = url !== null && state.url === url
	return {
		titles: url ? (state.data?.titles ?? []) : [],
		loved: url ? (state.data?.loved ?? []) : [],
		loading: url !== null && !current,
		stale: url !== null && !current && !!state.data,
		failed: current && state.failed,
	}
}

/**
 * The site's match percent (50 to 99) of titles for a taste, by `recKey(title)` ("movie:603"): for badges on posters
 * that are on screen already. Titles the catalog has no fingerprint for are left out. Up to 300 titles a call.
 */
export async function matchFor(
	titles: readonly Lovable[],
	loved: readonly Lovable[],
	options: { disliked?: readonly Lovable[]; reasons?: boolean; signal?: AbortSignal } = {},
): Promise<MatchResponse> {
	if (!titles.length || !loved.length) return { match: {}, reasons: {} }
	const response = await fetch("/prototype/start-recs", {
		method: "POST",
		headers: { "content-type": "application/json" },
		signal: options.signal,
		body: JSON.stringify({
			loved: keysOf(loved),
			disliked: keysOf(options.disliked),
			match: keysOf(titles),
			reasons: options.reasons ? 1 : undefined,
		}),
	})
	if (!response.ok) throw new Error(`match ${response.status}`)
	return (await response.json()) as MatchResponse
}

export interface UseMatches {
	/** `match[recKey(title)]`: 50 to 99, or undefined (not read yet, or no fingerprint). */
	match: Record<RecKey, number>
	reasons: Record<RecKey, string[]>
	of: (title: Pick<SparkTitle, "media_type" | "tmdb_id">) => number | null
	loading: boolean
}

/** `matchFor` as a hook: the numbers of the last taste stay until the new ones arrive; no loved titles, no numbers. */
export function useMatches(
	titles: readonly Lovable[],
	loved: readonly Lovable[],
	options: { disliked?: readonly Lovable[]; reasons?: boolean } = {},
): UseMatches {
	const titleKeys = keysOf(titles).join(",")
	const lovedKeys = keysOf(loved).join(",")
	const dislikedKeys = keysOf(options.disliked).join(",")
	const reasons = !!options.reasons
	const [state, setState] = useState<{ id: string; data: MatchResponse }>({ id: "", data: { match: {}, reasons: {} } })
	const id = titleKeys && lovedKeys ? `${lovedKeys}|${dislikedKeys}|${titleKeys}|${reasons}` : ""
	useEffect(() => {
		if (!id) {
			setState({ id: "", data: { match: {}, reasons: {} } })
			return
		}
		const controller = new AbortController()
		const timer = setTimeout(() => {
			matchFor(titleKeys.split(","), lovedKeys.split(","), {
				disliked: dislikedKeys ? dislikedKeys.split(",") : [],
				reasons,
				signal: controller.signal,
			})
				.then((data) => {
					if (!controller.signal.aborted) setState({ id, data })
				})
				.catch((error) => {
					if (!controller.signal.aborted) console.error("Start prototype: reading matches failed", error)
				})
		}, 80)
		return () => {
			clearTimeout(timer)
			controller.abort()
		}
	}, [id, titleKeys, lovedKeys, dislikedKeys, reasons])
	return useMemo(
		() => ({
			match: id ? state.data.match : {},
			reasons: id ? state.data.reasons : {},
			of: (title) => (id ? (state.data.match[recKey(title)] ?? null) : null),
			loading: !!id && state.id !== id,
		}),
		[id, state],
	)
}

export type MatchAt = "under-score" | "top-left" | "bottom-left" | "bottom-right"

/**
 * The site's taste-match pill (ui/title-card/TasteMatchPill: amber, a fingerprint and "84%"; hovering it names the
 * match and the qualities behind it) placed on a poster. Put it inside a `position: relative` box around the poster,
 * or let `<SparkPoster match>` / `<LovePoster match>` do that. `at`: "under-score" (default: under the GoodWatch score
 * at the top right, where a member's cards carry it), "top-left", "bottom-left", "bottom-right".
 */
export function MatchBadge({
	match,
	reasons = [],
	at = "under-score",
}: {
	match: number | null | undefined
	/** Fingerprint keys (a `RecTitle`'s `reasons`): shown as chips on hover. */
	reasons?: string[]
	at?: MatchAt
}): ReactNode {
	if (match === null || match === undefined) return null
	return (
		<span className="sk-match" data-at={at} data-sk-match={match}>
			<span className="sk-match-in">
				<TasteMatchPill match={match} reasons={reasons} />
			</span>
		</span>
	)
}

/**
 * The poster that is the love toggle, whole: a tap anywhere on it rings it amber, pops a heart and lifts it; a second
 * tap takes it back. The small "i" (on hover with a mouse, always on touch) opens the title page. This is today's
 * real toggle (ui/start/spotlight/card-parts `LovedToggle`, the start page's own classes), for any `SparkTitle`.
 * It fills its box's width (2:3). `inert`: it can't be tapped and fades (three are loved already, say).
 */
export function LovePoster({
	title,
	loved,
	onToggle,
	inert = false,
	priority,
	match,
	matchReasons,
	matchAt,
}: {
	title: SparkTitle
	loved: boolean
	onToggle: () => void
	inert?: boolean
	/** For posters on the first screen. */
	priority?: boolean
	/** With a number, the match pill sits on the poster. */
	match?: number | null
	matchReasons?: string[]
	matchAt?: MatchAt
}): ReactNode {
	const card = useMemo(() => quizCard(title), [title])
	return (
		<div className="sk-match-box" data-sk-love={recKey(title)} {...(loved ? { "data-loved": "" } : {})}>
			<LovedToggle card={card} on={loved} full={inert && !loved} onToggle={onToggle} priority={priority} />
			<MatchBadge match={match} reasons={matchReasons} at={matchAt} />
		</div>
	)
}
