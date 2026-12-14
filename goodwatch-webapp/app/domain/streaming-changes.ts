// Streaming changes (/streaming-changes): what arrived on and left each big US streaming service this month, counted
// from GoodWatch's own availability history. Pure: the server reads the stays (server/streaming-changes.server.ts).
//
// The rules follow "New on your services" (domain/new-on-services.ts, domain/newly-available.ts):
// - A brand's tiers and duplicate ids are one service (Netflix with ads is Netflix), and only subscription, free and
//   ad-supported offers count. Rent and buy never do.
// - A title's stays on one service join into one run when a stay starts no later than the day after the previous one
//   ended, so a swap of offer type or a one-day gap is not a departure and a return.
// - A run that starts with a backfilled stay is old catalog: its start is never an arrival.
// - A run arrives on its first day and leaves on the day its last offer was gone (dropped_on).
//
// The counts start on November 1, 2026: the daily service lists began confirming arrivals and drops on October 25
// (docs/daily-list-title-offers.md), and their first runs closed hundreds of thousands of stale offers in October.
// Those were corrections, not departures.

import type { TitleKey } from "~/utils/title-key"
import { BRANDS, type Brand, brandOfService } from "./new-on-services.ts"

const DAY_MS = 86_400_000

/** The first day the counts cover (UTC). */
export const COUNTS_START = Date.UTC(2026, 10, 1)

/** The country the page counts. */
export const CHANGES_COUNTRY = "US"

/** Days apart within which a departure from one service and an arrival on another count as a move. */
export const MOVE_DAYS = 3

/** One stay as the server reads it from availability_history. */
export interface ChangeStay {
	key: TitleKey
	service: number
	/** UTC day the stay started: appeared_on when exact, otherwise the day it was first observed. */
	landedOn: number
	/** Opened by the history's baseline: old catalog. */
	backfill: boolean
	/** UTC day the offer was gone; null while it streams. */
	droppedOn: number | null
}

/** A title's continuous time on one service. */
export interface Run {
	key: TitleKey
	brand: string
	start: number
	/** Whether the start is an arrival (the first stay was not backfilled). */
	arrived: boolean
	/** The day it left; null while it streams. */
	end: number | null
}

export const utcDay = (time: number) => Math.floor(time / DAY_MS) * DAY_MS

/** Every title's runs per service, from its stays. Stays on services outside the brands are left out. */
export function runsOf(stays: Iterable<ChangeStay>): Run[] {
	const groups = new Map<string, { key: TitleKey; brand: string; stays: ChangeStay[] }>()
	for (const stay of stays) {
		const brand = brandOfService(stay.service)
		if (!brand) continue
		const id = `${stay.key}|${brand.slug}`
		let group = groups.get(id)
		if (!group) groups.set(id, (group = { key: stay.key, brand: brand.slug, stays: [] }))
		group.stays.push(stay)
	}
	const runs: Run[] = []
	for (const { key, brand, stays: list } of groups.values()) {
		// Earliest first; of stays that start the same day, a backfilled one first, so old catalog wins the tie.
		list.sort((a, b) => a.landedOn - b.landedOn || Number(b.backfill) - Number(a.backfill))
		let run: Run | null = null
		for (const stay of list) {
			if (run && (run.end === null || stay.landedOn <= run.end + DAY_MS)) {
				run.end =
					run.end === null || stay.droppedOn === null ? null : Math.max(run.end, stay.droppedOn)
				continue
			}
			if (run) runs.push(run)
			run = { key, brand, start: stay.landedOn, arrived: !stay.backfill, end: stay.droppedOn }
		}
		if (run) runs.push(run)
	}
	return runs
}

/** Days from `from` to `to`, both included (UTC days). */
export interface Period {
	from: number
	to: number
}

export interface Periods {
	/** This month, from its first day to the last day with data. */
	month: Period
	/** The same days of the month before; null before the counts start. */
	earlier: Period | null
	/** The whole month before; null before the counts start. */
	lastMonth: Period | null
}

const monthStart = (day: number) => {
	const date = new Date(day)
	return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)
}

