// Which uncatalogued tropes have a Browse page, and how many titles of each kind carry them. One grouped read of the
// `trope` table per process per day (about 70k url × kind groups counted by distinct title, under ten seconds), served stale while it refreshes, so
// resolving a slug never scans the table: a crawl over every trope page costs one read, not one per page. SELECT only.
import type { Kind } from "~/domain/browse/address"
import {
	TV_TROPES_MAIN,
	type TropeEntry,
	entryCount,
	isTropeSlug,
	tropeDirectory,
	uncataloguedIndexable,
} from "~/domain/tropes/uncatalogued"
import { query } from "~/utils/crate"

const FRESH_MS = 24 * 60 * 60 * 1000
const RETRY_MS = 60 * 1000

let current: { at: number; map: Map<string, TropeEntry> } | null = null
let loading: Promise<Map<string, TropeEntry>> | null = null
let failedAt = 0

async function read(): Promise<Map<string, TropeEntry>> {
	const rows = await query<{ url: string; media_type: string; n: number }>(
		`SELECT url, media_type, count(DISTINCT media_tmdb_id) AS n FROM trope
		  WHERE url LIKE ? AND media_type IN ('movie', 'show')
		  GROUP BY url, media_type LIMIT 500000`,
		[`${TV_TROPES_MAIN}%`],
		{ timeoutMs: 30_000 },
	)
	return tropeDirectory(rows)
}

function refresh(): Promise<Map<string, TropeEntry>> {
	loading ??= read()
		.then((map) => {
			current = { at: Date.now(), map }
			return map
		})
		.catch((error) => {
			failedAt = Date.now()
			throw error
		})
		.finally(() => {
			loading = null
		})
	return loading
}

/** The directory: the loaded one (refreshed in the background once a day), or the first load. */
async function directory(): Promise<Map<string, TropeEntry>> {
	if (current) {
		if (Date.now() - current.at > FRESH_MS && !loading && Date.now() - failedAt > RETRY_MS)
			refresh().catch(() => {})
		return current.map
	}
	if (!loading && Date.now() - failedAt < RETRY_MS) throw new Error("trope directory unavailable")
	return refresh()
}

/** The uncatalogued trope a slug names, or null. */
export async function resolveTropeSlug(slug: string): Promise<TropeEntry | null> {
	if (!isTropeSlug(slug)) return null
	return (await directory()).get(slug) ?? null
}

/** Uncatalogued tropes whose page for this kind is indexed, with their title counts. */
export async function indexedUncataloguedTropes(
	kind: Kind,
): Promise<{ slug: string; count: number }[]> {
	const out: { slug: string; count: number }[] = []
	for (const [slug, e] of await directory()) {
		const count = entryCount(e, kind)
		if (uncataloguedIndexable(kind, count)) out.push({ slug, count })
	}
	return out
}
