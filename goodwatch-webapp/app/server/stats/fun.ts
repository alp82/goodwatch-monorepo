// Patterns across members for the Community Overview, counted with the /stats snapshot (fun.server.ts reads what this
// needs; compute.server.ts runs it once a day). Pure, so plain Node runs its tests.
//
// - Tropes: per member, the average gap between their scores on titles with a trope and their usual (the average of all
//   their scores). A trope counts with MIN_AVERAGE_MEMBERS members who scored three or more of its titles and
//   MIN_TROPE_TITLES such titles; "up" is the widest positive gap that most members share, "down" the widest negative one.
//   Its posters are titles that play it straight and that MIN_TITLE_MEMBERS or more members scored.
// - Taste: per member, how their scores follow each fingerprint attribute (Pearson r over MIN_FINGERPRINT_SCORES or more
//   fingerprinted scores). Only members who share their Taste with everyone are drawn, and only bins of members leave
//   this module, never one member's value. Three attributes: the one almost everyone rewards, the one that splits the
//   room, the one most punish.
// Everyone who scored counts in the totals, private members included (owner, 2026-12-18).
import type { FunTaste, FunTrope, MemberFun, StatsTitle } from "../../domain/stats/snapshot.ts"
import { FUN_BINS, FUN_REACH } from "../../domain/stats/snapshot.ts"
import { MIN_AVERAGE_MEMBERS, MIN_TITLE_MEMBERS, type Counts } from "./members.ts"

/** Scores a member needs before their usual counts. */
export const MIN_MEMBER_SCORES = 20
/** Fingerprinted scores a member needs before their taste is drawn. */
export const MIN_FINGERPRINT_SCORES = 30
/** Titles of a trope that members must have scored for it to count. */
export const MIN_TROPE_TITLES = 15
/** A member's titles with a trope before their gap counts. */
const MIN_MEMBER_TROPE_TITLES = 3
/** Shares that make a trope one members win over to (at least) or one they don't (at most). */
const UP_SHARE = 0.6
const DOWN_SHARE = 0.45
/** A correlation past this counts as a member rewarding (or punishing) an attribute. */
const LEAN = 0.1
const TROPE_POSTERS = 4
const TROPE_CANDIDATES = 24

/** "movie-603". */
export type TitleKey = string
export type Score = { userId: string; type: "movie" | "show"; tmdbId: number; score: number }
/** Which titles carry a trope, and whether one plays it straight. */
export type TropeCarriers = {
	has: (key: TitleKey) => boolean
	straight: (key: TitleKey) => boolean
}

export const keyOf = (s: { type: "movie" | "show"; tmdbId: number }): TitleKey =>
	`${s.type}-${s.tmdbId}`

export function pearson(xs: number[], ys: number[]): number | null {
	const n = xs.length
	if (n < 2) return null
	const mx = xs.reduce((a, b) => a + b, 0) / n
	const my = ys.reduce((a, b) => a + b, 0) / n
	let sxy = 0
	let sxx = 0
	let syy = 0
	for (let i = 0; i < n; i++) {
		const dx = xs[i] - mx
		const dy = ys[i] - my
		sxy += dx * dy
		sxx += dx * dx
		syy += dy * dy
	}
	return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null
}

/** Correlations as members per bin, FUN_BINS bins from -FUN_REACH to FUN_REACH; values past the reach land at the ends. */
export function bin(rs: number[]): number[] {
	const bins = Array.from({ length: FUN_BINS }, () => 0)
	for (const r of rs) {
		const clipped = Math.max(-FUN_REACH, Math.min(FUN_REACH, r))
		bins[Math.min(FUN_BINS - 1, Math.floor(((clipped + FUN_REACH) / (2 * FUN_REACH)) * FUN_BINS))]++
	}
	return bins
}

function byMember(scores: Score[]) {
	const out = new Map<string, Score[]>()
	for (const s of scores) {
		if (!(s.score >= 1 && s.score <= 10)) continue
		const list = out.get(s.userId) ?? []
		list.push(s)
		out.set(s.userId, list)
	}
	return out
}

/**
 * Taste strips: `prints` holds each fingerprinted title's values in `keys` order; `worded` says which attributes have
 * a phrase for a sentence (the craft ones don't). Null below MIN_AVERAGE_MEMBERS drawn members.
 */
