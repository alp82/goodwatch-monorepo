import { gauge, counter } from "./metrics/registry.server.ts"
import { filterAdmission } from "./filter-admission.server.ts"
const outcomes = counter(
	"goodwatch_filter_result_total",
	"Filter data cache outcomes.",
	["result"],
	8,
)
const busy = () =>
	new Response("Filters busy", {
		status: 503,
		headers: { "Retry-After": "2", "Cache-Control": "private, no-store", "X-Remix-Catch": "yes" },
	})
/** Bounded public data, never HTML or member results. No external cache dependency. */
export function createPublicFilterCache(
	options: {
		now?: () => number
		maxBytes?: number
		maxEntries?: number
		admit?: () => (() => void) | null
		waitMs?: number
		maxWaiters?: number
	} = {},
) {
	const now = options.now ?? Date.now
	async function cold<T>(compute: () => Promise<T>): Promise<T> {
		const release = (options.admit ?? filterAdmission.enter)()
		if (!release) throw busy()
		try {
			return await compute()
		} finally {
			release()
		}
	}
	const entries = new Map<string, { value: unknown; bytes: number; at: number }>()
	type Listener = (result: { value: unknown } | { error: unknown }) => void
	const flights = new Map<string, Set<Listener>>()
	function join<T>(listeners: Set<Listener>, signal?: AbortSignal): Promise<T> {
		if (signal?.aborted) {
			outcomes.inc(["aborted"])
			return Promise.reject(signal.reason)
		}
		if (listeners.size >= (options.maxWaiters ?? 64)) {
			outcomes.inc(["busy"])
			return Promise.reject(busy())
		}
		return new Promise<T>((resolve, reject) => {
			const finish: Listener = (result) => {
				clearTimeout(timer)
				listeners.delete(finish)
				signal?.removeEventListener("abort", aborted)
				if ("error" in result) reject(result.error)
				else resolve(result.value as T)
			}
			const aborted = () => {
				outcomes.inc(["aborted"])
				finish({ error: signal?.reason })
			}
			const timer = setTimeout(() => {
				outcomes.inc(["timeout"])
				finish({ error: busy() })
			}, options.waitMs ?? 2000)
			listeners.add(finish)
			signal?.addEventListener("abort", aborted, { once: true })
		})
	}
	let bytes = 0
	function remove(key: string) {
		const entry = entries.get(key)
		if (entry) bytes -= entry.bytes
		entries.delete(key)
	}
	return {
		async run<T>(key: string | null, compute: () => Promise<T>, signal?: AbortSignal): Promise<T> {
			if (signal?.aborted) throw signal.reason
			if (key === null || process.env.FILTER_RESULT_CACHE === "off") {
				outcomes.inc(["private"])
				return cold(compute)
			}
			const entry = entries.get(key)
			if (entry && now() - entry.at < 60_000) {
				outcomes.inc(["hit"])
				entries.delete(key)
				entries.set(key, entry)
				return entry.value as T
			}
			const existing = flights.get(key)
			if (existing) {
				if (entry && now() - entry.at < 300_000) {
					outcomes.inc(["stale"])
					return entry.value as T
				}
				outcomes.inc(["coalesced"])
				return join<T>(existing, signal)
			}
			if (flights.size >= 4) {
				if (entry && now() - entry.at < 300_000) {
					outcomes.inc(["stale"])
					return entry.value as T
				}
				outcomes.inc(["busy"])
				throw busy()
			}
			outcomes.inc(["miss"])
			const listeners = new Set<Listener>()
			flights.set(key, listeners)
			const pending = Promise.resolve()
				.then(() => cold(compute))
				.then((value) => {
					const encoded = JSON.stringify(value)
					const size = encoded === undefined ? 0 : Buffer.byteLength(encoded)
					if (value != null && !(value instanceof Response) && size <= 1_000_000) {
						remove(key)
						entries.set(key, { value, bytes: size, at: now() })
						bytes += size
						while (
							entries.size > (options.maxEntries ?? 128) ||
							bytes > (options.maxBytes ?? 16_000_000)
						)
							remove(entries.keys().next().value!)
					}
					return value
				})
				.finally(() => flights.delete(key))
			// One dispatcher per flight: timed-out/aborted waiters detach rather than accumulating promise reactions.
			void pending.then(
				(value) => {
					for (const listener of [...listeners]) listener({ value })
				},
				(error) => {
					for (const listener of [...listeners]) listener({ error })
				},
			)
			if (entry && now() - entry.at < 300_000) {
				outcomes.inc(["stale"])
				void pending.catch(() => {})
				return entry.value as T
			}
			return join<T>(listeners, signal)
		},
		stats: () => ({
			entries: entries.size,
			bytes,
			flights: flights.size,
			waiters: [...flights.values()].reduce((sum, listeners) => sum + listeners.size, 0),
		}),
	}
}
export const publicFilterCache = createPublicFilterCache()

gauge(
	"goodwatch_filter_cache",
	"Bounded filter cache storage and outstanding work, sum across instances.",
	["kind"],
	() =>
		Object.entries(publicFilterCache.stats()).map(([kind, value]) => ({ labels: [kind], value })),
	4,
)
