// The rolls the start page's HTML starts with (docs/implementation/start-page-redesign.md, "Page cache").
//
// A guest's page is stored and shared by everyone of a country (docs/page-cache.md: fresh for 30 minutes, then served
// stale while one render refreshes it), so a roll drawn per request would be whichever the storing request drew.
// Instead a guest's deal is seeded by the clock alone: every process renders the same first roll for the same
// 30 minutes, whoever asks and from wherever, and the stored page is simply that period's page. Right after hydration
// the browser deals anew from a seed of its own and the dice walks that deal; a visitor who already arrived on the
// stored roll moves on to the new deal's first they haven't (ui/start/roll useRoll). A member's page is never stored:
// their deal has a seed of its own, and their own rolls mixed in (one of them first about every other view).
//
// The page gets PAGE_ROLLS rolls: the first with its titles (it is drawn in the HTML), the rest as their tags only
// (the page reads each ahead of the roll that shows it, through /api/start/roll). A member's own rolls come whole.
//
// Framework-free with the deal passed in, so page-rolls.test.ts runs it as it is.
import type { Roll } from "../../domain/start-roll/roll.ts"

/** How long a guest's first roll stays the same: the page cache's fresh time. */
export const ROLL_PERIOD_MS = 30 * 60_000
/** How many rolls the page starts with. */
export const PAGE_ROLLS = 8
/** How many of them carry their titles. */
const TITLED = 1

/** The seed of a guest's deal: the period the clock is in, and nothing of the request. */
export const periodSeed = (now: number) => `period-${Math.floor(now / ROLL_PERIOD_MS)}`

export type DealPageRolls = (options: {
	seed: string
	count: number
	userId?: string | null
	titled?: number
}) => Promise<Roll[]>

/**
 * The page's rolls for a guest (`userId` null) or a member. Empty while there is no pool to deal from: the page then
 * goes out incomplete, shows popular titles, and asks for a deal itself. Never throws.
 */
export async function pageRolls(
	deal: DealPageRolls,
	userId: string | null,
	options: { now?: () => number; newSeed?: () => string } = {},
): Promise<Roll[]> {
	const now = options.now ?? Date.now
	const newSeed = options.newSeed ?? (() => Math.random().toString(36).slice(2, 10))
	try {
		return await deal({
			seed: userId ? newSeed() : periodSeed(now()),
			count: PAGE_ROLLS,
			userId,
			titled: TITLED,
		})
	} catch (error) {
		console.error("Start page: dealing the page's rolls failed", error)
		return []
	}
}