/** The periods of a page whose data reaches `through` (a UTC day). */
export function periodsOf(through: number): Periods {
	const from = monthStart(through)
	const before = monthStart(from - DAY_MS)
	const month = { from, to: through }
	if (before < COUNTS_START) return { month, earlier: null, lastMonth: null }
	const lastDay = from - DAY_MS
	return {
		month,
		earlier: { from: before, to: Math.min(lastDay, before + (through - from)) },
		lastMonth: { from: before, to: lastDay },
	}
}

/** The first day a page needs changes from: the first day of last month, never before the counts start. */
export const readSince = (now: number) =>
	Math.max(COUNTS_START, monthStart(monthStart(utcDay(now)) - DAY_MS))

/** The last day with a change, never after today (UTC); null when nothing changed since the counts start. */
export function throughOf(runs: readonly Run[], now: number): number | null {
	const today = utcDay(now)
	let last: number | null = null
	for (const run of runs) {
		for (const day of [run.arrived ? run.start : null, run.end])
			if (day !== null && day >= COUNTS_START && day <= today && (last === null || day > last))
				last = day
	}
	return last
}

export interface Tally {
	arrived: number
	left: number
}

export interface BrandChanges {
	slug: string
	month: Tally
	earlier: Tally | null
	lastMonth: Tally | null
	/** The titles that arrived this month, and those that left and aren't back. */
	arrivedKeys: TitleKey[]
	leftKeys: TitleKey[]
	/** The other service that most of this month's arrivals already streamed on when they arrived. */
	alsoOn: { slug: string; count: number } | null
}

export interface DayChanges {
	day: number
	arrived: number
	left: number
}

/** Titles that left one service and arrived on another within MOVE_DAYS, this month. */
export interface Move {
	from: string
	to: string
	keys: TitleKey[]
}

export interface Changes {
	periods: Periods
	/** The brands with any change in the periods, in BRANDS order. */
	brands: BrandChanges[]
	total: { month: Tally; earlier: Tally | null; lastMonth: Tally | null }
	/** Every day of this month up to `through`, arrivals and departures over all brands. */
	days: DayChanges[]
	/** Most titles first. */
	moves: Move[]
}

const within = (day: number | null, period: Period | null) =>
	period !== null && day !== null && day >= period.from && day <= period.to

const tallyOf = (runs: readonly Run[], period: Period | null): Tally | null =>
	period && {
		arrived: runs.filter((run) => run.arrived && within(run.start, period)).length,
		left: runs.filter((run) => within(run.end, period)).length,
	}

const sum = (tallies: (Tally | null)[]): Tally | null =>
	tallies.some((tally) => tally === null)
		? null
		: tallies.reduce<Tally>(
				(total, tally) => ({
					arrived: total.arrived + (tally?.arrived ?? 0),
					left: total.left + (tally?.left ?? 0),
				}),
				{ arrived: 0, left: 0 },
			)

