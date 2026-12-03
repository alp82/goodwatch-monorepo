// The tropes page's lists: a search's answer, every trope of a group or under a letter, the titles a typed name finds.
import type { Kind } from "~/domain/browse/address"
import {
	type HubList,
	type HubListOf,
	type HubRow,
	type HubSearch,
	type HubTitle,
	hubGroup,
} from "~/domain/tropes/hub"
import {
	type Entry,
	type Hub,
	feelsOf,
	hubTitle,
	kindOfEntry,
	openingOf,
	rowOf,
	seenOf,
} from "./data.server"

/** Rows per page of a search's answer. */
export const SEARCH_PAGE = 12
export const MAX_QUERY = 120

/** A search's row: the meaning comes across without opening it. */
function resultRow(hub: Hub, e: Entry, asked: Kind): HubRow {
	const { kind, only } = kindOfEntry(e, asked)
	return {
		...rowOf(e, kind),
		only,
		...openingOf(hub, e, kind),
		seen: seenOf(hub, e, kind, 3),
		feels: feelsOf(hub, e, kind).slice(0, 3),
	}
}

export function searchTropes(hub: Hub, kind: Kind, text: string, at = 0): HubSearch {
	const q = text.slice(0, MAX_QUERY).trim()
	const answer: HubSearch = {
		q,
		rows: [],
		total: 0,
		meant: null,
		loose: false,
		terms: [],
		elsewhere: [],
	}
	if (!q) return answer
	if (q.length === 1) {
		// One letter finds the names that start with it; anything else would be everything.
		const found = hub.known[kind].filter((e) => e.sort.startsWith(q.toLowerCase()))
		answer.total = found.length
		answer.rows = found.slice(at, at + SEARCH_PAGE).map((e) => resultRow(hub, e, kind))
		return answer
	}
	const found = hub.search.search(text.slice(0, MAX_QUERY), {
		prior: hub.prior[kind],
		allow: (i) => hub.entries[i].known[kind] > 0,
		limit: Number.MAX_SAFE_INTEGER,
	})
	answer.total = found.hits.length
	answer.rows = found.hits
		.slice(at, at + SEARCH_PAGE)
		.map((h) => resultRow(hub, hub.entries[h.i], kind))
	answer.meant = found.meant
	answer.loose = found.loose
	answer.terms = found.terms
	if (kind === "all" || at > 0 || found.loose) return answer
	const other = hub.search.search(text.slice(0, MAX_QUERY), {
		prior: hub.prior.all,
		allow: (i) => hub.entries[i].known[kind] === 0,
		limit: 4,
	})
	if (!other.loose) answer.elsewhere = other.hits.map((h) => resultRow(hub, hub.entries[h.i], kind))
	return answer
}

export const inGroup = (e: Entry, of: HubListOf & { group: unknown }) =>
	(e.t.group ?? "none") === of.group

/**
 * Best known first. Under a letter the covered names come last: a list that opens on covered names tells nothing.
 */
export function listTropes(hub: Hub, kind: Kind, of: HubListOf, at: number, size: number): HubList {
	const all = hub.known[kind].filter((e) =>
		"group" in of ? inGroup(e, of) : e.letter === of.letter,
	)
	const ordered =
		"group" in of ? all : [...all.filter((e) => !e.covered), ...all.filter((e) => e.covered)]
	return {
		of,
		at,
		rows: ordered.slice(at, at + size).map((e) => rowOf(e, kind)),
		total: all.length,
	}
}

/** The titles a typed name finds, or the best-known ones. */
export function findTitles(hub: Hub, kind: Kind, text: string, limit: number): HubTitle[] {
	const start = hub.startTitles[kind]
	if (!text.trim()) return start.slice(0, limit).map(hubTitle)
	const rank = new Map(start.map((t, i) => [t, i]))
	const pickable = hub.titles.slice(0, hub.titleSearch.size)
	const prior = pickable.map((t) => 8 * (1 - (rank.get(t) ?? start.length) / start.length))
	return hub.titleSearch
		.search(text.slice(0, MAX_QUERY), { prior, allow: (i) => rank.has(pickable[i]), limit })
		.hits.map((h) => hubTitle(pickable[h.i]))
}

/** Every group with its number of tropes of the kind. */
export const groupCounts = (hub: Hub, kind: Kind): Map<string, number> => {
	const out = new Map<string, number>()
	for (const e of hub.known[kind]) {
		const id = hubGroup(e.t.group).id
		out.set(id, (out.get(id) ?? 0) + 1)
	}
	return out
}
