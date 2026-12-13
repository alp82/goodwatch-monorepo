// The recap's fun facts (owner Q111, Q113): each counted from a member's own, careful actions in the year, and null when
// its data is thin so the card is skipped. Pure; buildRecap (model.ts) calls them and the result is frozen with the
// recap. `mine` is the year's hand scores (imports and bulk minutes already left out); watches leave out imports, and
// each fact here also leaves out one-press Seen. Dates are UTC.
import type { MoodKey } from "../../domain/moods.ts"
import type { RecapWatch, TitleFact } from "./model.ts"

type Score = { key: string; score: number; at: number }
type Facts = ReadonlyMap<string, TitleFact>

const DAY = 86_400_000
const yearStart = (year: number) => Date.UTC(year, 0, 1)
const inYear = (at: number, year: number) => at >= yearStart(year) && at < yearStart(year + 1)
const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10)
const noon = (d: string) => Date.parse(d + "T12:00:00Z")
/** A watch the member logged themselves: a one-press Seen marks many titles at once. */
const careful = (w: RecapWatch) => w.origin !== "seen"
const byScore = (a: Score, b: Score) => b.score - a.score || b.at - a.at

export type Personality = "cheerleader" | "critic" | "wildcard" | "whisperer" | "compass"

/** How you score next to Everyone, over 10+ titles with 1,000+ votes behind Everyone's score. */
export function personalityOf(mine: Score[], facts: Facts) {
	const dist = Array.from({ length: 10 }, () => 0)
	for (const s of mine) if (s.score >= 1 && s.score <= 10) dist[s.score - 1]++
	const pairs = mine.flatMap((s) => {
		const f = facts.get(s.key)
		return f?.everyone != null && (f.everyoneVotes ?? 0) >= 1000
			? [{ you: s.score, everyone: f.everyone }]
			: []
	})
	if (pairs.length < 10) return null
	const gaps = pairs.map((p) => p.you * 10 - p.everyone)
	const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
	const signed = gaps.reduce((a, b) => a + b, 0) / gaps.length
	const spread = gaps.reduce((a, b) => a + Math.abs(b), 0) / gaps.length
	const label: Personality =
		signed >= 8
			? "cheerleader"
			: signed <= -8
				? "critic"
				: spread >= 18
					? "wildcard"
					: spread < 10
						? "whisperer"
						: "compass"
	return {
		label,
		dist,
		signed: Math.round(signed),
		spread: Math.round(spread),
		tens: dist[9],
		/** The averages over the compared titles, out of 10 with one decimal. */
		you: Math.round(mean(pairs.map((p) => p.you)) * 10) / 10,
		everyone: Math.round(mean(pairs.map((p) => p.everyone))) / 10,
	}
}

/** The title furthest from Everyone: 30+ points apart, 5,000+ votes behind Everyone's score. */
export function hotTakeOf(mine: Score[], facts: Facts) {
	let best: { key: string; mine: number; everyone: number; gap: number } | null = null
	for (const s of mine) {
		const f = facts.get(s.key)
		if (f?.everyone == null || (f.everyoneVotes ?? 0) < 5000) continue
		const gap = Math.abs(s.score * 10 - f.everyone)
		if (gap >= 30 && (!best || gap > best.gap))
			best = { key: s.key, mine: s.score, everyone: Math.round(f.everyone), gap }
	}
	return best && { key: best.key, mine: best.mine, everyone: best.everyone }
}

/** The decade most of the year's titles came from, over 10+ dated titles. */
export function decadeOf(mine: Score[], facts: Facts) {
	const counts = new Map<number, number>()
	const years: number[] = []
	for (const s of mine) {
		const y = facts.get(s.key)?.year
		if (!y) continue
		years.push(y)
		const d = Math.floor(y / 10) * 10
		counts.set(d, (counts.get(d) ?? 0) + 1)
	}
	if (years.length < 10) return null
	const [decade, count] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]
	return {
		decade,
		count,
		average: Math.round(years.reduce((a, b) => a + b, 0) / years.length),
		decades: [...counts].sort((a, b) => a[0] - b[0]),
	}
}