/** This month's changes per service and over all of them, against the month before. */
export function changesOf(runs: readonly Run[], periods: Periods): Changes {
	const bySlug = new Map<string, Run[]>()
	const byKey = new Map<TitleKey, Run[]>()
	for (const run of runs) {
		for (const [map, id] of [
			[bySlug, run.brand],
			[byKey, run.key],
		] as [Map<string | TitleKey, Run[]>, string | TitleKey][]) {
			const list = map.get(id) ?? []
			list.push(run)
			map.set(id, list)
		}
	}
	// The services a title streamed on the day before it arrived on another, and still did on the day it arrived.
	const alsoOnOf = (arrivals: readonly Run[]) => {
		const counts = new Map<string, number>()
		for (const arrival of arrivals) {
			const others = new Set(
				(byKey.get(arrival.key) ?? [])
					.filter(
						(other) =>
							other.brand !== arrival.brand &&
							other.start < arrival.start &&
							(other.end === null || other.end > arrival.start),
					)
					.map((other) => other.brand),
			)
			for (const brand of others) counts.set(brand, (counts.get(brand) ?? 0) + 1)
		}
		const [top] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		return top ? { slug: top[0], count: top[1] } : null
	}
	const brands: BrandChanges[] = []
	for (const brand of BRANDS) {
		const list = bySlug.get(brand.slug) ?? []
		const month = tallyOf(list, periods.month) as Tally
		const earlier = tallyOf(list, periods.earlier)
		const lastMonth = tallyOf(list, periods.lastMonth)
		const quiet = (tally: Tally | null) => !tally || tally.arrived + tally.left === 0
		if (quiet(month) && quiet(lastMonth)) continue
		const arrivals = list.filter((run) => run.arrived && within(run.start, periods.month))
		const streaming = new Set(list.filter((run) => run.end === null).map((run) => run.key))
		brands.push({
			slug: brand.slug,
			month,
			earlier,
			lastMonth,
			arrivedKeys: arrivals.map((run) => run.key),
			// A title that left and is back on the service is counted as both, but never named as gone.
			leftKeys: list
				.filter((run) => within(run.end, periods.month))
				.map((run) => run.key)
				.filter((key) => !streaming.has(key)),
			alsoOn: alsoOnOf(arrivals),
		})
	}

	const days: DayChanges[] = []
	for (let day = periods.month.from; day <= periods.month.to; day += DAY_MS)
		days.push({ day, arrived: 0, left: 0 })
	const dayAt = (day: number) => days[Math.round((day - periods.month.from) / DAY_MS)]
	for (const run of runs) {
		if (run.arrived && within(run.start, periods.month)) dayAt(run.start).arrived++
		if (within(run.end, periods.month)) dayAt(run.end as number).left++
	}

	return {
		periods,
		brands,
		total: {
			month: sum(brands.map((brand) => brand.month)) as Tally,
			earlier: periods.earlier ? sum(brands.map((brand) => brand.earlier)) : null,
			lastMonth: periods.lastMonth ? sum(brands.map((brand) => brand.lastMonth)) : null,
		},
		days,
		moves: movesOf(runs, periods.month),
	}
}

/** A departure from one service and an arrival of the same title on another within MOVE_DAYS, in the period. */
export function movesOf(runs: readonly Run[], period: Period): Move[] {
	const byKey = new Map<TitleKey, Run[]>()
	for (const run of runs) {
		const list = byKey.get(run.key) ?? []
		list.push(run)
		byKey.set(run.key, list)
	}
	const pairs = new Map<string, Move>()
	for (const [key, list] of byKey) {
		const seen = new Set<string>()
		for (const gone of list) {
			if (!within(gone.end, period)) continue
			for (const came of list) {
				if (came.brand === gone.brand || !came.arrived || !within(came.start, period)) continue
				if (Math.abs(came.start - (gone.end as number)) > MOVE_DAYS * DAY_MS) continue
				const id = `${gone.brand}>${came.brand}`
				if (seen.has(id)) continue
				seen.add(id)
				const move = pairs.get(id) ?? { from: gone.brand, to: came.brand, keys: [] }
				move.keys.push(key)
				pairs.set(id, move)
			}
		}
	}
	return [...pairs.values()].sort(
		(a, b) => b.keys.length - a.keys.length || a.from.localeCompare(b.from),
	)
}

// ---------------------------------------------------------------------------------------------------------
// Words

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
]

export const monthName = (day: number) => MONTHS[new Date(day).getUTCMonth()]
export const yearOf = (day: number) => new Date(day).getUTCFullYear()
const dayOf = (day: number) => new Date(day).getUTCDate()

/** "December 1–13" or "December 1" for one day; "November" for a whole month when `whole` is set. */
export function periodWords(period: Period, whole = false): string {
	if (whole) return monthName(period.from)
	const start = `${monthName(period.from)} ${dayOf(period.from)}`
	return period.from === period.to ? start : `${start}–${dayOf(period.to)}`
}

/** "Nov 1–13": the same days with the month's first three letters, for tight places. */
export function shortPeriodWords(period: Period): string {
	const start = `${monthName(period.from).slice(0, 3)} ${dayOf(period.from)}`
	return period.from === period.to ? start : `${start}–${dayOf(period.to)}`
}

