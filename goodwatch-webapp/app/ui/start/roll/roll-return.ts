// What a visit to the start page leaves behind, so that coming back finds it.
//
// - The roll and its kept tag are in the URL. The history entry also holds the rendered roll and the member's
//   tab, so coming back can show them without asking for the same roll again.
// - The rolls this browser already arrived on are remembered across visits (localStorage), so a visit doesn't start
//   on the same roll twice (roll-model.ts `arrivalRoll`).
// Storage that is missing or throws never breaks the page: nothing is remembered then.
import { isRollSize, parseRollId } from "~/domain/start-roll/roll-id"
import { type Roll, tagTokensOf } from "~/domain/start-roll/roll"
import { withArrival } from "./roll-model.ts"

const RETURN_KEY = "goodwatchStartRoll"
const ARRIVALS_KEY = "gw-start-arrivals"

export type RollReturn = { roll: Roll; tab: string | null }

/** The roll on show and, optionally, the tag kept while rolling. */
export function readRollLocation(search: string): { id: string; keep: string | null } | null {
	const params = new URLSearchParams(search)
	const id = params.get("roll")
	if (!id) return null
	const parsed = parseRollId(id)
	if (!parsed || !isRollSize(parsed.parts.length)) return null
	const keep = params.get("keep")
	const kind = id.split(".")[0]
	return { id, keep: tagTokensOf(id).some((token) => keep === `${kind}.${token}`) ? keep : null }
}

const isRoll = (value: unknown): value is Roll => {
	const roll = value as Roll | null
	return (
		!!roll &&
		typeof roll.id === "string" &&
		typeof roll.label === "string" &&
		Array.isArray(roll.tags) &&
		roll.tags.length >= 2 &&
		roll.tags.length <= 3 &&
		Array.isArray(roll.titles)
	)
}

export function readRollReturn(): RollReturn | null {
	if (typeof window === "undefined") return null
	const saved = window.history.state?.[RETURN_KEY] as
		| (RollReturn & { version?: number })
		| undefined
	const requested = readRollLocation(window.location.search)
	return saved?.version === 1 &&
		isRoll(saved.roll) &&
		(!requested || requested.id === saved.roll.id)
		? { roll: saved.roll, tab: typeof saved.tab === "string" ? saved.tab : null }
		: null
}

export function saveRollReturn(value: RollReturn, keep: string | null): void {
	try {
		const url = new URL(window.location.href)
		url.searchParams.set("roll", value.roll.id)
		if (keep) url.searchParams.set("keep", keep)
		else url.searchParams.delete("keep")
		window.history.replaceState(
			{ ...window.history.state, [RETURN_KEY]: { ...value, version: 1 } },
			"",
			url,
		)
	} catch {
		// Navigation still works when the browser can't keep the entry's state.
	}
}

/** The page's document was reloaded (not opened anew, not reached by Back or Forward). */
export function isReload(): boolean {
	try {
		const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[]
		return entry?.type === "reload"
	} catch {
		return false
	}
}

export function readArrivals(): string[] {
	try {
		const list: unknown = JSON.parse(window.localStorage.getItem(ARRIVALS_KEY) ?? "[]")
		return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : []
	} catch {
		return []
	}
}

export function noteArrival(id: string): void {
	try {
		window.localStorage.setItem(ARRIVALS_KEY, JSON.stringify(withArrival(readArrivals(), id)))
	} catch {
		// A private window without storage: every visit starts on the server's roll.
	}
}
