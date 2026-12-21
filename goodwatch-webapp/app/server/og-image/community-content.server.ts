// What the cards of the Community pages show (CommunityCards.tsx), from the same public data the pages read: the
// Overview's cached week for /community, the guest's Activity feed for /community/activity, and the week's public
// ratings for the pair on /community/find. Read only. Every face, title and score here is already public on Activity.
// The week changes all the time, so the card store redraws these cards when they are an hour old and never serves one
// older than a day (og-image.server.tsx). Data that can't be loaded throws, so the generic card is served and nothing
// is stored; a week too thin to draw gives an empty list, which the card draws as the page's pitch.
// Plain Node runs the test on this file, so its imports are relative with the extension.
import { lastSevenDays } from "../../domain/activity.ts"
import type { ActivityItem, ActivityKind } from "../../domain/activity.ts"
import type { Face, RainCard } from "../community/overview.ts"
import type {
	OgCommunityContent,
	OgCommunityFace,
	OgRatingLine,
	OgScoreColumn,
	OgSameScorePair,
} from "../../ui/og-image/CommunityCards.tsx"
import type { CommunityCardPage } from "../../ui/og-image/copy.ts"

/** A public feed row: a member's face, what they did, and on which titles. */
export type CommunityRow = Face & { kind: ActivityKind; at: number; items: ActivityItem[] }

export interface CommunityCardDeps {
	now: number
	/** The Overview's week: public scores and score columns, index 0 holding the 1s. */
	week: () => Promise<{ scores: number[]; rain: RainCard[][] }>
	/** The week's newest public ratings, newest first (what a guest sees on Activity). */
	feed: () => Promise<CommunityRow[]>
	/** The week's public rows, for the Find pair. */
	publicWeek: () => Promise<CommunityRow[]>
	/** A member's picture (a data URI or an image URL, null for the initial) and colours. Never throws. */
	picture: (face: Face) => Promise<Omit<OgCommunityFace, "initial">>
}

/** The scores /community shows, high to low. */
export const CARD_SCORES = [10, 9, 8, 7, 6, 5]
/** Below this many columns with a poster, the week is too thin for the columns: the card shows the pitch. */
export const MIN_COLUMNS = 4
/** Posters per column the card can stack. */
const COLUMN_POSTERS = 3
/** Activity's lines, and the fewest that make a card. */
export const ACTIVITY_LINES = 5
export const MIN_LINES = 3
/** Find's pair needs the same score on at least this many titles. */
export const MIN_SAME = 3

const posterUrl = (path: string | null) =>
	!path ? null : /^https?:/.test(path) ? path : `https://image.tmdb.org/t/p/w185${path}`

async function face(f: Face, deps: CommunityCardDeps): Promise<OgCommunityFace> {
	return { initial: f.handle.charAt(0).toUpperCase(), ...(await deps.picture(f)) }
}

/** The columns of 10 down to 5, or none when fewer than MIN_COLUMNS have a poster. */
export function scoreColumns(week: { scores: number[]; rain: RainCard[][] }): OgScoreColumn[] {
	const columns = CARD_SCORES.map((score) => ({
		score,
		count: week.scores[score - 1] ?? 0,
		posters: (week.rain[score - 1] ?? [])
			.filter((c) => c.poster)
			.slice(0, COLUMN_POSTERS)
			.map((c) => ({ key: `${c.handle} ${c.href}`, src: posterUrl(c.poster) })),
	}))
	return columns.filter((c) => c.posters.length).length >= MIN_COLUMNS ? columns : []
}

/** The newest scored ratings, one per member so a burst doesn't fill the card; none when fewer than MIN_LINES. */
export function newestRatings(rows: CommunityRow[]) {
	const lines: { face: Face; score: number; title: string }[] = []
	const members = new Set<string>()
	for (const r of rows) {
		if (lines.length >= ACTIVITY_LINES) break
		if (r.kind !== "rated" || members.has(r.handle)) continue
		const item = r.items.find((i) => i.score != null)
		if (!item || item.score == null) continue
		members.add(r.handle)
		lines.push({
			face: { handle: r.handle, avatar: r.avatar },
			score: item.score,
			title: item.title,
		})
	}
	return lines.length >= MIN_LINES ? lines : []
}

/**
 * The two members whose public scores since `since` agree on the most titles (the same score on the same title), or
 * null when no pair has MIN_SAME. Ties go to the pair with more photos, then to the first in handle order, so the card
 * stays the same between redraws.
 */
export function sameScorePair(rows: CommunityRow[], since: number) {
	const byMember = new Map<string, { face: Face; scores: Map<string, number> }>()
	for (const r of rows) {
		if (r.kind !== "rated" || r.at < since) continue
		const member = byMember.get(r.handle) ?? {
			face: { handle: r.handle, avatar: r.avatar },
			scores: new Map(),
		}
		for (const i of r.items)
			if (i.score != null && !member.scores.has(i.href)) member.scores.set(i.href, i.score)
		byMember.set(r.handle, member)
	}
	const members = [...byMember.values()].sort((a, b) => a.face.handle.localeCompare(b.face.handle))
	const photos = (a: Face, b: Face) => (a.avatar?.url ? 1 : 0) + (b.avatar?.url ? 1 : 0)
	let best: { a: Face; b: Face; same: number } | null = null
	for (let i = 0; i < members.length; i++)
		for (let j = i + 1; j < members.length; j++) {
			const a = members[i]
			const b = members[j]
			let same = 0
			for (const [href, score] of a.scores) if (b.scores.get(href) === score) same++
			if (
				same >= MIN_SAME &&
				(!best ||
					same > best.same ||
					(same === best.same && photos(a.face, b.face) > photos(best.a, best.b)))
			)
				best = { a: a.face, b: b.face, same }
		}
	return best
}

/** The card of a Community page. Throws when its data can't be loaded. */
export async function communityCardContent(
	page: CommunityCardPage,
	deps: CommunityCardDeps,
): Promise<OgCommunityContent> {
	if (page === "overview")
		return { kind: "community", page, columns: scoreColumns(await deps.week()) }
	if (page === "activity") {
		const lines: OgRatingLine[] = await Promise.all(
			newestRatings(await deps.feed()).map(async (l) => ({
				face: await face(l.face, deps),
				handle: l.face.handle,
				score: l.score,
				title: l.title,
			})),
		)
		return { kind: "community", page, lines }
	}
	const best = sameScorePair(await deps.publicWeek(), lastSevenDays(deps.now))
	// Faces only: the pair's handles stay out of the card (owner Q18).
	const pair: OgSameScorePair | null = best && {
		faces: [await face(best.a, deps), await face(best.b, deps)],
		same: best.same,
	}
	return { kind: "community", page, pair }
}
