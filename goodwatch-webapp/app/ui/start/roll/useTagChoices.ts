// What one tag of a roll can become (route api.start.tag-choices.ts): every kind's choices and the first view in one
// request, and a search across all kinds (every trope with a page included) that answers while typing. Only choices
// that make a real roll with the tags that stay are ever offered.
import { useEffect, useMemo, useState } from "react"
import type { RollTagKind, TagChoice, TagChoicesResponse } from "~/domain/start-roll/roll"

export interface TagChoices {
	/** The whole menu for this tag: every kind's choices, `best` (the first view), `kinds` (the tabs), `remove`. */
	data: TagChoicesResponse | null
	/** While `q` holds text: the matches, best first (names from the lists at once, then the server's answer). */
	results: TagChoice[] | null
	/** The first read is on its way. */
	loading: boolean
	/** A search's answer is on its way (`results` already holds the names found in the lists). */
	searching: boolean
	failed: boolean
}

const NOTHING: TagChoices = {
	data: null,
	results: null,
	loading: false,
	searching: false,
	failed: false,
}
/** Answers kept for the page's life: opening the same tag again, or typing the same word, shows at once. */
const kept = new Map<string, TagChoicesResponse>()
const KEPT_MOST = 400
const DEBOUNCE_MS = 110
/** A search that answered before the tropes' index had loaded is asked once more after this long. */
const RETRY_DEEP_MS = 1600
/** The most matches a search shows. */
const MATCHES_MOST = 24

/** A name as a search compares it: without accents, case and punctuation. */
export const plainName = (text: string) =>
	text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/['’`´]/g, "")
		.replace(/[^a-z0-9]+/g, " ")
		.trim()

const choicesUrl = (rollId: string, slot: number | "add", q = "") =>
	`/api/start/tag-choices?id=${encodeURIComponent(rollId)}&slot=${slot}${q ? `&q=${encodeURIComponent(q)}` : ""}`

async function read(url: string, signal: AbortSignal): Promise<TagChoicesResponse> {
	const response = await fetch(url, { signal })
	if (!response.ok && response.status !== 404) throw new Error(`tag choices ${response.status}`)
	return (await response.json()) as TagChoicesResponse
}

/** The names in the loaded lists that hold the text, best first: what shows before the server's answer. */
export function localMatches(
	data: Pick<TagChoicesResponse, "choices"> | null,
	q: string,
): TagChoice[] {
	if (!data || !q) return []
	const scored: { choice: TagChoice; score: number; at: number }[] = []
	data.choices.forEach((choice, at) => {
		const name = plainName(choice.tag.name)
		const score =
			name === q
				? 4
				: name.startsWith(q)
					? 3
					: ` ${name}`.includes(` ${q}`)
						? 2
						: name.includes(q)
							? 1
							: 0
		if (score) scored.push({ choice, score, at })
	})
	return scored
		.sort((a, b) => b.score - a.score || a.at - b.at)
		.slice(0, MATCHES_MOST)
		.map((found) => found.choice)
}

/**
 * `slot`: the index of the tag in the roll's tags, "add" for a third tag, or null while the menu is closed (nothing
 * is asked). `q`: the search field's text ("" for the tabs).
 */
export function useTagChoices(
	rollId: string | null,
	slot: number | "add" | null,
	q = "",
): TagChoices {
	const wholeUrl = rollId === null || slot === null ? null : choicesUrl(rollId, slot)
	const query = plainName(q)
	const searchUrl =
		wholeUrl && rollId !== null && slot !== null && query
			? choicesUrl(rollId, slot, q.trim())
			: null
	const [, setTick] = useState(0)
	const [failed, setFailed] = useState<string | null>(null)

	useEffect(() => {
		if (!wholeUrl || kept.has(wholeUrl)) return
		const controller = new AbortController()
		read(wholeUrl, controller.signal)
			.then((data) => {
				if (kept.size > KEPT_MOST) kept.clear()
				kept.set(wholeUrl, data)
				setTick((n) => n + 1)
			})
			.catch((error) => {
				if (controller.signal.aborted) return
				console.error("Start page: reading a tag's choices failed", error)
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
					if (!data.deep && again && data.roll) retry = setTimeout(() => ask(false), RETRY_DEEP_MS)
				})
				.catch((error) => {
					if (!controller.signal.aborted) console.error("Start page: the tag search failed", error)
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

/** The menu's tabs: the first view, then the kinds. */
export type MenuTab = "best" | RollTagKind
export const MENU_TAB_NAME: Record<MenuTab, string> = {
	best: "Top",
	mood: "Mood",
	trope: "Trope",
	genre: "Genre",
	era: "Era",
	place: "Place",
	theme: "Theme",
	style: "Style",
}

/** What a tab shows, from the menu's data. */
export function choicesOfTab(
	data: Pick<TagChoicesResponse, "choices" | "best"> | null,
	tab: MenuTab,
): TagChoice[] {
	if (!data) return []
	if (tab !== "best") return data.choices.filter((choice) => choice.tag.kind === tab)
	const byId = new Map(data.choices.map((choice) => [choice.rollId, choice]))
	return data.best.flatMap((id) => byId.get(id) ?? [])
}
