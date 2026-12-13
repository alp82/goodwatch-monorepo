// How many catalog titles carry tropes, and how many carry each trope, for the recap's trope card (fun-facts.ts tropeOf).
// Counting every trope takes about a minute on production, so no recap ever waits for it: the counts live in the shared
// Valkey for a day, one process at a time recounts them (a short lock key), stale counts are served while that runs,
// a failed count holds the whole fleet off for a while, and a recap that asks before any counts exist gets none (the
// trope card is skipped and the recap isn't frozen).
// The store and the reader are passed in, so tests use a fake store and never touch Valkey or Crate.

export type TropeCatalog = { titles: number; byTrope: Record<string, number> }
export type TropeCounts = TropeCatalog & { v: 1; at: number }
export interface CountsStore {
	get(key: string): Promise<string | null>
	set(key: string, value: string, ...args: (string | number)[]): Promise<unknown>
	del(key: string): Promise<unknown>
}

export const STORE_KEY = "recap-trope-counts-v1"
export const LOCK_KEY = "recap-trope-counts-v1:lock"
/** Counts are recounted after a day. */
export const FRESH_MS = 24 * 60 * 60 * 1000
/** Stale counts are kept a week past their day, so a quiet night never leaves the fleet with none. */
const STORED_SECONDS = 8 * 24 * 60 * 60
/** Longer than a count may take (its statements have a 3-minute deadline), so a dead process's lock clears itself. */
const LOCK_SECONDS = 5 * 60
/**
 * After a failed count the lock stays this long, so no process in the fleet starts another: a statement past its
 * deadline may still be running in Crate.
 */
export const FAILED_BACKOFF_SECONDS = 15 * 60
/** The least time between two refresh attempts of one process while its counts are missing or stale. */
export const RETRY_MS = 30_000

const parse = (raw: string | null): TropeCounts | null => {
	if (!raw) return null
	try {
		const c = JSON.parse(raw) as TropeCounts
		return c?.v === 1 && typeof c.titles === "number" && c.byTrope ? c : null
	} catch {
		return null
	}
}

export function tropeCountsCache({
	store,
	read,
	now = Date.now,
	report,
}: {
	/** The shared store, or null on a local run (counts then stay in the process). */
	store: () => CountsStore | null
	/** Counts every trope of the catalog. */
	read: () => Promise<TropeCatalog>
	now?: () => number
	report: (error: unknown) => void
}) {
	let memory: TropeCounts | null = null
	let pending: Promise<void> | null = null
	let tried = Number.NEGATIVE_INFINITY
	const fresh = (c: TropeCounts | null) => !!c && now() - c.at < FRESH_MS
	const keep = (c: TropeCounts | null) => {
		if (c && (!memory || c.at > memory.at)) memory = c
	}

	async function shared(client: CountsStore | null) {
		if (!client) return
		try {
			keep(parse(await client.get(STORE_KEY)))
		} catch (error) {
			report(error)
		}
	}

	/** Recounts unless the shared counts are fresh or another process holds the lock. */
	async function recount(client: CountsStore | null) {
		if (fresh(memory)) return
		const token = `${now()}-${Math.random()}`
		if (client && !(await client.set(LOCK_KEY, token, "EX", LOCK_SECONDS, "NX"))) return
		let stored = false
		try {
			const counted: TropeCounts = { v: 1, at: now(), ...(await read()) }
			keep(counted)
			await client?.set(STORE_KEY, JSON.stringify(counted), "EX", STORED_SECONDS)
			stored = true
		} finally {
			if (client && (await client.get(LOCK_KEY).catch(() => null)) === token)
				await (
					stored ? client.del(LOCK_KEY) : client.set(LOCK_KEY, token, "EX", FAILED_BACKOFF_SECONDS)
				).catch(report)
		}
	}

	/** Starts one refresh in the background (rereads the shared counts, recounts if needed), at most once per gap. */
	function refresh() {
		if (pending || now() - tried < RETRY_MS) return pending
		tried = now()
		const client = store()
		pending = (async () => {
			await shared(client)
			// The recount runs on its own: whoever asked has the shared counts, or none, already.
			void recount(client)
				.catch(report)
				.finally(() => {
					pending = null
				})
		})().catch((error) => {
			report(error)
			pending = null
		})
		return pending
	}

	return {
		/**
		 * The counts, or null when the fleet has none yet. Waits at most for one read of the shared store on a process's
		 * first ask, never for a count; stale counts come back at once while they refresh.
		 */
		async counts(): Promise<TropeCounts | null> {
			if (!memory) await refresh()
			else if (!fresh(memory)) void refresh()
			return memory
		},
		/** Reads or recounts in the background: for startup, so the first recap open finds counts. */
		warm() {
			void refresh()
		},
	}
}
