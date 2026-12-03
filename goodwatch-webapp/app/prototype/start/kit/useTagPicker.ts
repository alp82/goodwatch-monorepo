// PROTOTYPE (start page, round 4) - throwaway, never merge.
// The shared tag picker's read (README.md, "Round 4"): for one tag of one spark, every kind's choices and the first
// view in one request, and a search across all kinds (every trope with a page included) that answers while typing.
import { useEffect, useMemo, useState } from "react"
import type { PickerChoice, SparkPartKind, TagPickerResponse } from "./types"

export interface UseTagPicker {
	/** The whole picker for this tag: every kind's choices, `best` (the first view), `kinds` (the tabs), `remove`. */
	data: TagPickerResponse | null
	/** While `q` holds text: the matches, best first (names from the lists at once, then the server's answer). */
	results: PickerChoice[] | null
	/** The first read is on its way. */
	loading: boolean
	/** A search's answer is on its way (`results` already holds the names found in the lists). */
	searching: boolean
	failed: boolean
}

const NOTHING: UseTagPicker = { data: null, results: null, loading: false, searching: false, failed: false }
/** Answers kept for the page's life: opening the same tag again, or typing the same word, shows at once. */
const kept = new Map<string, TagPickerResponse>()
const DEBOUNCE_MS = 110
const RETRY_DEEP_MS = 1600

const said = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/['’`´]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim()

export const pickerUrl = (sparkId: string, slot: number | "add", q = "") =>
	`/prototype/start-tag-choices?view=picker&id=${encodeURIComponent(sparkId)}&slot=${slot}${
		q ? `&q=${encodeURIComponent(q)}` : ""
	}`

async function read(url: string, signal: AbortSignal): Promise<TagPickerResponse> {
	const response = await fetch(url, { signal })
	if (!response.ok && response.status !== 404) throw new Error(`tag picker ${response.status}`)
	return (await response.json()) as TagPickerResponse
}

/** The names in the lists that hold the text, best first: what shows before the server's answer. */
function localMatches(data: TagPickerResponse | null, q: string): PickerChoice[] {
	if (!data || !q) return []
	const scored: { choice: PickerChoice; score: number; at: number }[] = []
	data.choices.forEach((choice, at) => {
		const name = said(choice.part.name)
		const score =
			name === q ? 4 : name.startsWith(q) ? 3 : ` ${name}`.includes(` ${q}`) ? 2 : name.includes(q) ? 1 : 0
		if (score) scored.push({ choice, score, at })
	})
	return scored
		.sort((a, b) => b.score - a.score || a.at - b.at)
		.slice(0, 24)
		.map((x) => x.choice)
}

/**
 * `slot`: the index of the tag in `spark.parts`, "add" for a third tag, or null while the picker is closed (nothing
 * is asked). `q`: the search field's text ("" for the tabs).
 */
export function useTagPicker(sparkId: string | null, slot: number | "add" | null, q = ""): UseTagPicker {
	const wholeUrl = sparkId === null || slot === null ? null : pickerUrl(sparkId, slot)
	const query = said(q)
	const searchUrl = wholeUrl && sparkId !== null && slot !== null && query ? pickerUrl(sparkId, slot, q.trim()) : null
	const [, setTick] = useState(0)
	const [failed, setFailed] = useState<string | null>(null)

	useEffect(() => {
		if (!wholeUrl || kept.has(wholeUrl)) return
		const controller = new AbortController()
		read(wholeUrl, controller.signal)
			.then((data) => {
				if (kept.size > 400) kept.clear()
				kept.set(wholeUrl, data)
				setTick((n) => n + 1)
			})
			.catch((error) => {
				if (controller.signal.aborted) return
				console.error("Start prototype: reading the tag picker failed", error)
				setFailed(wholeUrl)
			})
		return () => controller.abort()
	}, [wholeUrl])

	useEffect(() => {
		if (!searchUrl || kept.get(searchUrl)?.deep) return
		const controller = new AbortController()
		let retry: ReturnType<typeof setTimeout> | undefined
		const ask = (again: boolean) =>
			read(searchUrl, controller.signal)
				.then((data) => {
					kept.set(searchUrl, data)
					setTick((n) => n + 1)
					// The tropes index was still loading: once more, a moment later.
					if (!data.deep && again && data.spark) retry = setTimeout(() => ask(false), RETRY_DEEP_MS)
				})
				.catch((error) => {
					if (!controller.signal.aborted) console.error("Start prototype: the tag search failed", error)
				})
		const timer = setTimeout(() => ask(true), DEBOUNCE_MS)
		return () => {
			clearTimeout(timer)
			clearTimeout(retry)
			controller.abort()
		}
	}, [searchUrl])

	const data = wholeUrl ? (kept.get(wholeUrl) ?? null) : null
	const answer = searchUrl ? (kept.get(searchUrl) ?? null) : null
	const local = useMemo(() => localMatches(data, query), [data, query])
	if (!wholeUrl) return NOTHING
	return {
		data,
		results: query ? (answer?.choices ?? local) : null,
		loading: !data && failed !== wholeUrl,
		searching: !!searchUrl && !answer,
		failed: failed === wholeUrl,
	}
}

/** The picker's tabs: the first view, then the kinds. */
export type PickerTab = "best" | SparkPartKind
export const PICKER_TAB_NAME: Record<PickerTab, string> = {
	best: "Top",
	mood: "Mood",
	trope: "Trope",
	genre: "Genre",
	era: "Era",
	place: "Place",
	theme: "Theme",
	style: "Style",
}

/** What a tab shows, from the picker's data. */
export function choicesOfTab(data: TagPickerResponse | null, tab: PickerTab): PickerChoice[] {
	if (!data) return []
	if (tab !== "best") return data.choices.filter((choice) => choice.part.kind === tab)
	const byId = new Map(data.choices.map((choice) => [choice.sparkId, choice]))
	return data.best.flatMap((id) => byId.get(id) ?? [])
}