export function tasteStrips(
	scores: Score[],
	counts: Counts,
	prints: Map<TitleKey, ArrayLike<number>>,
	keys: readonly string[],
	worded: (key: string) => boolean,
): MemberFun["taste"] {
	const perKey = keys.map(() => [] as number[])
	let drawn = 0
	for (const [member, list] of byMember(scores)) {
		if (!counts(member, "taste")) continue
		const rated = list.flatMap((s) => {
			const print = prints.get(keyOf(s))
			return print ? [{ print, score: s.score }] : []
		})
		if (rated.length < MIN_FINGERPRINT_SCORES) continue
		drawn++
		const ys = rated.map((x) => x.score)
		keys.forEach((_, k) => {
			const r = pearson(
				rated.map((x) => x.print[k] ?? 0),
				ys,
			)
			if (r !== null) perKey[k].push(r)
		})
	}
	if (drawn < MIN_AVERAGE_MEMBERS) return null
	const rows = keys
		.map((key, k) => {
			const rs = perKey[k]
			const sorted = [...rs].sort((a, b) => a - b)
			return {
				key,
				rs,
				median: sorted[sorted.length >> 1] ?? 0,
				rewards: rs.filter((r) => r > LEAN).length / Math.max(1, rs.length),
				punishes: rs.filter((r) => r < -LEAN).length / Math.max(1, rs.length),
			}
		})
		.filter((r) => r.rs.length >= MIN_AVERAGE_MEMBERS && worded(r.key))
	const shared = [...rows].sort((a, b) => b.median - a.median)[0]
	const punished = [...rows].sort((a, b) => a.median - b.median)[0]
	const split = rows
		.filter((r) => r !== shared && r !== punished)
		.sort((a, b) => Math.min(b.rewards, b.punishes) - Math.min(a.rewards, a.punishes))[0]
	if (!shared || !split || !punished) return null
	const strip = (r: (typeof rows)[number], role: FunTaste["role"]): FunTaste => ({
		key: r.key,
		role,
		rewards: r.rewards,
		punishes: r.punishes,
		bins: bin(r.rs),
	})
	return {
		members: drawn,
		strips: [strip(shared, "shared"), strip(split, "split"), strip(punished, "punished")],
	}
}

/** A trope's side before its titles are named: the candidate posters as keys, most scored first. */
export type TropeLeader = Omit<FunTrope, "titles"> & { keys: TitleKey[] }

/**
 * The trope members score most above their usual and the one most below it, with the titles to draw each by. Null
 * unless both exist.
 */
export function tropeLeaders(
	scores: Score[],
	tropes: { id: string; carriers: TropeCarriers }[],
): { up: TropeLeader; down: TropeLeader } | null {
	const members = byMember(scores)
	const usual = new Map<string, number>()
	const scorers = new Map<TitleKey, Set<string>>()
	for (const [member, list] of members) {
		if (list.length >= MIN_MEMBER_SCORES)
			usual.set(member, list.reduce((a, s) => a + s.score, 0) / list.length)
		for (const s of list) {
			const set = scorers.get(keyOf(s)) ?? new Set<string>()
			set.add(member)
			scorers.set(keyOf(s), set)
		}
	}
	const results = tropes.flatMap(({ id, carriers }) => {
		const gaps: number[] = []
		const titleGaps = new Map<TitleKey, number[]>()
		for (const [member, list] of members) {
			const mean = usual.get(member)
			if (mean === undefined) continue
			const hits = list.filter((s) => carriers.has(keyOf(s)))
			if (hits.length < MIN_MEMBER_TROPE_TITLES) continue
			gaps.push(hits.reduce((a, s) => a + s.score - mean, 0) / hits.length)
			for (const h of hits)
				titleGaps.set(keyOf(h), [...(titleGaps.get(keyOf(h)) ?? []), h.score - mean])
		}
		if (gaps.length < MIN_AVERAGE_MEMBERS || titleGaps.size < MIN_TROPE_TITLES) return []
		return [
			{
				id,
				carriers,
				gap: gaps.reduce((a, b) => a + b, 0) / gaps.length,
				above: gaps.filter((g) => g > 0).length / gaps.length,
				members: gaps.length,
				titleGaps,
			},
		]
	})
	const up = results.filter((r) => r.above >= UP_SHARE).sort((a, b) => b.gap - a.gap)[0]
	const down = results.filter((r) => r.above <= DOWN_SHARE).sort((a, b) => a.gap - b.gap)[0]
	if (!up || !down) return null
	const popularity = (k: TitleKey) => scorers.get(k)?.size ?? 0
	const leader = (r: typeof up, sign: 1 | -1): TropeLeader => ({
		id: r.id,
		above: r.above,
		members: r.members,
		keys: [...r.titleGaps]
			.filter(([k]) => popularity(k) >= MIN_TITLE_MEMBERS && r.carriers.straight(k))
			.filter(([, g]) => (sign * g.reduce((a, b) => a + b, 0)) / g.length > 0)
			.sort(([a], [b]) => popularity(b) - popularity(a))
			.slice(0, TROPE_CANDIDATES)
			.map(([k]) => k),
	})
	return { up: leader(up, 1), down: leader(down, -1) }
}

/**
 * Four posters for a trope: movies first (a show carries a trope in one episode as easily as in its premise), one per
 * franchise (the first word that isn't "The"), in the order given.
 */
export function tropePosters(keys: TitleKey[], named: Map<TitleKey, StatsTitle>): StatsTitle[] {
	const ordered = [
		...keys.filter((k) => k.startsWith("movie-")),
		...keys.filter((k) => k.startsWith("show-")),
	]
	const heads = new Set<string>()
	const out: StatsTitle[] = []
	for (const k of ordered) {
		const t = named.get(k)
		if (!t) continue
		const head = t.title
			.replace(/^the\s+/i, "")
			.split(/[\s:]+/)[0]
			.toLowerCase()
		if (heads.has(head)) continue
		heads.add(head)
		out.push(t)
		if (out.length === TROPE_POSTERS) break
	}
	return out
}