export const brandNamed = (slug: string): Brand | undefined =>
	BRANDS.find((brand) => brand.slug === slug)

const counted = (n: number) => n.toLocaleString("en-US")

/** "up 12%", "down 8%" or "unchanged"; null without a base to compare with. */
export function changeWords(now: number, before: number): string | null {
	if (before === 0) return null
	const percent = Math.round(((now - before) / before) * 100)
	if (percent === 0) return "unchanged"
	return `${percent > 0 ? "up" : "down"} ${Math.abs(percent)}%`
}

/** One fact of the lead, number first: "852 arrived on Amazon Prime Video", then a short line. */
export interface Highlight {
	value: number
	tone: "arrived" | "left"
	/** The services it names; the first one's logo leads. */
	slugs: string[]
	label: string
	detail: string
}

export interface ChangesCopy {
	title: string
	heading: string
	description: string
	/** The intro, one sentence per entry, written from the numbers (the Dataset's description). */
	intro: string[]
	/** The lead's facts beside the totals: the services that changed the most, and the biggest jump. */
	highlights: Highlight[]
}

/** The page's title, heading, description and intro, from the counts. */
export function changesCopy(changes: Changes): ChangesCopy {
	const { periods, total, brands, moves } = changes
	const month = monthName(periods.month.from)
	const year = yearOf(periods.month.from)
	const days = periodWords(periods.month)
	const services = brands.length
	const heading = `What arrived and left on US streaming in ${month} ${year}`
	const intro = [
		`From ${days}, ${year}, GoodWatch counted ${counted(total.month.arrived)} arrivals and ${counted(total.month.left)} departures on ${services} of the biggest US streaming services.`,
	]
	const most = (pick: (brand: BrandChanges) => number) =>
		[...brands].sort((a, b) => pick(b) - pick(a))[0]
	const added = most((brand) => brand.month.arrived)
	const lost = most((brand) => brand.month.left)
	const highlights: Highlight[] = []
	const nameOf = (slug: string) => brandNamed(slug)?.name ?? slug
	if (added && lost && added.month.arrived > 0 && lost.month.left > 0) {
		if (added.slug === lost.slug)
			highlights.push({
				value: added.month.arrived,
				tone: "arrived",
				slugs: [added.slug],
				label: `arrived on ${nameOf(added.slug)}`,
				detail: `And ${counted(added.month.left)} left: the most change of any service.`,
			})
		else
			highlights.push(
				{
					value: added.month.arrived,
					tone: "arrived",
					slugs: [added.slug],
					label: `arrived on ${nameOf(added.slug)}`,
					detail: "The most of any service.",
				},
				{
					value: lost.month.left,
					tone: "left",
					slugs: [lost.slug],
					label: `left ${nameOf(lost.slug)}`,
					detail: "The most of any service.",
				},
			)
		intro.push(
			added.slug === lost.slug
				? `${brandNamed(added.slug)?.name} changed the most: ${counted(added.month.arrived)} titles arrived and ${counted(added.month.left)} left.`
				: `${brandNamed(added.slug)?.name} added the most titles (${counted(added.month.arrived)}), and ${brandNamed(lost.slug)?.name} lost the most (${counted(lost.month.left)}).`,
		)
	}
	if (total.earlier && periods.earlier) {
		const arrivals = changeWords(total.month.arrived, total.earlier.arrived)
		const departures = changeWords(total.month.left, total.earlier.left)
		if (arrivals && departures)
			intro.push(
				`Against the same days of ${monthName(periods.earlier.from)} (${periodWords(periods.earlier)}), arrivals are ${arrivals} and departures ${departures}.`,
			)
	}
	// The biggest jump in arrivals against the same days of last month: at least 50 more and at least twice as many.
	const jump = periods.earlier
		? [...brands]
				.filter(
					(brand) =>
						brand.earlier &&
						brand.month.arrived >= Math.max(50 + brand.earlier.arrived, 2 * brand.earlier.arrived),
				)
				.sort(
					(a, b) =>
						b.month.arrived -
						(b.earlier?.arrived ?? 0) -
						(a.month.arrived - (a.earlier?.arrived ?? 0)),
				)[0]
		: undefined
	if (jump?.earlier && periods.earlier) {
		const shared = jump.alsoOn && jump.alsoOn.count * 4 >= jump.month.arrived ? jump.alsoOn : null
		highlights.push({
			value: jump.month.arrived,
			tone: "arrived",
			slugs: shared ? [jump.slug, shared.slug] : [jump.slug],
			label: `arrived on ${nameOf(jump.slug)}`,
			detail: `Against ${counted(jump.earlier.arrived)} in ${shortPeriodWords(periods.earlier)}.${shared ? ` ${counted(shared.count)} already streamed on ${nameOf(shared.slug)}.` : ""}`,
		})
		intro.push(
			`${brandNamed(jump.slug)?.name} added ${counted(jump.month.arrived)} titles, against ${counted(jump.earlier.arrived)} in the same days of ${monthName(periods.earlier.from)}${shared ? `; ${counted(shared.count)} of them already streamed on ${brandNamed(shared.slug)?.name}` : ""}.`,
		)
	}
	const moved = moves.reduce((n, move) => n + move.keys.length, 0)
	const top = moves[0]
	if (top && top.keys.length > 1)
		intro.push(
			`${counted(moved)} ${moved === 1 ? "title" : "titles"} left one service and arrived on another within ${MOVE_DAYS} days; the biggest move was from ${brandNamed(top.from)?.name} to ${brandNamed(top.to)?.name} (${counted(top.keys.length)}).`,
		)
	const names = brands
		.slice(0, 3)
		.map((brand) => brandNamed(brand.slug)?.name)
		.join(", ")
	return {
		title: `Streaming changes ${month} ${year}: arrived and left in the US | GoodWatch`,
		heading,
		description: `${names}${services > 3 ? ` and ${services - 3} more US services` : ""}: ${counted(total.month.arrived)} titles arrived and ${counted(total.month.left)} left, ${days}, ${year}. Counted daily by GoodWatch, compared with last month.`,
		intro,
		highlights,
	}
}

