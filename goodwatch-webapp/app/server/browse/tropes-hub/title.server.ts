// "Start from something you know": one title's tropes, as its own tropes page lists them (title-tropes.server.ts, the
// shared data cache), and which of them is explained first: the most telling one that gives nothing away.
import type { Kind } from "~/domain/browse/address"
import { mayOpenTitle } from "~/domain/tropes/covered"
import { HUB_GROUPS, type HubRow, type HubTitleTropes } from "~/domain/tropes/hub"
import { playOf } from "~/domain/tropes/play"
import { tellingScore } from "~/domain/tropes/telling"
import { TV_TROPES_MAIN } from "~/domain/tropes/uncatalogued"
import { titleTropes } from "~/ui/details/tropes/title-tropes.server"
import type { PageTrope } from "~/ui/details/tropes/tropes-data"
import { type TitleKey, parseTitleKey } from "~/utils/title-key"
import { type Entry, type Hub, hubTitle, rowOf, tropeOf } from "./data.server"

interface Carried {
	e: Entry
	play: string
	score: number
}
interface Known {
	carried: Carried[]
	/** How many tropes the title's own page lists. */
	total: number
}

const LIMIT = 300
const KEEP_MS = 60 * 60 * 1000
const kept = new Map<TitleKey, { at: number; known: Promise<Known> }>()

/** The page names a title's trope goes by: its own first, then the ones that lead to it. */
const pageNames = (t: PageTrope) => [
	...(t.url.startsWith(TV_TROPES_MAIN) ? [t.url.slice(TV_TROPES_MAIN.length)] : []),
	...(t.aliases ?? []),
]

async function carriedBy(hub: Hub, key: TitleKey): Promise<Known> {
	const { mediaType, tmdbId } = parseTitleKey(key)
	const all = await titleTropes(mediaType, tmdbId)
	const carried = new Map<string, Carried>()
	for (const t of all.tropes) {
		const e = pageNames(t)
			.map((name) => hub.byId.get(name))
			.find(Boolean)
		if (!e || carried.has(e.t.id)) continue
		const opening = (t.paragraphs?.[0] ?? []).map((run) => run.text).join("")
		carried.set(e.t.id, { e, play: playOf(opening), score: tellingScore(t) })
	}
	return {
		carried: [...carried.values()].sort((a, b) => b.score - a.score),
		total: all.total,
	}
}

function knownOf(hub: Hub, key: TitleKey): Promise<Known> {
	const hit = kept.get(key)
	if (hit && Date.now() - hit.at < KEEP_MS) return hit.known
	const known = carriedBy(hub, key)
	kept.delete(key)
	kept.set(key, { at: Date.now(), known })
	if (kept.size > LIMIT) kept.delete(kept.keys().next().value as TitleKey)
	known.catch(() => kept.get(key)?.known === known && kept.delete(key))
	return known
}

/**
 * Null when the data has no such title. `avoid`: tropes the page already explains elsewhere; the title opens on
 * another one.
 */
export async function titleTropesOf(
	hub: Hub,
	kind: Kind,
	key: TitleKey,
	avoid?: ReadonlySet<string>,
): Promise<HubTitleTropes | null> {
	const title = hub.titles.find((t) => t[0] === key)
	if (!title) return null
	const { carried, total } = await knownOf(hub, key)
	// "Tropes Se7en uses": not the ones it's known for doing without.
	const mine = carried.filter((c) => c.e.known[kind] > 0 && c.e.leads && c.play !== "averted")
	const opens = mine.filter(
		(c) =>
			mayOpenTitle({ group: c.e.t.group, ends: c.e.ends || undefined }) &&
			c.e.t.label.length <= 24 &&
			!avoid?.has(c.e.t.id),
	)
	const lead = opens.find((c) => c.e.opening) ?? opens[0] ?? null
	const row = (c: Carried): HubRow => ({ ...rowOf(c.e, kind), play: c.play })
	// One of each group; the group of the one explained first shows that one, and it comes first.
	const rows = HUB_GROUPS.flatMap(({ id }) => {
		if (lead && (lead.e.t.group ?? "none") === id) return []
		const c = mine.find((x) => (x.e.t.group ?? "none") === id)
		return c ? [row(c)] : []
	})
	return {
		title: hubTitle(title),
		total,
		lead: lead && { ...tropeOf(hub, lead.e, kind, 4), play: lead.play },
		rows: lead ? [row(lead), ...rows] : rows,
	}
}
