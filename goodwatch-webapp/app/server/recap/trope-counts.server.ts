// The fleet's catalog trope counts (trope-counts.ts) on the shared Valkey, read from Crate by two aggregate statements.
// A local run keeps them in the process only, like the leaderboards snapshot.
import { isDeployed } from "~/server/deployed.server"
import { getRedisCluster } from "~/utils/cache"
import { query } from "~/utils/crate"
import { type CountsStore, type TropeCatalog, tropeCountsCache } from "./trope-counts"

/** Counting every trope of the catalog takes about a minute on production: far past the usual query deadline. */
const COUNT_TIMEOUT_MS = 180_000
/** On a deployed server, startup and every hour check the counts in the background (entry.server.tsx). */
const WARM_DELAY_MS = 60_000
const WARM_EVERY_MS = 60 * 60 * 1000

async function readCatalog(): Promise<TropeCatalog> {
	const tables = await Promise.all(
		(["movie", "show"] as const).map((type) =>
			Promise.all([
				query<{ n: number }>(
					`SELECT count(*) AS n FROM doc."${type}" WHERE array_length(tropes,1)>0`,
					[],
					{
						timeoutMs: COUNT_TIMEOUT_MS,
					},
				),
				query<{ t: string; n: number }>(
					`SELECT t, count(*) AS n FROM (SELECT unnest(tropes) AS t FROM doc."${type}") x GROUP BY t LIMIT 1000000`,
					[],
					{ timeoutMs: COUNT_TIMEOUT_MS },
				),
			]),
		),
	)
	const byTrope: Record<string, number> = {}
	let titles = 0
	for (const [[total], rows] of tables) {
		titles += Number(total?.n ?? 0)
		for (const r of rows) byTrope[r.t] = (byTrope[r.t] ?? 0) + Number(r.n)
	}
	return { titles, byTrope }
}

export const catalogTropeCounts = tropeCountsCache({
	store: () => (isDeployed() ? (getRedisCluster() as unknown as CountsStore | null) : null),
	read: readCatalog,
	report: (error) => console.error("Recap trope counts:", error),
})

const started = Symbol.for("goodwatch.recap.trope-counts")
const flags = globalThis as typeof globalThis & { [started]?: boolean }
export function startTropeCountsWarm() {
	if (flags[started] || !isDeployed()) return
	flags[started] = true
	setTimeout(() => catalogTropeCounts.warm(), WARM_DELAY_MS).unref()
	setInterval(() => catalogTropeCounts.warm(), WARM_EVERY_MS).unref()
}
