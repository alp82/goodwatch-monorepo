// The admin pages' numbers: from one row per member, day and kind of save to series, return rates and member rows.
// Pure, so it is tested without a database. A day is a Berlin calendar day, as a day number since 1970.
// Active means saved something new that day by hand: a rating, watch, Want to See, favorite or skip. What an import
// wrote is counted on its own and makes nobody active.

export const SAVE_KINDS = ["ratings", "watches", "want", "favorites", "skips"] as const
export type SaveKind = (typeof SAVE_KINDS)[number]
export type ImportKind = "ratings_import" | "watches_import"
export interface SaveRow {
	user: string
	day: number
	kind: SaveKind | ImportKind
	n: number
}

/** Days in every series, the last one today. */
export const SERIES_DAYS = 400
/** A save after more days than this counts as coming back. */
const AWAY_DAYS = 30
const COHORT_WEEKS = 12

const SERIES_KEYS = [
	...SAVE_KINDS,
	"ratings_import",
	"watches_import",
	"active",
	"wau",
	"mau",
	"returning",
	"first",
	"back",
	"ever",
	"signups",
	"members",
] as const
export type SeriesKey = (typeof SERIES_KEYS)[number]
export type Series = Record<SeriesKey, number[]>

export interface Cohort {
	/** The Monday of the week these members first saved something. */
	start: number
	size: number
	/** How many saved something 1, 2, … weeks later; null for weeks still to come. */
	back: (number | null)[]
}
export interface MemberSaves {
	first: number
	last: number
	totals: Record<SaveKind, number>
	/** What they saved, by day number. */
	byDay: Map<number, Partial<Record<SaveKind, number>>>
}
export interface MemberDays {
	today: number
	series: Series
	cohorts: Cohort[]
	saves: Map<string, MemberSaves>
}

/** The Monday of a day's week (day 0 was a Thursday). */
export const mondayOf = (day: number) => day - ((((day + 3) % 7) + 7) % 7)

const isImport = (kind: SaveRow["kind"]): kind is ImportKind => kind.endsWith("_import")

/** `signups`: the day each account was made, or null when they couldn't be read. */
export function memberDays(rows: SaveRow[], signups: number[] | null, today: number): MemberDays {
	const start = today - SERIES_DAYS + 1
	const series = Object.fromEntries(
		SERIES_KEYS.map((key) => [key, new Array<number>(SERIES_DAYS).fill(0)]),
	) as Series

	const saves = new Map<string, MemberSaves>()
	for (const { user, day, kind, n } of rows) {
		if (day > today || n <= 0) continue
		if (day >= start) series[kind][day - start] += n
		if (isImport(kind)) continue
		let member = saves.get(user)
		if (!member) {
			member = {
				first: day,
				last: day,
				totals: { ratings: 0, watches: 0, want: 0, favorites: 0, skips: 0 },
				byDay: new Map(),
			}
			saves.set(user, member)
		}
		member.first = Math.min(member.first, day)
		member.last = Math.max(member.last, day)
		member.totals[kind] += n
		const saved = member.byDay.get(day) ?? {}
		saved[kind] = (saved[kind] ?? 0) + n
		member.byDay.set(day, saved)
	}

	for (const member of saves.values()) {
		const days = [...member.byDay.keys()].sort((a, b) => a - b)
		for (const [i, day] of days.entries()) {
			const before = days[i - 1]
			const next = days[i + 1] ?? Number.POSITIVE_INFINITY
			if (day >= start) {
				series.active[day - start]++
				const role =
					before === undefined ? "first" : day - before > AWAY_DAYS ? "back" : "returning"
				series[role][day - start]++
			}
			// A save holds its member in the 7 and 30 day counts until their next save takes over.
			for (const [key, span] of [
				["wau", 7],
				["mau", 30],
			] as const)
				for (let d = Math.max(day, start); d < Math.min(day + span, next, today + 1); d++)
					series[key][d - start]++
		}
		for (let d = Math.max(member.first, start); d <= today; d++) series.ever[d - start]++
	}
	for (const day of signups ?? []) {
		if (day > today) continue
		if (day >= start) series.signups[day - start]++
		for (let d = Math.max(day, start); d <= today; d++) series.members[d - start]++
	}

	const thisWeek = mondayOf(today)
	const cohorts = Array.from({ length: COHORT_WEEKS }, (_, i): Cohort => {
		const monday = thisWeek - 7 * (COHORT_WEEKS - 1 - i)
		const group = [...saves.values()].filter((m) => mondayOf(m.first) === monday)
		return {
			start: monday,
			size: group.length,
			back: Array.from({ length: COHORT_WEEKS - 1 }, (__, week) => {
				const from = monday + 7 * (week + 1)
				if (from > today) return null
				return group.filter((m) => [...m.byDay.keys()].some((d) => d >= from && d < from + 7))
					.length
			}),
		}
	})
	return { today, series, cohorts, saves }
}

/** How many members rated at least 1, 5, 20 and 100 titles by hand. */
export function ratingSteps(saves: MemberDays["saves"]): [number, number][] {
	const counts = [...saves.values()].map((m) => m.totals.ratings)
	return [1, 5, 20, 100].map((least) => [least, counts.filter((n) => n >= least).length])
}
