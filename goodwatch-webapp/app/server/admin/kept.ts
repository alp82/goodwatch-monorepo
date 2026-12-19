// Answers the admin pages read, kept in this process for five minutes, since only the owner asks.
const FRESH_MS = 5 * 60_000
const kept = new Map<string, { at: number; value: Promise<unknown> }>()

export function fresh<T>(key: string, load: () => Promise<T>): Promise<T> {
	const now = Date.now()
	for (const [old, entry] of kept) if (now - entry.at >= FRESH_MS) kept.delete(old)
	const hit = kept.get(key)
	if (hit) return hit.value as Promise<T>
	const value = load()
	kept.set(key, { at: now, value })
	value.catch(() => kept.delete(key))
	return value
}
/** Kept as above, and null when it couldn't be read, so one failed read never takes its page down. */
export const orNull = <T>(key: string, load: () => Promise<T>): Promise<T | null> =>
	fresh(key, load).catch((error) => {
		console.error(`Admin: ${key} couldn't be read:`, error)
		return null
	})
