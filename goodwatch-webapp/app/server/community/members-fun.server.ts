// "Fun across members" on the Community Overview, read from the /stats snapshot (counted there once a day, never on a
// request): the trope members win over to and the one they don't, the taste most share and the one that splits them
// (snapshot.members.fun), the title everyone agrees on and the one nobody does, and where members part with IMDb.
// Everything is anonymous; server/stats/members.ts and fun.ts hold the privacy rules.
import type { MemberStats, StatsTitle } from "~/domain/stats/snapshot"
import { FAMILY_COLOR } from "~/domain/fingerprint-effects/palette"
import { FAMILY_KEYS } from "~/domain/fingerprint-families"
import { TROPES, groupOf, tropeUrlOf } from "~/domain/tropes/catalog"
import { tropePath } from "~/domain/tropes/destination"
import type { FamilyId } from "~/server/taste-portrait/view"
import { phrase } from "~/server/taste-portrait/words.server"
import { readStatsSnapshot } from "~/server/stats/stats.server"
import { titlePath } from "~/utils/helpers"

export type FunTitle = { title: string; poster: string | null; href: string }
export type FunTropeView = {
	label: string
	line: string
	say: string
	color: string
	href: string
	above: number
	members: number
	titles: FunTitle[]
}
export type FunTasteView = {
	key: string
	phrase: string
	color: string
	rewards: number
	punishes: number
	bins: number[]
}
export type RangeTitle = FunTitle & { low: number; high: number; average: number; members: number }
export type VersusTitle = FunTitle & { here: number; imdb: number }

export type MembersFun = {
	/** Members who scored anything, or null when the snapshot didn't count the patterns. */
	members: number | null
	tropes: { up: FunTropeView; down: FunTropeView } | null
	taste: { members: number; strips: FunTasteView[] } | null
	agree: { agreed: RangeTitle; split: RangeTitle } | null
	imdb: {
		below: VersusTitle[]
		above: VersusTitle[]
		showsTougher: boolean
		franchise: string | null
	} | null
}

const round1 = (n: number) => Math.round(n * 10) / 10

const titleOf = (t: StatsTitle): FunTitle => ({
	title: t.title,
	poster: t.poster,
	href: titlePath(t.type, t.tmdbId, t.title),
})

const familyOf = (key: string) =>
	(Object.keys(FAMILY_KEYS) as FamilyId[]).find((f) =>
		(FAMILY_KEYS[f] as readonly string[]).includes(key),
	) ?? "story"

function tropes(fun: MemberStats["fun"]): MembersFun["tropes"] {
	if (!fun?.tropes) return null
	const view = (side: NonNullable<typeof fun.tropes>["up"]): FunTropeView | null => {
		const trope = TROPES.find((t) => t.id === side.id)
		if (!trope) return null
		return {
			label: trope.label,
			line: trope.line,
			say: trope.say,
			color: groupOf(trope.group).color,
			href: tropePath(tropeUrlOf(trope.id)),
			above: side.above,
			members: side.members,
			titles: side.titles.map(titleOf),
		}
	}
	const up = view(fun.tropes.up)
	const down = view(fun.tropes.down)
	return up && down ? { up, down } : null
}

function taste(fun: MemberStats["fun"]): MembersFun["taste"] {
	if (!fun?.taste) return null
	return {
		members: fun.taste.members,
		strips: fun.taste.strips.map((s) => ({
			key: s.key,
			phrase: phrase(s.key),
			color: FAMILY_COLOR[familyOf(s.key)],
			rewards: s.rewards,
			punishes: s.punishes,
			bins: s.bins,
		})),
	}
}

function agree(m: MemberStats): MembersFun["agree"] {
	const ranged = (t: MemberStats["agreed"][number]): RangeTitle => ({
		...titleOf(t),
		average: round1(t.average),
		low: Math.max(1, Math.round(t.average - t.spread)),
		high: Math.min(10, Math.round(t.average + t.spread)),
		members: t.members,
	})
	return m.agreed[0] && m.split[0]
		? { agreed: ranged(m.agreed[0]), split: ranged(m.split[0]) }
		: null
}

function imdb(m: MemberStats): MembersFun["imdb"] {
	const versus = (t: MemberStats["belowImdb"][number]): VersusTitle => ({
		...titleOf(t),
		here: round1(t.average),
		imdb: round1(t.imdb),
	})
	const below = m.belowImdb.slice(0, 3).map(versus)
	const above = m.aboveImdb.slice(0, 2).map(versus)
	if (!below.length || !above.length) return null
	const shows = m.belowImdb.filter((t) => t.type === "show").length
	// A franchise: two or more of the titles members score above IMDb start with the same two words.
	const heads = m.aboveImdb.map((t) =>
		t.title
			.split(/[\s:]+/)
			.slice(0, 2)
			.join(" "),
	)
	const franchise =
		heads.find(
			(h, i) =>
				h.includes(" ") && heads.indexOf(h) === i && heads.filter((x) => x === h).length >= 2,
		) ?? null
	return { below, above, showsTougher: shows > m.belowImdb.length / 2, franchise }
}

/** The facts for the Overview, or null while the snapshot is being counted or when fewer than two facts exist. */
export async function membersFun(): Promise<MembersFun | null> {
	const snapshot = await readStatsSnapshot()
	if (!snapshot) return null
	const m = snapshot.members
	const fun: MembersFun = {
		members: m.fun?.members ?? null,
		tropes: tropes(m.fun),
		taste: taste(m.fun),
		agree: agree(m),
		imdb: imdb(m),
	}
	const facts = [fun.tropes, fun.taste, fun.agree, fun.imdb].filter(Boolean).length
	return facts >= 2 ? fun : null
}
