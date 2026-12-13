// Leaderboard history (docs/implementation/community-badges/README.md, Leaderboards): where each shown row stood the
// period before, runs in the top three, and how far you are from the next place. The past periods are ranked by the
// same rules as today's boards (leaderboards.ts), with today's blocks, parts and opt-outs, so history never names
// anyone the board wouldn't. Pure, so the page and the tests share it.
import {
	type Board,
	type BoardMember,
	type BoardRow,
	CATEGORIES,
	type CategoryKey,
	type Range,
	type Tally,
	type Viewer,
	everyoneBoard,
	everyoneRanking,
	followingBoard,
	rangeOf,
} from "./leaderboards.ts"

/** How many periods back a board looks, for the top-three streak. */
export const HISTORY_PERIODS = 6

/** The starts of the `n` periods before the one starting at `start`, newest first. */
export function previousStarts(range: Range, start: number, n: number): number[] {
	const out: number[] = []
	let at = start
	for (let i = 0; i < n; i++) {
		at = rangeOf(range, at - 1).start
		out.push(at)
	}
	return out
}

/** A row's key on its board: its handle, or "" for your own row. */
export const rowKey = (r: Pick<BoardRow, "handle">) => r.handle ?? ""

/** `was` is the row's place the period before (null when it wasn't ranked); `streak` its periods in a row in the top three. */
export type PastMark = { was: number | null; streak: number }

export type Move = { kind: "up" | "down" | "same" | "new"; by: number }
/** A shown row's movement since the period before: none without history, New when it wasn't ranked then. */
export function moveOf(rank: number, mark: PastMark | undefined): Move | null {
	if (!mark) return null
	if (mark.was == null) return { kind: "new", by: 0 }
	if (mark.was === rank) return { kind: "same", by: 0 }
	return mark.was > rank
		? { kind: "up", by: mark.was - rank }
		: { kind: "down", by: rank - mark.was }
}

/**
 * For the Replay: how many rows each shown row starts away from its place now (positive: below it), ordering the rows
 * by where they stood the period before, rows that weren't ranked then last.
 */
export function replayOffsets(rows: BoardRow[], marks: Record<string, PastMark>): number[] {
	const order = rows
		.map((r, i) => ({ i, was: marks[rowKey(r)]?.was ?? Number.POSITIVE_INFINITY }))
		.sort((a, b) => a.was - b.was || a.i - b.i)
		.map((x) => x.i)
	return rows.map((_, i) => order.indexOf(i) - i)
}

/**
 * Marks for the rows a board shows, from the full rankings of the periods before (newest first). No past periods: no
 * marks, so a board's first period shows no movement.
 */
export function pastMarks(shown: BoardRow[], past: BoardRow[][]): Record<string, PastMark> {
	if (!past.length) return {}
	const ranks = past.map((rows) => new Map(rows.map((r) => [rowKey(r), r.rank])))
	const out: Record<string, PastMark> = {}
	for (const r of shown) {
		const key = rowKey(r)
		let streak = 0
		if (r.rank <= 3) {
			streak = 1
			for (const period of ranks) {
				const rank = period.get(key)
				if (rank == null || rank > 3) break
				streak++
			}
		}
		out[key] = { was: ranks[0].get(key) ?? null, streak }
	}
	return out
}

type Rules = {
	viewer: Viewer
	hidden: ReadonlySet<string>
	members: ReadonlyMap<string, BoardMember>
	/** The people the viewer follows (blocks already removed); null for a guest. */
	following: ReadonlySet<string> | null
}

export type ViewerBoards = {
	everyone: Record<CategoryKey, Board>
	following: Record<CategoryKey, ReturnType<typeof followingBoard>> | null
}

/** One range's boards as this viewer sees them: Everyone, and with follows the board among them. */
export function viewerBoards({
	tally,
	viewer,
	hidden,
	members,
	following,
}: Rules & { tally: Tally }): ViewerBoards {
	const everyone = {} as ViewerBoards["everyone"]
	const among = following && viewer.id ? ({} as NonNullable<ViewerBoards["following"]>) : null
	for (const c of CATEGORIES) {
		everyone[c.key] = everyoneBoard({ values: tally[c.key], part: c.part, viewer, hidden, members })
		if (among && following && viewer.id)
			among[c.key] = followingBoard({
				values: tally[c.key],
				part: c.part,
				viewer: { id: viewer.id, kind: "member" },
				following,
				hidden,
				members,
			})
	}
	return { everyone, following: among }
}

export type HistoryMarks = {
	/** No entry for a category whose Everyone board the period before was below the ten-member minimum. */
	everyone: Partial<Record<CategoryKey, Record<string, PastMark>>>
	following: Record<CategoryKey, Record<string, PastMark>> | null
}

/**
 * Where each shown row stood in the periods before, with the past periods ranked for this viewer by today's blocks,
 * parts and opt-outs. Null without history (the first period): the board then shows no movement and no Replay.
 */
export function historyMarks({
	past,
	boards,
	viewer,
	hidden,
	members,
	following,
}: Rules & {
	past: { start: number; tally: Tally }[] | null
	boards: ViewerBoards
}): HistoryMarks | null {
	if (!past?.length) return null
	const everyone = {} as HistoryMarks["everyone"]
	const among = boards.following ? ({} as NonNullable<HistoryMarks["following"]>) : null
	for (const c of CATEGORIES) {
		const board = boards.everyone[c.key]
		const shown = [
			...(board.state === "ok" ? board.rows : []),
			...(board.mine && !(board.state === "ok" && board.rows.some((r) => r.you))
				? [board.mine]
				: []),
		]
		// A past board below the ten-member minimum was never shown: it is no history and ends a run.
		const rankings: BoardRow[][] = []
		for (const p of past) {
			const input = { values: p.tally[c.key], part: c.part, viewer, hidden, members }
			if (everyoneBoard(input).state !== "ok") break
			rankings.push(everyoneRanking(input))
		}
		if (rankings.length) everyone[c.key] = pastMarks(shown, rankings)
		const now = boards.following?.[c.key]
		if (among && now && following && viewer.id) {
			const id = viewer.id
			among[c.key] = pastMarks(
				now.rows,
				past.map(
					(p) =>
						followingBoard({
							values: p.tally[c.key],
							part: c.part,
							viewer: { id, kind: "member" },
							following,
							hidden,
							members,
						}).rows,
				),
			)
		}
	}
	return { everyone, following: among }
}
