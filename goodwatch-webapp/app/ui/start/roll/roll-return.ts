// What a visit to the start page leaves behind, so that coming back finds it.
//
// - The roll on show (and a member's open tab) belongs to its browser-history entry: opening a title and going back
//   shows the same roll, not a new deal. It is kept in `history.state`, so a fresh visit has none. A reload keeps
//   `history.state` too, but a reload asks for a new roll: the entry's roll is passed over then (`isReload`).
// - The rolls this browser already arrived on are remembered across visits (localStorage), so a visit doesn't start
//   on the same roll twice (roll-model.ts `arrivalRoll`).
// Storage that is missing or throws never breaks the page: nothing is remembered then.
import type { Roll } from "~/domain/start-roll/roll"
import { withArrival } from "./roll-model"

const RETURN_KEY = "goodwatchStartRoll"
const ARRIVALS_KEY = "gw-start-arrivals"

export type RollReturn = { roll: Roll; tab: string | null }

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
	return saved?.version === 1 && isRoll(saved.roll)
		? { roll: saved.roll, tab: typeof saved.tab === "string" ? saved.tab : null }
		: null
}

export function saveRollReturn(value: RollReturn): void {
	try {
		window.history.replaceState(
			{ ...window.history.state, [RETURN_KEY]: { ...value, version: 1 } },
			"",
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
