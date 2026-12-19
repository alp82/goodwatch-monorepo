// Rybbit's answers turned into what Daily activity shows. Pure, so it is tested without the network.

export interface Visits {
	visitors: number[]
	visits: number[]
	views: number[]
}
export interface RybbitDay {
	/** "2026-12-13 00:00:00", a Berlin day. */
	time: string
	users: number
	sessions: number
	pageviews: number
}

/** One value a day, the last one today, from the first day Rybbit counted anyone. */
export function visitSeries(rows: RybbitDay[], today: number): Visits {
	const byDay = new Map(rows.map((r) => [Date.parse(r.time.slice(0, 10)) / 86_400_000, r]))
	const first = Math.min(...[...byDay].filter(([, r]) => r.users > 0).map(([day]) => day))
	const days = Number.isFinite(first)
		? Array.from({ length: Math.max(0, today - first + 1) }, (_, i) => first + i)
		: []
	const values = (key: "users" | "sessions" | "pageviews") =>
		days.map((day) => byDay.get(day)?.[key] ?? 0)
	return { visitors: values("users"), visits: values("sessions"), views: values("pageviews") }
}
