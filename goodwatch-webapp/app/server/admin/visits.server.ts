// Visits to the site, from our own Rybbit. RYBBIT_READ_KEY is an account key with read access only, apart from the key
// that sends events.
import { nativeFetch } from "~/server/native-fetch.server"
import { RYBBIT_API, RYBBIT_SITE } from "~/telemetry/rybbit"
import { fresh, orNull } from "./kept"
import { SERIES_DAYS } from "./member-days"
import { type RybbitDay, type Visits, visitSeries } from "./visits"

const date = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10)

async function read<T>(path: string, params: Record<string, string>): Promise<T> {
	const response = await nativeFetch(
		`${RYBBIT_API}/sites/${RYBBIT_SITE}/${path}?${new URLSearchParams(params)}`,
		{
			headers: { Authorization: `Bearer ${process.env.RYBBIT_READ_KEY}` },
			signal: AbortSignal.timeout(8000),
		},
	)
	if (!response.ok) throw new Error(`Rybbit answered ${response.status} for ${path}`)
	return (await response.json()) as T
}

export interface SiteVisits extends Visits {
	/** Where visits in the range came from, most first. */
	sources: [string, number][]
}
const range = (today: number, length: number) => ({
	start_date: date(today - length + 1),
	end_date: date(today),
	time_zone: "Europe/Berlin",
})
/** Undefined without a key on this server; null when Rybbit couldn't be read. */
export async function siteVisits(
	today: number,
	days: number,
): Promise<SiteVisits | null | undefined> {
	if (!process.env.RYBBIT_READ_KEY) return undefined
	try {
		const [series, sources] = await Promise.all([
			fresh(`days:${today}`, () =>
				read<{ data: RybbitDay[] }>("overview/time-series", {
					bucket: "day",
					...range(today, SERIES_DAYS),
				}),
			),
			fresh(`sources:${today}:${days}`, () =>
				read<{ data: { data: { value: string; count: number }[] } }>("metric", {
					parameter: "referrer",
					limit: "10",
					...range(today, days),
				}),
			),
		])
		return {
			...visitSeries(series.data, today),
			sources: sources.data.data
				.filter((r) => r.value)
				.map((r): [string, number] => [r.value, r.count]),
		}
	} catch (error) {
		console.error("Admin: Rybbit couldn't be read:", error)
		return null
	}
}

/** The most opened pages in the range: how many visitors each had. Undefined and null as above. */
export async function topPages(
	today: number,
	days: number,
): Promise<[string, number][] | null | undefined> {
	if (!process.env.RYBBIT_READ_KEY) return undefined
	return orNull(`pages:${today}:${days}`, async () => {
		const pages = await read<{ data: { data: { value: string; count: number }[] } }>("metric", {
			parameter: "pathname",
			limit: "15",
			...range(today, days),
		})
		return pages.data.data.map((r): [string, number] => [r.value, r.count])
	})
}