/** Countries and languages of the year's titles, 3+ countries; the most visited beyond the US and `home`. */
export function passportOf(mine: Score[], facts: Facts, home: string | null) {
	const counts = new Map<string, number>()
	const languages = new Set<string>()
	for (const s of mine) {
		const f = facts.get(s.key)
		for (const c of new Set(f?.countries ?? [])) counts.set(c, (counts.get(c) ?? 0) + 1)
		if (f?.language && f.language !== "xx") languages.add(f.language)
	}
	if (counts.size < 3) return null
	const sorted = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
	const away = sorted.find(([c]) => c !== "US" && c !== home)
	return {
		countries: counts.size,
		languages: languages.size,
		stamps: sorted.slice(0, 6).map(([code, count]) => ({ code, count })),
		abroad: away ? { code: away[0], count: away[1] } : null,
		home,
	}
}

/** Every trope on 3+ of the 8+ titles, most frequent first: the tropes whose catalog share the trope card needs. */
export function tropeCandidates(
	mine: { key: string; score: number }[],
	byTitle: ReadonlyMap<string, readonly string[]>,
) {
	const counts = new Map<string, number>()
	for (const s of mine)
		if (s.score >= 8)
			for (const t of new Set(byTitle.get(s.key) ?? [])) counts.set(t, (counts.get(t) ?? 0) + 1)
	return [...counts]
		.filter(([, n]) => n >= 3)
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.map(([t]) => t)
}

/** A trope in more than 1 of 20 catalog titles ("Foreshadowing") says nothing about a member. */
const COMMON_TROPE = 0.05

/**
 * The trope the year's 8+ titles share far more often than the catalog: in 3+ of them, weighted by rarity. `share` is
 * each trope's fraction of catalog titles that carry tropes; tropes it lacks are left out.
 */
export function tropeOf(
	mine: Score[],
	tropes: { byTitle: ReadonlyMap<string, readonly string[]>; share: ReadonlyMap<string, number> },
) {
	const loved = mine.filter((s) => s.score >= 8)
	const titles = new Map<string, Score[]>()
	for (const s of loved)
		for (const t of new Set(tropes.byTitle.get(s.key) ?? []))
			titles.set(t, [...(titles.get(t) ?? []), s])
	let best: { name: string; with: Score[]; weight: number } | null = null
	for (const [name, list] of titles) {
		const share = tropes.share.get(name)
		if (list.length < 3 || !share || share > COMMON_TROPE) continue
		const weight = list.length * Math.log(1 / share)
		if (!best || weight > best.weight || (weight === best.weight && name < best.name))
			best = { name, with: list, weight }
	}
	if (!best) return null
	return {
		name: best.name,
		count: best.with.length,
		loved: loved.length,
		keys: [...best.with]
			.sort(byScore)
			.slice(0, 3)
			.map((s) => s.key),
	}
}

