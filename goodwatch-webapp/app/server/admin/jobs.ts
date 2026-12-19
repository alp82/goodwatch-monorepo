// The monitor's report on every scheduled job, cut down to what System lists. Pure, so it is tested on its own.
export interface JobReport {
	path: string
	status: string
	causes?: string[]
	consecutive_failures?: number
	root_count?: number
	latest_job_id?: string | null
	/** The failed run the monitor points at. */
	attention_job_id?: string | null
	last_useful_at?: string | null
	next_due?: string | null
	coverage?: { due_at: string; root_ids: string[] }[]
}
export interface Job {
	path: string
	state: "failing" | "earlier" | "ok" | "unknown"
	/** Failures in a row while it is failing; 0 when the monitor names another cause. */
	failures: number
	/** When it last ran, and when it runs next, in ms. */
	ran: number | null
	next: number | null
	/** Its latest run in Windmill; while it is failing, that is the failed one. */
	run: string | null
}
const time = (iso: string | null | undefined) => {
	const ms = Date.parse(iso ?? "")
	return Number.isFinite(ms) ? ms : null
}

/**
 * The monitor keeps a streak of failures until a run does useful work, so a job that runs fine with nothing to do stays
 * "unhealthy". It is failing here only while its latest run is the failed one.
 */
const failedEarlier = (r: JobReport) =>
	(r.consecutive_failures ?? 0) > 0 &&
	!!r.attention_job_id &&
	!!r.latest_job_id &&
	r.attention_job_id !== r.latest_job_id

/** Failing jobs first, then by name. A job that ran without reporting a result counts as fine. */
export function jobList(reports: JobReport[]): Job[] {
	const order = { failing: 0, earlier: 1, unknown: 2, ok: 3 }
	return reports
		.map((r): Job => {
			const failures = r.consecutive_failures ?? 0
			return {
				path: r.path,
				state:
					r.status === "unhealthy"
						? failedEarlier(r)
							? "earlier"
							: "failing"
						: r.status === "healthy" || ((r.root_count ?? 0) > 0 && !failures)
							? "ok"
							: "unknown",
				failures: failedEarlier(r) ? 0 : failures,
				ran: time(r.coverage?.filter((c) => c.root_ids.length).at(-1)?.due_at),
				next: time(r.next_due),
				run: r.latest_job_id ?? null,
			}
		})
		.sort((a, b) => order[a.state] - order[b.state] || a.path.localeCompare(b.path))
}
