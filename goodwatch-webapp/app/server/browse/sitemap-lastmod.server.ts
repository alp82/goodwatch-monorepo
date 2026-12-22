// The Browse sitemap's <lastmod>s: each page's print (what it shows, see BrowseUrl.print) is hashed, and the day its
// hash last changed is kept in Valkey, in one hash of "<hash> <day>" per path. The key has no expiry, so the cache's
// eviction (volatile-lfu) never drops it, and the nodes keep it across restarts (appendonly). A path keeps its day while
// its hash stays; a new or changed hash gets the build's UTC day. Should the key ever be lost, every page is dated with
// the next build's day once: later, never earlier, than the truth. docs/sitemap.md, section Dates.
import { createHash } from "node:crypto"
import { lastmodsOf } from "~/domain/browse/sitemap"
import { getRedisCluster, withRedisDeadline } from "~/utils/cache"

export const BROWSE_LASTMOD_KEY = "sitemap:browse-lastmod:v1"
// The last complete Browse sitemap, for a new process to answer while it builds its own (sitemap.server). It expires
// after a week, so the cache may evict it; a process without it builds as before. v3 since the Browse sitemap shrank to
// the indexes and moods (2026-12-22): a process still on the old list can't hand it back to the new ones.
export const BROWSE_XML_KEY = "sitemap:browse-xml:v3"
// The list before it shrank: the first v3 build weighs a mood it held down to KEEP_LISTED_TITLES. It expires within a
// week of the last process that stored it.
export const PREVIOUS_BROWSE_XML_KEY = "sitemap:browse-xml:v2"
const XML_TTL_SECONDS = 7 * 24 * 3600
// Fields written per HSET, so no command carries thousands of them.
const BATCH = 500

type Store = {
	hgetall(key: string): Promise<Record<string, string>>
	hset(key: string, values: Record<string, string>): Promise<unknown>
}

const hashOf = (print: string) => createHash("sha256").update(print).digest("hex").slice(0, 32)

const today = () => new Date().toISOString().slice(0, 10)

/**
 * Each listed path's lastmod. A path without a print gets none. `save` false reads the stored days but writes nothing. Throws when Valkey can't be read or
 * written: the caller serves the sitemap undated then, and builds it again on the next request.
 */
export async function browseLastmods(
	paths: string[],
	prints: ReadonlyMap<string, string>,
	save = true,
	store: Store | null = getRedisCluster() as unknown as Store | null,
	day = today(),
): Promise<Map<string, string>> {
	if (!store) throw new Error("Valkey is not connected")
	const hashes = new Map<string, string>()
	for (const path of paths) {
		const print = prints.get(path)
		if (print !== undefined) hashes.set(path, hashOf(print))
	}
	const stored = await withRedisDeadline(store.hgetall(BROWSE_LASTMOD_KEY))
	const { dates, set } = lastmodsOf(hashes, stored ?? {}, day)
	const entries = save ? Object.entries(set) : []
	for (let i = 0; i < entries.length; i += BATCH)
		await withRedisDeadline(
			store.hset(BROWSE_LASTMOD_KEY, Object.fromEntries(entries.slice(i, i + BATCH))),
		)
	return dates
}

type XmlStore = {
	get(key: string): Promise<string | null>
	set(key: string, value: string, mode: "EX", seconds: number): Promise<unknown>
}

const xmlStore = () => getRedisCluster() as unknown as XmlStore | null

/** The last complete Browse sitemap any instance stored (under `key`), or null. */
export async function readSharedSitemap(
	store: XmlStore | null = xmlStore(),
	key = BROWSE_XML_KEY,
): Promise<string | null> {
	if (!store) return null
	return withRedisDeadline(store.get(key))
}

/** Stores a complete Browse sitemap for the next new process. */
export async function storeSharedSitemap(
	xml: string,
	store: XmlStore | null = xmlStore(),
): Promise<void> {
	if (store) await withRedisDeadline(store.set(BROWSE_XML_KEY, xml, "EX", XML_TTL_SECONDS))
}
