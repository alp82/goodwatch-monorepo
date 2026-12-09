import { mapInSlices, timeSlice } from "../time-slice.ts"
import { type TropePageReferences, mainTropeUrl, tropePageUrl } from "./trope-pages.ts"
import {
	type TropeLength,
	type TropePool,
	type TropeTitle,
	buildTropePool,
	defining,
	leastTitles,
} from "./tropes-model.ts"

/** Main originals may resolve to an approved page; other approved routes require known self-identity. */
function associationPage(url: string | null, resolved: TropePageReferences) {
	const reference = tropePageUrl(url)
	if (!reference) return null
	const entry = resolved[reference]
	const target = tropePageUrl(entry?.url)
	if (mainTropeUrl(reference))
		return {
			reference,
			url: target ?? reference,
			title: target ? entry?.title : null,
		}
	return target === reference ? { reference, url: target, title: entry?.title } : null
}

/** Shared by pool construction and excerpt authorization. Unapproved routes keep their contextual identity. */
export function tropeTarget(name: string, url: string | null, resolved: TropePageReferences = {}) {
	return associationPage(url, resolved)?.url ?? `label:${JSON.stringify([name, url ?? ""])}`
}

/**
 * tropeTarget for one resolution map, with each URL's page looked up once. A build over millions of associations
 * repeats a few tens of thousands of URLs, and each uncached lookup parses the URL several times.
 */
export function memoizedTropeTarget(resolved: TropePageReferences = {}) {
	const pages = new Map<string, string | null>()
	return (name: string, url: string | null) => {
		if (url) {
			let page = pages.get(url)
			if (page === undefined) {
				page = associationPage(url, resolved)?.url ?? null
				pages.set(url, page)
			}
			if (page !== null) return page
		}
		return `label:${JSON.stringify([name, url ?? ""])}`
	}
}

/** Group associations before applying the title-count threshold. A title contributes once to each target. */
export async function buildUriTropePool(
	titles: TropeTitle[],
	associations: TropeLength[],
	resolved: TropePageReferences,
): Promise<TropePool> {
	const slice = timeSlice()
	const pages = new Map<string, ReturnType<typeof associationPage>>()
	const byTitle = new Map(
		titles.map((t) => [
			t.title.key,
			new Map<string, { length: number; labels: Set<string>; references: Set<string> }>(),
		]),
	)
	const names: Record<string, string> = {}
	const labels = new Map<string, Set<string>>()
	const references = new Map<string, Set<string>>()
	function add(key: string, name: string, url: string | null, length: number | null) {
		const entries = byTitle.get(key)
		if (!entries || !name) return
		let page = url ? pages.get(url) : null
		if (url && page === undefined) {
			page = associationPage(url, resolved)
			pages.set(url, page)
		}
		const id = page?.url ?? `label:${JSON.stringify([name, url ?? ""])}`
		const entry = entries.get(id) ?? {
			length: 0,
			labels: new Set<string>(),
			references: new Set<string>(),
		}
		entry.length = Math.max(entry.length, Number(length) || 0)
		entry.labels.add(name)
		if (url) entry.references.add(url)
		entries.set(id, entry)
		const allLabels = labels.get(id) ?? new Set<string>()
		allLabels.add(name)
		labels.set(id, allLabels)
		const allReferences = references.get(id) ?? new Set<string>()
		if (url) allReferences.add(url)
		references.set(id, allReferences)
		const title = page?.title
		if (title) names[id] = title
	}
	for (const row of associations) {
		if (slice.due()) await slice.pause()
		add(row.key, row.name, row.url, row.length)
	}
	// A stale title aggregate may contain a name for which no source row remains. Keep it honestly unresolved.
	for (const t of titles) {
		if (slice.due()) await slice.pause()
		const found = new Set(
			[...(byTitle.get(t.title.key)?.values() ?? [])].flatMap((e) => [...e.labels]),
		)
		for (const name of t.names) if (!found.has(name)) add(t.title.key, name, null, 0)
	}
	const counts = new Map<string, number>()
	for (const entries of byTitle.values())
		for (const id of entries.keys()) counts.set(id, (counts.get(id) ?? 0) + 1)
	const kept = [...counts.keys()]
		.filter((id) => (counts.get(id) ?? 0) >= leastTitles(titles.length))
		.sort()
	const index = new Map(kept.map((id, i) => [id, i]))
	const base = buildTropePool(
		titles.map((t) => ({ ...t, names: [] })),
		[],
		{},
	)
	const pool = await mapInSlices(base.pool, (t) => {
		const entries = byTitle.get(t.k) ?? new Map()
		const selected = [...entries]
			.filter(([id]) => index.has(id))
			.sort(([a], [b]) => a.localeCompare(b))
		return {
			...t,
			r: selected.map(([id]) => index.get(id) ?? 0),
			d: selected.map(([, entry]) => Math.round(defining(entry.length, entries.size) * 100)),
		}
	})
	return {
		...base,
		schema: 2,
		tropes: kept,
		pool,
		names: Object.fromEntries(
			kept.map((id) => [id, names[id] ?? [...(labels.get(id) ?? new Set<string>())].sort()[0]]),
		),
		labels: Object.fromEntries(
			kept.map((id) => [id, [...(labels.get(id) ?? new Set<string>())].sort()]),
		),
		references: Object.fromEntries(
			kept.map((id) => [id, [...(references.get(id) ?? new Set<string>())].sort()]),
		),
		urls: Object.fromEntries(kept.map((id) => [id, tropePageUrl(id) ?? ""])),
		descriptions: {},
	}
}
