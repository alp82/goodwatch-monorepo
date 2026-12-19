// The monitor's report on every scheduled job, cut down to what System lists. Pure, so it is tested on its own.
export interface JobReport {
	path: string
	status: string
	causes?: string[]
	consecutive_failures?: number
	root_count?: number
	last_useful_at?: string | null
	next_due?: string | null
	coverage?: { due_at: string; root_ids: string[] }[]
}
export interface Job {
	path: string
	state: "failing" | "ok" | "unknown"
	/** Failures in a row; 0 when the monitor names another cause. */
	failures: number
	/** When it last ran, and when it runs next, in ms. */
	ran: number | null
	next: number | null
}
const time = (iso: string | null | undefined) => {
	const ms = Date.parse(iso ?? "")
	return Number.isFinite(ms) ? ms : null
}

/** Failing jobs first, then by name. A job that ran without reporting a result counts as fine. */
export function jobList(reports: JobReport[]): Job[] {
	const order = { failing: 0, unknown: 1, ok: 2 }
	return reports
		.map((r): Job => {
			const failures = r.consecutive_failures ?? 0
			return {
				path: r.path,
				state:
					r.status === "unhealthy"
						? "failing"
						: r.status === "healthy" || ((r.root_count ?? 0) > 0 && !failures)
							? "ok"
							: "unknown",
				failures,
				ran: time(r.coverage?.filter((c) => c.root_ids.length).at(-1)?.due_at),
				next: time(r.next_due),
			}
		})
		.sort((a, b) => order[a.state] - order[b.state] || a.path.localeCompare(b.path))
}
