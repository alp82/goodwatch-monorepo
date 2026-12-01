// What the tropes page opens with. The groups and their leads, the spotlight and the title change by the day and don't
// depend on the viewer, so they are built once per kind and day in this process; what the address names (`?spot=`,
// `?title=`, `?q=`, `?group=`, a group's or a letter's list) comes on top.
import type { Kind } from "~/domain/browse/address"
import { LIST_PAGE, parseListAt } from "~/domain/tropes/hub-address"
import {
	HUB_GROUPS,
	type HubListOf,
	type HubSection,
	type HubStart,
	type HubTitleTropes,
	type HubTrope,
	isHubGroup,
} from "~/domain/tropes/hub"
import { isTropeSlug } from "~/domain/tropes/uncatalogued"
import type { TitleKey } from "~/utils/title-key"
import { browsePageDay } from "../page-cache.server"
import {
	type Entry,
	type Hub,
	feelsOf,
	kindOfEntry,
	rowOf,
	tropeOf,
	tropesHub,
} from "./data.server"
import { findTitles, inGroup, listTropes, searchTropes } from "./lists.server"
import { titleTropesOf } from "./title.server"

/** Rows under a group's lead. */
const GROUP_ROWS = 7
/** Posters to pick a title from. */
const TITLES = 12
/** One of this many best-known titles opens the title module, by the day. */
const OPENING_TITLES = 8
/** How long the page waits for that title's tropes; without them it opens with the choice alone. */
const TITLE_WAIT_MS = 2500

/** Well-known tropes that would misrepresent their group as its lead. They stay among its rows. */
const LEADS_BADLY: ReadonlySet<string> = new Set([
	// Not what scares.
	"TimeTravel",
	// No prop, place or habit.
	"Fanservice",
	"FanDisservice",
	"SceneryPorn",
	"RaceLift",
])

const able = (hub: Hub, e: Entry, kind: Kind, words: number) =>
	e.leads && e.opening !== null && feelsOf(hub, e, kind).length >= words

/** Whether a trope can stand in the spotlight: known but not everywhere, and it fits the spotlight's fixed frame. */
const fitsSpotlight = (hub: Hub, e: Entry, kind: Kind) =>
	!e.ends &&
	e.known[kind] >= 40 &&
	e.known[kind] <= 900 &&
	e.t.label.length <= 18 &&
	e.t.line.length <= 56 &&
	e.opening !== null &&
	e.opening.length >= 110 &&
	e.opening.length <= 250 &&
	able(hub, e, kind, 2)

const pools = new WeakMap<Hub, Map<Kind, Entry[]>>()
function spotlights(hub: Hub, kind: Kind): Entry[] {
	const byKind = pools.get(hub) ?? new Map<Kind, Entry[]>()
	pools.set(hub, byKind)
	let pool = byKind.get(kind)
	if (!pool) byKind.set(kind, (pool = hub.known[kind].filter((e) => fitsSpotlight(hub, e, kind))))
	return pool
}

/** Another trope for the spotlight, never the one that's there. */
export function surprise(hub: Hub, kind: Kind, not: string | null): HubTrope | null {
	const pool = spotlights(hub, kind).filter((e) => e.t.slug !== not)
	const e = pool[Math.floor(Math.random() * pool.length)]
	return e ? tropeOf(hub, e, kind, 4) : null
}

/** One trope with everything a stage says, by address segment. */
export function tropeBySlug(hub: Hub, asked: Kind, slug: string): HubTrope | null {
	const e = hub.bySlug.get(slug)
	if (!e) return null
	const { kind, only } = kindOfEntry(e, asked)
	return { ...tropeOf(hub, e, kind, 4), only }
}

/** Stops at the fifth: telling whether a trope may lead takes its feel words. */
function firstFive(list: readonly Entry[], keep: (e: Entry) => boolean): Entry[] {
	const out: Entry[] = []
	for (const e of list) {
		if (out.length === 5) break
		if (keep(e)) out.push(e)
	}
	return out
}

/** `spot`: the spotlight's trope, which leads no group too. */
function sectionsOf(
	hub: Hub,
	kind: Kind,
	day: number,
	spot: string | undefined,
	used: Set<number>,
): HubSection[] {
	return HUB_GROUPS.flatMap((group, at) => {
		const all = hub.known[kind].filter((e) => inGroup(e, { group: group.id }))
		const shown = all.filter((e) => e.leads)
		if (!shown.length) return []
		// A lead can be explained in full, its name fits one line, and outside the endings group it gives no ending away.
		const mayBeLead = (e: Entry) =>
			e.t.label.length <= 24 &&
			e.t.id !== spot &&
			!LEADS_BADLY.has(e.t.id) &&
			(group.id === "endings" || !e.ends) &&
			able(hub, e, kind, 2)
		// The hand-written ones are the ones people have heard of. Another of the five best known leads every day.
		const written = firstFive(shown, (e) => e.catalogued && mayBeLead(e))
		const any = written.length >= 3 ? written : firstFive(shown, mayBeLead)
		const five = any.length ? any : shown.slice(0, 5)
		const lead = five[(day + at) % five.length]
		return [
			{
				group,
				total: all.length,
				lead: tropeOf(hub, lead, kind, 3, used),
				rows: shown
					.filter((e) => e !== lead)
					.slice(0, GROUP_ROWS)
					.map((e) => rowOf(e, kind)),
			},
		]
	})
}

