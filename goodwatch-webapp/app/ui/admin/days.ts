import { IMPORT_SOURCE_NAMES } from "../../domain/imports.ts"

// Day numbers (days since 1970) as the admin pages write them, and ranges cut from a series that ends today.
const DAY_MS = 86_400_000
const format = (options: Intl.DateTimeFormatOptions) => {
	const f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options })
	return (day: number) => f.format(day * DAY_MS)
}
export const shortDay = format({ month: "short", day: "numeric" })
export const longDay = format({ weekday: "long", month: "long", day: "numeric", year: "numeric" })
const clockFormat = new Intl.DateTimeFormat("en-US", {
	timeZone: "Europe/Berlin",
	month: "short",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
})
/** A moment in Berlin time: "Dec 19, 14:10". */
export const clock = (ms: number) => clockFormat.format(ms)
const IMPORTS: Record<string, string> = {
	...IMPORT_SOURCE_NAMES,
	imdb: "IMDb",
	imdb_list: "IMDb list",
}
export const importName = (source: string) => IMPORTS[source] ?? source
const monthOf = format({ month: "short", year: "numeric" })
export const ago = (day: number, today: number) => {
	const days = today - day
	return days <= 0
		? "Today"
		: days === 1
			? "Yesterday"
			: days < 45
				? `${days} days ago`
				: monthOf(day)
}

export const RANGES = [
	{ days: 7, label: "7 days" },
	{ days: 30, label: "30 days" },
	{ days: 90, label: "90 days" },
	{ days: 365, label: "Year" },
] as const
export const rangeOf = (params: URLSearchParams) =>
	RANGES.find((r) => r.days === Number(params.get("days")))?.days ?? 30

export const count = (n: number) =>
	n < 100 && !Number.isInteger(n) ? n.toFixed(1) : Math.round(n).toLocaleString("en-US")
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
/** A series' total over the range, and the percent change from the range before (null without one). */
export function change(series: number[], days: number) {
	const now = sum(series.slice(-days))
	const earlier = series.slice(-2 * days, -days)
	const before = sum(earlier)
	return {
		now,
		percent: earlier.length < days || !before ? null : Math.round(((now - before) / before) * 100),
	}
}
const KIND: Record<string, [string, string]> = {
	ratings: ["rating", "ratings"],
	watches: ["watch", "watches"],
	want: ["Want to See", "Want to See"],
	favorites: ["favorite", "favorites"],
	skips: ["skip", "skips"],
}
/** "3 ratings, 1 watch". */
export const savedText = (saved: Partial<Record<string, number>>) =>
	Object.entries(KIND)
		.filter(([key]) => saved[key])
		.map(([key, [one, many]]) => `${count(saved[key] ?? 0)} ${saved[key] === 1 ? one : many}`)
		.join(", ")
