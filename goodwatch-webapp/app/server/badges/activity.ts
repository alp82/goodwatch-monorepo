export interface Change {
	type: string
	id: number
	at: number
	source: string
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
}
export function votes(values: (number | null)[]) {
	const present = values.filter((n): n is number => n != null && n > 0)
	return { maxVotes: present.length ? Math.max(...present) : null, sources: present.length }
}
export const receipt = (r: Change) =>
	JSON.stringify([r.source, r.type, r.id, r.part, r.watch, r.token ?? r.at, r.score])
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
 * Whether an account is among the first 1,000, frozen at launch: listed in the launch cohort, or created before launch
 * while the cohort had room (an account with no activity at launch isn't listed, and the auth store can't be listed).
 */
export function inCohort(cohort: Set<string>, key: string, created: number, launchedAt: number) {
	return cohort.has(key) || (cohort.size < 1000 && created <= launchedAt)
}