interface Today {
	day: number
	spot: HubTrope | null
	sections: HubSection[]
	/** Tropes the page explains up front. */
	explained: Set<string>
	letters: Record<string, number>
}
const todays = new WeakMap<Hub, Map<Kind, Today>>()

function todayOf(hub: Hub, kind: Kind): Today {
	const byKind = todays.get(hub) ?? new Map<Kind, Today>()
	todays.set(hub, byKind)
	const day = browsePageDay()
	const hit = byKind.get(kind)
	if (hit?.day === day) return hit
	const used = new Set<number>()
	const pool = spotlights(hub, kind)
	const written = pool.filter((e) => e.catalogued)
	const daily = written.length >= 5 ? written : pool
	const e = daily[day % Math.max(1, daily.length)]
	const spot = e ? tropeOf(hub, e, kind, 4, used) : null
	const sections = sectionsOf(hub, kind, day, spot?.id, used)
	const letters: Record<string, number> = {}
	for (const x of hub.known[kind]) letters[x.letter] = (letters[x.letter] ?? 0) + 1
	const today: Today = {
		day,
		spot,
		sections,
		explained: new Set([spot, ...sections.map((s) => s.lead)].flatMap((t) => (t ? [t.id] : []))),
		letters,
	}
	byKind.set(kind, today)
	return today
}

const TITLE_KEY = /^[12]\d{12}$/
export const parseTitleParam = (value: string | null): TitleKey | null =>
	value && TITLE_KEY.test(value) ? Number(value) : null

async function within<T>(work: Promise<T>, ms: number): Promise<T | null> {
	let timer: ReturnType<typeof setTimeout> | undefined
	const late = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), ms)
	})
	try {
		return await Promise.race([work, late])
	} catch (error) {
		console.error("Tropes page: a title's tropes failed", error)
		return null
	} finally {
		clearTimeout(timer)
	}
}

function openTitle(
	hub: Hub,
	kind: Kind,
	today: Today,
	asked: TitleKey | null,
): Promise<HubTitleTropes | null> {
	const key =
		asked ?? hub.startTitles[kind].slice(0, OPENING_TITLES).at(today.day % OPENING_TITLES)?.[0]
	return key
		? within(titleTropesOf(hub, kind, key, today.explained), TITLE_WAIT_MS)
		: Promise.resolve(null)
}

/** What the address asks for beyond the page itself. A link with one of these shows a state of the page. */
export interface HubState {
	q: string
	title: TitleKey | null
}
export const hubState = (search: URLSearchParams): HubState => ({
	q: (search.get("q") ?? "").trim(),
	title: parseTitleParam(search.get("title")),
})

/** Null when the data isn't there. */
export async function loadTropesHub(
	kind: Kind,
	view: HubListOf | null,
	search: URLSearchParams,
): Promise<HubStart | null> {
	const hub = await tropesHub()
	if (!hub) return null
	const today = todayOf(hub, kind)
	const { q, title } = hubState(search)
	const spotSlug = search.get("spot") ?? ""
	const named = isTropeSlug(spotSlug) ? hub.bySlug.get(spotSlug) : undefined
	const spot =
		named && named.leads && !named.ends && named.known[kind] > 0
			? tropeOf(hub, named, kind, 4)
			: today.spot
	const group = search.get("group")
	const open = view ? ("group" in view ? view.group : null) : isHubGroup(group) ? group : null
	return {
		kind,
		view,
		spot: view ? null : spot,
		groups: today.sections.map((s) => s.group.id),
		// A list's own page steps between groups with links: it needs no other group's section.
		sections: view
			? today.sections.filter((s) => "group" in view && s.group.id === view.group)
			: today.sections,
		open,
		titles: view ? [] : findTitles(hub, kind, "", TITLES),
		title: view ? null : await openTitle(hub, kind, today, title),
		letters: today.letters,
		list: view ? listTropes(hub, kind, view, parseListAt(search.get("at")), LIST_PAGE) : null,
		search: q ? searchTropes(hub, kind, q) : null,
	}
}