/** A trope description's opening line for a card: the first plain sentence, never a teaser or a question. */
export function firstSentence(text: string) {
	const sentences = text
		.replace(/\s+/g, " ")
		.trim()
		.split(/(?<=[.!?])\s(?=[A-Z"])/)
	const line = sentences.find((x) => x.length >= 45 && !x.endsWith("?") && x !== x.toUpperCase())
	if (!line) return null
	return line.length <= 150 ? line : line.slice(0, line.lastIndexOf(" ", 147)) + "…"
}

/** The 8+ title the fewest people rated on IMDb, between 50 and 25,000 ratings. */
export function gemOf(mine: Score[], facts: Facts) {
	let gem: { key: string; score: number; votes: number } | null = null
	for (const s of mine) {
		const v = facts.get(s.key)?.imdbVotes
		if (s.score < 8 || v == null || v < 50 || v >= 25000) continue
		if (!gem || v < gem.votes || (v === gem.votes && s.score > gem.score))
			gem = { key: s.key, score: s.score, votes: v }
	}
	return gem
}

/** First in line: the soonest a title out this year was first seen (hand score or watch), within 3 weeks of release. */
export function fastOf(mine: Score[], watches: RecapWatch[], facts: Facts, year: number) {
	const first = new Map<string, number>()
	const see = (key: string, at: number) => first.set(key, Math.min(first.get(key) ?? at, at))
	for (const s of mine) see(s.key, s.at)
	for (const w of watches) if (careful(w)) see(w.key, w.at)
	let fast: { key: string; days: number } | null = null
	for (const [key, at] of first) {
		const r = facts.get(key)?.released
		if (r == null || !inYear(r, year) || at < r) continue
		const days = Math.floor((at - r) / DAY)
		if (days <= 21 && (!fast || days < fast.days || (days === fast.days && key < fast.key)))
			fast = { key, days }
	}
	return fast
}

/** The most UTC days in a row with a hand score or a watch, 3+; and active days per weekday, Monday first. */
export function streakOf(mine: Score[], watches: RecapWatch[], year: number) {
	const days = new Set(mine.map((s) => utcDay(s.at)))
	for (const w of watches) if (careful(w) && inYear(w.at, year)) days.add(utcDay(w.at))
	const sorted = [...days].sort()
	let best = { days: 0, from: "", to: "" }
	let run = { days: 0, from: "", to: "" }
	for (const d of sorted) {
		run =
			run.to && noon(d) - noon(run.to) === DAY
				? { ...run, days: run.days + 1, to: d }
				: { days: 1, from: d, to: d }
		if (run.days > best.days) best = run
	}
	if (best.days < 3) return null
	const weekdays = Array.from({ length: 7 }, () => 0)
	for (const d of sorted) weekdays[(new Date(noon(d)).getUTCDay() + 6) % 7]++
	return {
		days: best.days,
		from: noon(best.from),
		to: noon(best.to),
		weekday: weekdays.indexOf(Math.max(...weekdays)),
		weekdays,
	}
}

/** Secret card: exactly one 10 in the year, with Everyone's score for it out of 10. */
export function onlyTenOf(mine: Score[], facts: Facts) {
	const tens = mine.filter((s) => s.score === 10)
	if (tens.length !== 1) return null
	const everyone = facts.get(tens[0].key)?.everyone
	return { key: tens[0].key, everyone: everyone == null ? null : Math.round(everyone) / 10 }
}

/** Secret card: the latest show of 100+ episodes finished by rule 2 (hand-counted.ts) in the year. */
export function centurionOf(finished: { key: string; at: number }[], facts: Facts, year: number) {
	const done = finished
		.filter((f) => inYear(f.at, year) && (facts.get(f.key)?.episodes ?? 0) >= 100)
		.sort((a, b) => b.at - a.at)[0]
	return done ? { key: done.key, episodes: facts.get(done.key)?.episodes ?? 100 } : null
}

/**
 * Titles watched again: a film, or one episode of a show, logged on two or more UTC days with one of them in the year.
 * `times` is the most days one film or episode was watched.
 */
export function againOf(watches: RecapWatch[], year: number) {
	const days = new Map<string, Set<string>>()
	const thisYear = new Set<string>()
	for (const w of watches) {
		if (!careful(w) || (w.episode && !w.ep)) continue
		const id = w.episode ? `${w.key}|${w.ep}` : w.key
		days.set(id, (days.get(id) ?? new Set()).add(utcDay(w.at)))
		if (inYear(w.at, year)) thisYear.add(id)
	}
	const times = new Map<string, number>()
	for (const [id, d] of days) {
		if (d.size < 2 || !thisYear.has(id)) continue
		const key = id.split("|")[0]
		times.set(key, Math.max(times.get(key) ?? 0, d.size))
	}
	if (!times.size) return null
	const sorted = [...times].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
	return {
		count: times.size,
		top: { key: sorted[0][0], times: sorted[0][1] },
		keys: sorted.slice(0, 3).map(([key]) => key),
	}
}

/** The shortest and longest film of the year, over 5+ films with a runtime that are 30+ minutes apart. */
export function runtimeOf(mine: Score[], facts: Facts) {
	const films = mine.flatMap((s) => {
		const minutes = facts.get(s.key)?.runtime
		return s.key.startsWith("movie:") && minutes && minutes > 0 ? [{ key: s.key, minutes }] : []
	})
	if (films.length < 5) return null
	const sorted = [...films].sort((a, b) => a.minutes - b.minutes || a.key.localeCompare(b.key))
	const short = sorted[0]
	const long = sorted[sorted.length - 1]
	return long.minutes - short.minutes >= 30 ? { short, long } : null
}

/** Critics and audiences split by this many points or more. */
const BIG_SPLIT = 15
/** A critics' score from fewer reviews, or an audience score from fewer ratings, is too thin to split. */
const MIN_REVIEWS = 10
const MIN_RATINGS = 100

/**
 * Whose side you take where critics and audiences split by 15+ points: shown only when one side has 65%+ of 8+ such
 * titles. The example is the widest split where you sided with the winner.
 */
export function criticsOf(mine: Score[], facts: Facts) {
	const splits = mine.flatMap((s) => {
		const f = facts.get(s.key)
		if (
			f?.critics == null ||
			f.audience == null ||
			(f.criticReviews ?? 0) < MIN_REVIEWS ||
			(f.audienceVotes ?? 0) < MIN_RATINGS ||
			Math.abs(f.critics - f.audience) < BIG_SPLIT
		)
			return []
		const you = s.score * 10
		const dc = Math.abs(you - f.critics)
		const da = Math.abs(you - f.audience)
		if (dc === da) return []
		return [
			{
				key: s.key,
				mine: s.score,
				critics: Math.round(f.critics),
				audience: Math.round(f.audience),
				side: dc < da ? "critics" : "audience",
			} as const,
		]
	})
	if (splits.length < 8) return null
	const critics = splits.filter((x) => x.side === "critics").length
	const side = critics * 2 >= splits.length ? "critics" : "audience"
	const agree = side === "critics" ? critics : splits.length - critics
	if (agree / splits.length < 0.65) return null
	const example = splits
		.filter((x) => x.side === side)
		.sort((a, b) => Math.abs(b.critics - b.audience) - Math.abs(a.critics - a.audience))[0]
	const { side: _side, ...shown } = example
	return { side, agree, of: splits.length, example: shown }
}

/** The 3 moods most of the year's titles belong to, over 10+ titles that have a mood. */
export function moodsOf(mine: Score[], facts: Facts) {
	const counts = new Map<MoodKey, Score[]>()
	let of = 0
	for (const s of mine) {
		const moods = facts.get(s.key)?.moods ?? []
		if (moods.length) of++
		for (const m of moods) counts.set(m, [...(counts.get(m) ?? []), s])
	}
	if (of < 10) return null
	const top = [...counts]
		.sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
		.slice(0, 3)
	// Each mood shows its best-scored title not already shown by a mood above it.
	const used = new Set<string>()
	const moods = top.map(([key, list]) => {
		const ranked = [...list].sort(byScore)
		const title = (ranked.find((s) => !used.has(s.key)) ?? ranked[0]).key
		used.add(title)
		return { key, count: list.length, title }
	})
	return { of, moods }
}

/** Anime, when 5+ titles and at least a tenth of the year: the share in percent and the top 3. */
export function animeOf(mine: Score[], facts: Facts) {
	const anime = mine.filter((s) => facts.get(s.key)?.anime)
	if (anime.length < 5 || anime.length * 10 < mine.length) return null
	return {
		count: anime.length,
		share: Math.round((anime.length / mine.length) * 100),
		keys: [...anime]
			.sort(byScore)
			.slice(0, 3)
			.map((s) => s.key),
	}
}

/** TMDB budgets under this are typos ("2" for 2 million), not budgets. */
const REAL_BUDGET = 10_000
/** A box office under this is a missing figure, not a result. */
const REAL_REVENUE = 100_000
const films = (mine: Score[], facts: Facts) =>
	mine.flatMap((s) => {
		const f = facts.get(s.key)
		return s.key.startsWith("movie:") && f?.budget != null && f.budget >= REAL_BUDGET
			? [{ ...s, budget: f.budget, revenue: f.revenue ?? null }]
			: []
	})

/** The filmmaking the member watched: the summed budgets of 5+ films with a real budget, and the 3 priciest. */
export function budgetOf(mine: Score[], facts: Facts) {
	const list = films(mine, facts)
	if (list.length < 5) return null
	return {
		total: list.reduce((sum, f) => sum + f.budget, 0),
		films: list.length,
		keys: [...list]
			.sort((a, b) => b.budget - a.budget || a.key.localeCompare(b.key))
			.slice(0, 3)
			.map((f) => f.key),
	}
}

/** The cheapest gem: the 8+ film with the lowest real budget, under $5 million. */
export function cheapGemOf(mine: Score[], facts: Facts) {
	const gem = films(mine, facts)
		.filter((f) => f.score >= 8 && f.budget < 5_000_000)
		.sort((a, b) => a.budget - b.budget || b.score - a.score || a.key.localeCompare(b.key))[0]
	return gem ? { key: gem.key, budget: gem.budget, score: gem.score } : null
}

/** The priciest film: the biggest real budget among 5+ films with one. */
export function priciestOf(mine: Score[], facts: Facts) {
	const list = films(mine, facts)
	if (list.length < 5) return null
	const top = [...list].sort((a, b) => b.budget - a.budget || a.key.localeCompare(b.key))[0]
	return { key: top.key, budget: top.budget }
}

/** Box office you helped: the summed box office of 5+ films with a real figure, and the 3 biggest. */
export function boxOfficeOf(mine: Score[], facts: Facts) {
	const earned = films(mine, facts).flatMap((f) =>
		f.revenue != null && f.revenue >= REAL_REVENUE ? [{ key: f.key, revenue: f.revenue }] : [],
	)
	if (earned.length < 5) return null
	return {
		total: earned.reduce((sum, f) => sum + f.revenue, 0),
		keys: [...earned]
			.sort((a, b) => b.revenue - a.revenue || a.key.localeCompare(b.key))
			.slice(0, 3)
			.map((f) => f.key),
	}
}

/** The little film that could: the film that made back its real budget the most times, 10+, with $1 million+. */
export function littleFilmOf(mine: Score[], facts: Facts) {
	const best = films(mine, facts)
		.flatMap((f) =>
			f.revenue != null && f.revenue >= 1_000_000
				? [{ key: f.key, times: f.revenue / f.budget }]
				: [],
		)
		.sort((a, b) => b.times - a.times || a.key.localeCompare(b.key))[0]
	return best && best.times >= 10 ? { key: best.key, times: Math.round(best.times) } : null
}

/** Blockbusters cost this much or more; indies less than INDIE. Budgets between count for neither end. */
const BLOCKBUSTER = 100_000_000
const INDIE = 10_000_000
/** Blockbuster or indie: the end of the budget scale 60%+ of 8+ such films sit on; `share` in percent. */
export function blockbusterOf(mine: Score[], facts: Facts) {
	const list = films(mine, facts)
	const big = list.filter((f) => f.budget >= BLOCKBUSTER).length
	const small = list.filter((f) => f.budget < INDIE).length
	if (big + small < 8 || big === small) return null
	const side = big > small ? ("blockbuster" as const) : ("indie" as const)
	const share = Math.round((Math.max(big, small) / (big + small)) * 100)
	return share >= 60 ? { side, share } : null
}
