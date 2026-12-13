import type { Selection } from "../../domain/badge-selection.ts"
/** A YepWatch decision as one seat saw it. Lives here so the journal never imports the room service. */
export type RoomEvidence = {
	host: string
	self: string
	dice: boolean
	seats: { id: string; member?: string; vote: "yep" | "implied" | "pass" | null }[]
}
export interface Change {
	type: string
	id: number
	at: number
	source: string
	surface?: string
	app?: string
	delivered?: string[]
	score?: number | null
	previous?: number | null
	part?: string
	watch?: string
	watchedAt?: number | null
	precision?: string
	pass?: number
	episode?: number | null
	season?: number | null
	imported?: boolean
	token?: string
	kind?: "mark" | "transition" | "open" | "feature" | "fix" | "call"
	gem?: boolean
	room?: RoomEvidence
	fix?: string
	zone?: string
	country?: string
	priorCountry?: string
	services?: number[]
	priorServices?: number[]
	list?: string
	theme?: string
	design?: string
	selection?: Selection
	firstWatch?: boolean
	added?: boolean
	wishedAt?: number
	transition?: {
		from: string
		to: string
		rule: string | null
		aired: number
		lastSeason: number
		bySeason?: Record<number, number>
		waiting: boolean
		started: boolean
	}
}
export function votes(values: (number | null)[]) {
	const present = values.filter((n): n is number => n != null && n > 0)
	return { maxVotes: present.length ? Math.max(...present) : null, sources: present.length }
}
export const receipt = (r: Change) =>
	JSON.stringify([
		r.source,
		r.type,
		r.id,
		r.part,
		r.watch,
		r.source === "history-press" ? [r.token, r.at] : (r.token ?? r.at),
		r.score,
		...(r.kind ? [r.kind, r.added] : []),
	])
const minuteOf = (at: number) => Math.floor(at / 60000)
/** Bulk is known only once a minute closes, so no step is released while a pending write sits in the open minute. */
export const minuteStillOpen = (pending: number[], now: number) =>
	pending.some((at) => minuteOf(at) >= minuteOf(now))
/** Run a member's count just after the minute of their latest write has closed. */
export const untilMinuteCloses = (now: number) => 60000 - (now % 60000) + 1500
export function bulkMinutes(rows: { id: string; at: number; score?: number | null }[]) {
	const minutes = new Map<number, Set<string>>()
	for (const row of rows) {
		if (!row.score) continue
		const minute = Math.floor(row.at / 60000)
		const ids = minutes.get(minute) ?? new Set<string>()
		ids.add(row.id)
		minutes.set(minute, ids)
	}
	return new Set([...minutes].filter(([, ids]) => ids.size >= 60).map(([m]) => m))
}

/** Apply to the complete minute before releasing any public events. Include score-owned watches. */
export function classify(rows: Change[]) {
	rows = rows.map((r) =>
		["library_batch", "mcp_batch", "bulk", "import"].includes(r.source)
			? { ...r, imported: true }
			: r,
	)
	const bulk = bulkMinutes(
		rows
			.filter((r) => !r.watch && !r.imported && r.source !== "undo")
			.map((r) => ({ id: receipt(r), at: r.at, score: r.score })),
	)
	return rows.map((r) => ({
		...r,
		quiet: !!r.imported || r.source === "undo" || bulk.has(Math.floor(r.at / 60000)),
	}))
}
/**
 * The first 1,000 accounts, frozen at launch as a creation cutoff: the 1,000th listed account's creation time, or the
 * launch itself when fewer are listed (an account with no activity isn't listed, and the auth store can't be listed).
 */
export function cohortCutoff(accounts: { createdAt: Date | string }[], launchedAt: number) {
	const sorted = accounts.map((a) => +new Date(a.createdAt)).sort((x, y) => x - y)
	return sorted.length >= 1000 ? sorted[999] : launchedAt
}
export const inCohort = (created: number, cutoff: number) => created <= cutoff
/** How long the page waits after a score before asking for new steps: until the write's minute has closed and the
 * count has run. */
export const momentCheckIn = (now: number) => untilMinuteCloses(now) + 2500
