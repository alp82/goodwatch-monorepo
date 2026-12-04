const busy = () =>
	new Response("Filters busy", {
		status: 503,
		headers: { "Retry-After": "2", "Cache-Control": "private, no-store", "X-Remix-Catch": "yes" },
	})
import { filterAdmission } from "./filter-admission.server.ts"
/** Bounded public data, never HTML or member results. No external cache dependency. */
export function createPublicFilterCache(
	options: {
		now?: () => number
		maxBytes?: number
		maxEntries?: number
		admit?: () => (() => void) | null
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
	const flights = new Map<string, Promise<unknown>>()
	let bytes = 0
	function remove(key: string) {
		const entry = entries.get(key)
		if (entry) bytes -= entry.bytes
		entries.delete(key)
	}
	return {
		async run<T>(key: string | null, compute: () => Promise<T>): Promise<T> {
			if (key === null || process.env.FILTER_RESULT_CACHE === "off") return cold(compute)
			const entry = entries.get(key)
			if (entry && now() - entry.at < 60_000) {
				entries.delete(key)
				entries.set(key, entry)
				return entry.value as T
			}
			const existing = flights.get(key)
			if (existing) {
				if (entry && now() - entry.at < 300_000) return entry.value as T
				return existing as Promise<T>
			}
			if (flights.size >= 4) {
				if (entry && now() - entry.at < 300_000) return entry.value as T
				throw busy()
			}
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
			flights.set(key, pending)
			if (entry && now() - entry.at < 300_000) {
				void pending.catch(() => {})
				return entry.value as T
			}
			return pending
		},
		stats: () => ({ entries: entries.size, bytes, flights: flights.size }),
	}
}
export const publicFilterCache = createPublicFilterCache()
