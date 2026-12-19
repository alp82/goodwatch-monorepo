// Visits to the site, from our own Rybbit. RYBBIT_READ_KEY is an account key with read access only, apart from the key
// that sends events. Kept in this process for five minutes, since only the owner asks.
import { nativeFetch } from "~/server/native-fetch.server"
import { RYBBIT_API, RYBBIT_SITE } from "~/telemetry/rybbit"
import { SERIES_DAYS } from "./member-days"
import { type RybbitDay, type Visits, visitSeries } from "./visits"

const FRESH_MS = 5 * 60_000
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

const kept = new Map<string, { at: number; value: Promise<unknown> }>()
function fresh<T>(key: string, load: () => Promise<T>): Promise<T> {
	const now = Date.now()
	for (const [old, entry] of kept) if (now - entry.at >= FRESH_MS) kept.delete(old)
	const hit = kept.get(key)
	if (hit) return hit.value as Promise<T>
	const value = load()
	kept.set(key, { at: now, value })
	value.catch(() => kept.delete(key))
	return value
}

export interface SiteVisits extends Visits {
	/** Where visits in the range came from, most first. */
	sources: [string, number][]
}
/** Undefined without a key on this server; null when Rybbit couldn't be read. */
export async function siteVisits(
	today: number,
	days: number,
): Promise<SiteVisits | null | undefined> {
	if (!process.env.RYBBIT_READ_KEY) return undefined
	const range = (length: number) => ({
		start_date: date(today - length + 1),
		end_date: date(today),
		time_zone: "Europe/Berlin",
	})
	try {
		const [series, sources] = await Promise.all([
			fresh(`days:${today}`, () =>
				read<{ data: RybbitDay[] }>("overview/time-series", {
					bucket: "day",
					...range(SERIES_DAYS),
				}),
			),
			fresh(`sources:${today}:${days}`, () =>
				read<{ data: { data: { value: string; count: number }[] } }>("metric", {
					parameter: "referrer",
					limit: "10",
					...range(days),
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