// ---------------------------------------------------------------------------------------------------------
// Structured data

export const CHANGES_URL = "https://goodwatch.app/streaming-changes"

const isoDay = (day: number) => new Date(day).toISOString().slice(0, 10)

/** The page's counts as a schema.org Dataset: what is counted, where, for which days, and by whom. */
export function changesDataset({
	periods,
	through,
	copy,
}: {
	periods: Periods
	through: number
	copy: ChangesCopy
}) {
	const organization = {
		"@type": "Organization",
		"@id": "https://goodwatch.app/#organization",
		name: "GoodWatch",
		url: "https://goodwatch.app/",
	}
	return {
		"@context": "https://schema.org",
		"@type": "Dataset",
		"@id": `${CHANGES_URL}#dataset`,
		name: `US streaming arrivals and departures, ${periodWords(periods.month)}, ${yearOf(periods.month.from)}`,
		description: copy.intro.join(" "),
		url: CHANGES_URL,
		keywords: [
			"streaming",
			"leaving Netflix",
			"new on streaming",
			"streaming catalog changes",
			"United States",
		],
		isAccessibleForFree: true,
		temporalCoverage: `${isoDay(periods.lastMonth?.from ?? periods.month.from)}/${isoDay(through)}`,
		dateModified: isoDay(through),
		spatialCoverage: { "@type": "Place", name: "United States" },
		variableMeasured: ["Titles that arrived on each service", "Titles that left each service"],
		measurementTechnique:
			"Daily reads of each service's full US catalog, each change checked against the title's own offers",
		creator: organization,
		publisher: organization,
		isBasedOn: [
			{
				"@type": "CreativeWork",
				name: "JustWatch streaming data",
				url: "https://www.justwatch.com/",
			},
			{ "@type": "CreativeWork", name: "TMDB", url: "https://www.themoviedb.org/" },
		],
	}
}
