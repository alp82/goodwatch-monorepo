import type { Change } from "./activity.ts"
import { LIKED_FROM, MIN_LIKED } from "../../domain/taste-rules.ts"
export const DAY = 86400000
type Episode = { s: number; e: number; day: number }
type Watch = Omit<Episode, "day"> & {
	day: number | null
	pass: number
	source: string
	at?: number
	watchedAt?: number
	/** Imported or part of a bulk run: counts toward steps, never toward the tracking-path credits. */
	quiet?: boolean
}
export type Title = {
	key: string
	score?: number | null
	at: number
	match?: number | null
	gw?: number | null
	maxVotes?: number | null
	sources?: number
	year?: number
	runtime?: number
	countries?: string[]
	language?: string
	genres?: string[]
	moods?: string[]
	themes?: string[]
	styles?: string[]
	tropes?: string[]
	awards?: string[]
	review?: boolean
	episodes?: Episode[]
	watches?: Watch[]
	parts?: string[]
	ended?: boolean
	state?: string
	source?: string
	seen?: boolean
	previous?: number | null
	dayOne?: boolean
	wish?: number
	actions?: Change[]
}
export type Progress = { have: number; historicalHave?: number; titles: string[] }
export type Counts = Record<string, Progress>
/** Steps that activity counted before this run already reaches arrive seen: a new counter never celebrates the past. */
export function creditSince(
	count: (rows: Change[], linked: Change[]) => Counts,
	rows: Change[],
	linked: Change[],
	counted: (r: Change) => boolean,
): Counts {
	const now = count(rows, linked)
	const then = count(rows.filter(counted), linked.filter(counted))
	for (const [id, progress] of Object.entries(now)) progress.historicalHave = then[id]?.have ?? 0
	return now
}
const size = (x: unknown[]) => new Set(x).size
/** Maximum assignment of different titles to different facts: which option (title) took each fact. */
function assignment(options: string[][]) {
	const owner = new Map<string, number>()
	function assign(i: number, visited: Set<string>): boolean {
		for (const key of options[i]) {
			if (visited.has(key)) continue
			visited.add(key)
			const prior = owner.get(key)
			if (prior === undefined || assign(prior, visited)) {
				owner.set(key, i)
				return true
			}
		}
		return false
	}
	options.forEach((_, i) => assign(i, new Set()))
	return owner
}
export const distinct = (options: string[][]) => assignment(options).size
/** The titles a distinct-fact badge shows: one per fact (the latest title for each), in scoring order. */
export function perFact<T>(items: T[], facts: (t: T) => (string | number | undefined)[]) {
	const covered = new Set<string | number>()
	const picks: T[] = []
	for (const t of [...items].reverse()) {
		const fact = facts(t).find((f) => f !== undefined && !covered.has(f))
		if (fact === undefined) continue
		covered.add(fact)
		picks.push(t)
	}
	return picks.reverse()
}
function groups<T, K>(rows: T[], key: (r: T) => K) {
	const out = new Map<K, T[]>()
	for (const r of rows) {
		const k = key(r)
		const list = out.get(k) ?? []
		list.push(r)
		out.set(k, list)
	}
	return out
}
export function friendships(
	edges: {
		since: number
		mutual?: number
		active?: boolean
		eligible?: boolean
		shared?: number
		percent?: number
		similar?: boolean
	}[],
	now: number,
) {
	const friends = edges.filter((e) => e.mutual != null)
	const held = (e: (typeof edges)[number], days: number) =>
		now - Math.max(e.since, e.mutual ?? 0) >= days * DAY
	return {
		"community-worth-following": edges.filter((e) => e.eligible && now - e.since >= 30 * DAY)
			.length,
		"community-good-company": friends.filter((e) => held(e, 30)).length,
		"community-meet-the-neighbors": friends.filter((e) => e.similar && (e.shared ?? 0) >= 15)
			.length,
		"community-taste-twins": friends.filter((e) => (e.shared ?? 0) >= 50 && (e.percent ?? 0) >= 90)
			.length,
		"milestone-hundred-friends": Number(
			friends.filter((e) => e.active && held(e, 365)).length >= 100,
		),
	}
}
export function evaluate(
	rows: Title[],
	joined: number,
	now = Date.now(),
	localDay = (at: number) => Math.floor(at / DAY),
) {
	const counts: Counts = {}
	const titles = [...groups(rows, (t) => t.key).values()].map((g) => g[0])
	const scored = titles.filter((t) => t.score)
	const liked = scored.filter((t) => t.score! >= LIKED_FROM)
	const loved = liked.filter((t) => t.score! >= 8)
	function add(id: string, items: Title[], have = items.length) {
		counts[id] = {
			have,
			titles: items
				.slice(-5)
				.reverse()
				.map((t) => t.key),
		}
	}
	function taste(id: string, items: Title[], have?: number) {
		add("taste-" + id, items, have)
	}
	const decades = (items: Title[]) =>
		size(items.filter((t) => t.year).map((t) => Math.floor(t.year! / 10)))
	const countries = (items: Title[]) => new Set(items.flatMap((t) => t.countries ?? []))
	const risk = (t: Title) => t.match != null && t.match >= 50 && t.match < 60
	const movies = scored.filter((t) => t.key.startsWith("movie:"))
	add("scoring-scores", scored)
	add("scoring-taste-ready", liked, Number(liked.length >= MIN_LIKED))
	add(
		"scoring-full-range",
		perFact(scored, (t) => [t.score ?? undefined]),
		Number(size(scored.map((t) => t.score)) >= 8),
	)
	add(
		"scoring-filling-the-gaps",
		scored.filter(
			(t) => t.seen && !t.previous && ["u", "library", "library_batch"].includes(t.source ?? ""),
		),
	)
	add(
		"words-in-your-words",
		scored.filter((t) => t.review),
	)
	taste("took-a-chance", scored.filter(risk))
	taste("happy-surprise", loved.filter(risk))
	taste(
		"just-my-thing",
		loved.filter((t) => (t.match ?? 0) >= 90),
	)
	taste(
		"your-own-call",
		scored.filter((t) => t.gw != null && t.score! * 10 - t.gw >= 30),
	)
	const gems = loved.filter(
		(t) => t.maxVotes != null && t.maxVotes > 0 && t.maxVotes < 10000 && (t.sources ?? 1) > 0,
	)
	taste("hidden-gems", gems)
	counts["taste-hidden-gems"].historicalHave = gems.filter((t) => !t.source).length
	const decade = (t: Title) => [t.year ? Math.floor(t.year / 10) : undefined]
	taste("time-traveler", perFact(scored, decade), decades(scored))
	taste(
		"around-the-world",
		perFact(scored, (t) => t.countries ?? []),
		countries(scored).size,
	)
	taste(
		"many-voices",
		perFact(scored, (t) => [t.language || undefined]),
		size(scored.map((t) => t.language).filter(Boolean)),
	)
	taste(
		"silent-stories",
		movies.filter((t) => t.year && t.year < 1928),
	)
	const lengths = movies.filter((t) => t.runtime && (t.runtime < 75 || t.runtime >= 180))
	taste("short-and-long", lengths, Number(size(lengths.map((t) => t.runtime! < 75)) === 2))
	const docs = liked.filter((t) => t.genres?.includes("Documentary"))
	taste(
		"true-stories",
		perFact(docs, (t) => t.countries ?? []),
		countries(docs).size,
	)
	const longLived = [...countries(scored)].filter(
		(c) => decades(scored.filter((t) => t.countries?.includes(c))) >= 5,
	)
	taste(
		"through-the-years",
		perFact(scored, (t) => longLived.filter((c) => t.countries?.includes(c))),
		longLived.length,
	)
	const genres = new Set(liked.flatMap((t) => t.genres ?? []))
	taste(
		"genre-hopper",
		perFact(liked, (t) => t.genres ?? []),
		genres.size,
	)
	const bothKinds = [...genres].filter(
		(g) => size(liked.filter((t) => t.genres?.includes(g)).map((t) => t.key.split(":")[0])) === 2,
	)
	taste(
		"two-ways",
		perFact(liked, (t) => bothKinds.filter((g) => t.genres?.includes(g))),
		bothKinds.length,
	)
	for (const [id, k] of [
		["every-feeling", "moods"],
		["big-ideas", "themes"],
		["different-approaches", "styles"],
		["story-explorer", "tropes"],
		["winners-circle", "awards"],
	] as const) {
		const pool = (k === "awards" ? scored : liked).filter((t) => t[k]?.length)
		const took = new Set(assignment(pool.map((t) => t[k]!)).values())
		taste(
			id,
			pool.filter((_, i) => took.has(i)),
			took.size,
		)
	}
	add(
		"milestone-world-of-stories",
		scored,
		Number(scored.length >= 2000 && countries(scored).size >= 20),
	)
	add(
		"time-day-one",
		titles.filter((t) => t.dayOne),
	)
	const fromAI = scored.filter((t) => t.source?.startsWith("mcp"))
	add("apps-in-conversation", fromAI)
	add(
		"apps-discord-connected",
		scored.filter((t) => t.source === "discord"),
	)
	const guest = scored.find((t) => t.source === "guest")
	add(
		"apps-carry-it-forward",
		scored.filter((t) => guest && t.source !== "guest" && t.at > guest.at),
	)
	const awards = new Map<string, Title[]>()
	function credit(id: string, t: Title) {
		const list = awards.get(id) ?? []
		if (!list.includes(t)) list.push(t)
		awards.set(id, list)
	}
	const oldWishes = new Map<string, number>()
	let totalEpisodes = 0
	const tracked: Title[] = []
	for (const t of titles) {
		const watches = t.watches ?? []
		const dates = [...new Set(watches.flatMap((w) => (w.day == null ? [] : [w.day])))].sort(
			(a, b) => a - b,
		)
		const anniversary = (day: number, years: number) => {
			const d = new Date(day * DAY)
			const month = d.getUTCMonth()
			d.setUTCFullYear(d.getUTCFullYear() + years)
			return d.getUTCMonth() === month ? +d / DAY : Number.NaN
		}
		if (t.score && dates.length > 1 && dates[1] * DAY <= t.at) credit("scoring-second-thoughts", t)
		if (dates.some((day) => new Date(day * DAY).toISOString().slice(5, 10) === "02-29"))
			credit("milestone-leap-day", t)
		if (dates.includes(anniversary(dates[0], 1))) credit("milestone-exactly-a-year", t)
		const actions = (t.actions ?? []).filter((a) => !a.imported)
		const live = watches.filter((w) => !w.quiet)
		const logged = live.flatMap((w) => (w.at == null ? [] : [w.at])).sort((a, b) => a - b)
		const firstWatch = logged[0]
		const marks = actions.filter((a) => a.kind === "mark")
		const wishes = marks.flatMap((a) => (a.wishedAt ? [a.wishedAt] : []))
		for (const mark of marks) {
			if (!mark.added) continue
			if (mark.source === "wishlist" || mark.source === "rewatch") wishes.push(mark.at)
			if (mark.source === "not_now" && logged.some((at) => at > mark.at))
				credit("feature-another-time", t)
		}
		const granted = (wish: number) => wish < firstWatch
		const again = (wish: number) => firstWatch < wish && logged.some((at) => at > wish)
		for (const [id, met] of [
			["feature-wish-granted", granted],
			["feature-once-more", again],
		] as const) {
			if (wishes.some(met)) credit(id, t)
			// A Wishlist row from before mark history is old evidence: its step arrives already seen.
			else if (t.wish && met(t.wish)) {
				credit(id, t)
				oldWishes.set(id, (oldWishes.get(id) ?? 0) + 1)
			}
		}
		const changes = actions.filter((a) => a.transition)
		let held = false
		for (const a of changes) {
			const state = a.transition!
			if (state.from === "on_hold" || state.to === "on_hold") held = true
			if (
				state.to === "dropped" &&
				state.started &&
				titles.some(
					(other) =>
						other !== t &&
						other.key.startsWith("show:") &&
						other.watches?.some((w) => !w.quiet && w.at && w.at > a.at),
				)
			)
				credit("shows-clear-choices", t)
			if (state.to !== "seen") continue
			if (held) credit("shows-back-on-track", t)
			if (state.rule === "2") {
				credit("shows-saw-it-through", t)
				if (state.aired >= 100) credit("shows-the-long-haul", t)
			}
			if (state.waiting) {
				credit("shows-caught-up", t)
				if (live.some((w) => w.at && w.at > a.at && w.s > state.lastSeason && w.source !== "seen"))
					credit("shows-welcome-back", t)
			}
			if ((a.pass ?? 1) >= 2) credit("shows-another-pass", t)
		}
		const eps = t.episodes ?? []
		if (!eps.length) continue
		const key = ({ s, e }: Episode | Watch) => s + ":" + e
		const seasons = groups(eps, (e) => e.s)
		const byEpisode = groups(watches, key)
		const first = eps[0],
			last = eps[eps.length - 1]
		const onTime = (e: Episode) =>
			byEpisode.get(key(e))?.some((w) => w.day != null && w.day >= e.day && w.day < e.day + 7)
		const current = eps.filter(onTime)
		const finale = t.ended && onTime(last) && current.length >= 4
		if (onTime(first)) credit("time-premiere-week", t)
		if (finale) credit("time-finale-week", t)
		if (t.ended && onTime(first) && onTime(last) && last.day >= anniversary(first.day, 5))
			credit("milestone-from-the-beginning", t)
		if (size(current.map((e) => week(e.day))) >= 6) credit("time-as-it-airs", t)
		if (size(current.map((e) => new Date(e.day * DAY).getUTCFullYear())) >= 3)
			credit("time-year-after-year", t)
		const n = eps.filter((e) => byEpisode.has(key(e))).length
		if (n) {
			tracked.push(t)
			totalEpisodes += n
		}
		const parts = new Set(t.parts)
		let seasonsScored = 0
		for (const [s, season] of seasons) {
			if (!season.every((e) => byEpisode.has(key(e)))) continue
			if (season.every((e) => byEpisode.get(key(e))?.some((w) => w.source === "single")))
				credit("shows-episode-by-episode", t)
			if (parts.has(s + ":0")) seasonsScored++
			if (
				season.length >= 2 &&
				parts.has(key(season[0])) &&
				parts.has(key(season[season.length - 1]))
			)
				credit("scoring-first-and-last", t)
		}
		if (t.score && seasonsScored >= 2) credit("scoring-season-by-season", t)
		const passes = [...groups(watches, (w) => w.pass)]
		const complete = passes.filter(([, logs]) => {
			const keys = new Set(logs.map(key))
			return eps.every((e) => keys.has(key(e)))
		})
		const finished =
			byEpisode
				.get(key(last))
				?.filter((w) => ["single", "upto", "season", "score"].includes(w.source)) ?? []
		if (finished.length && !changes.length) {
			credit("shows-saw-it-through", t)
			if (eps.length >= 100) credit("shows-the-long-haul", t)
			if (!t.ended && t.state === "seen") credit("shows-caught-up", t)
			if (finished.some((w) => w.pass >= 2)) credit("shows-another-pass", t)
		}
		if (complete.length && t.ended && seasons.size === 1 && eps.length <= 10)
			credit("shows-short-stories", t)
		if (complete.length && seasons.size >= 8) credit("shows-through-every-season", t)
		if (complete.length >= 5 && eps.length >= 20) credit("milestone-three-times-through", t)
	}
	for (const [id, items] of awards) add(id, items)
	for (const [id, n] of oldWishes) counts[id].historicalHave = n
	add("milestone-thousand-episodes", tracked, tracked.length >= 25 ? totalEpisodes : 0)
	return { ...counts, ...calendar(titles, joined, now, localDay) }
}
const week = (day: number) => Math.floor((day + 3) / 7)
function calendar(titles: Title[], joined: number, now: number, localDay: (at: number) => number) {
	const result: Counts = {}
	const put = (id: string, have: number, items: Title[] = []) => {
		result[id] = { have, titles: items.slice(-5).map((t) => t.key) }
	}
	const scored = titles.filter((t) => t.score)
	const watched = titles.flatMap((t) =>
		(t.watches ?? []).flatMap((w) => (w.day == null ? [] : [{ t, day: w.day }])),
	)
	const events = [...watched, ...scored.map((t) => ({ t, day: localDay(t.at) }))].sort(
		(a, b) => a.day - b.day,
	)
	const weeks = groups(events, (r) => week(r.day))
	let longest = 0
	for (const start of weeks.keys()) {
		const options: string[][] = []
		// Forty is the final step. Reassign a previous week's pick when that keeps a streak alive.
		for (let w = start; weeks.has(w) && options.length < 40; w++) {
			options.push([...new Set(weeks.get(w)!.map((r) => r.t.key))])
			if (distinct(options) < options.length) break
			longest = Math.max(longest, options.length)
		}
		if (longest === 40) break
	}
	put("time-week-by-week", longest)
	const date = (day: number) => new Date(day * DAY)
	const month = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth()
	const months = new Set(events.map((r) => month(date(r.day))))
	put(
		"milestone-a-decade-together",
		Number(
			[...months].some((m) =>
				Array.from({ length: 120 }, (_, i) => m + i).every((x) => months.has(x)),
			),
		),
	)
	const years = groups(scored, (t) => date(localDay(t.at)).getUTCFullYear())
	put(
		"time-every-month",
		[...years.values()].filter(
			(items) => size(items.map((t) => date(localDay(t.at)).getUTCMonth())) === 12,
		).length,
	)
	let yearsActive = 0
	for (let y = 1; joined > 0; y++) {
		const d = date(localDay(joined))
		d.setUTCFullYear(d.getUTCFullYear() + y)
		if (
			+d > localDay(now) * DAY ||
			[...months].filter((m) => m >= month(d) - 12 && m < month(d)).length < 2
		)
			break
		yearsActive++
	}
	put("time-still-here", yearsActive)
	for (const [id, min, filter] of [
		[
			"cozy-winter",
			3,
			(t: Title, m: number) => [11, 0, 1].includes(m) && t.moods?.includes("feelgood"),
		],
		[
			"summer-romance",
			3,
			(t: Title, m: number) => [5, 6, 7].includes(m) && t.moods?.includes("romance"),
		],
		["scary-october", 5, (t: Title, m: number) => m === 9 && t.genres?.includes("Horror")],
	] as const) {
		const byYear = groups(
			watched.filter((r) => filter(r.t, date(r.day).getUTCMonth())),
			(r) => date(r.day).getUTCFullYear() + Number(date(r.day).getUTCMonth() === 11),
		)
		const hits = [...byYear.values()].filter((items) => size(items.map((r) => r.t.key)) >= min)
		put(
			"time-" + id,
			hits.length,
			hits.flat().map((r) => r.t),
		)
	}
	let seasons = 0
	for (const items of groups(watched, (r) => date(r.day).getUTCFullYear()).values()) {
		const bySeason = groups(items, (r) => Math.floor(((date(r.day).getUTCMonth() + 1) % 12) / 3))
		function cover(s: number, used: Set<string>, moods: Set<string>): boolean {
			if (s === 4) return true
			for (const { t } of bySeason.get(s) ?? []) {
				if (used.has(t.key)) continue
				for (const mood of t.moods ?? [])
					if (
						!moods.has(mood) &&
						cover(s + 1, new Set([...used, t.key]), new Set([...moods, mood]))
					)
						return true
			}
			return false
		}
		if (bySeason.size === 4 && cover(0, new Set(), new Set())) seasons++
	}
	put("time-four-seasons", seasons)
	return result
}
