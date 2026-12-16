import { agreement } from "../server/taste/member-match-formula.ts"
import { canSee, isOptedOut, type ProfileVisibility } from "./profile.ts"
import { GUEST_RATING_LIMIT } from "./taste-rules.ts"
import { MATCH_MIN_SHARED, matchTier } from "./profile-taste.ts"

export function inviteVisible(visibility: ProfileVisibility, blocked: boolean) {
	return !blocked && !isOptedOut(visibility) && canSee(visibility, "taste", "guest")
}

const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= 10
export function inviteDeck<T extends { key: string; score: number; votes: number }>(titles: T[]) {
	return titles
		.filter((t) => valid(t.score))
		.sort((a, b) => b.votes - a.votes || a.key.localeCompare(b.key))
}
export const inviteFull = (member: boolean, count: number) => !member && count >= GUEST_RATING_LIMIT

// Refill only the chosen slot. Unseen titles can come back after the rest.
export function advanceInvite<T>(deck: T[], slot: number, skip: boolean) {
	const remaining = deck.slice()
	const replacement = remaining.splice(4, 1)
	const [previous] = remaining.splice(slot, 1, ...replacement)
	if (skip) remaining.push(previous)
	return remaining
}

// Keep the four choices stable and offer the next page before recycling skips.
export function refillInvite<T>(deck: T[], skipped: number, more: T[]) {
	const at = Math.max(4, deck.length - skipped)
	return [...deck.slice(0, at), ...more, ...deck.slice(at)]
}

export function inviteMatch(pairs: readonly { score: number; yours: number }[]) {
	if (pairs.length < MATCH_MIN_SHARED) return null
	const percent = 100 * (agreement(pairs.map((t) => [t.score, t.yours])) ?? 0)
	return {
		percent,
		tier: matchTier(percent),
		close: pairs.filter((t) => Math.abs(t.score - t.yours) <= 1).length,
	}
}

// Use the profile tier boundaries on agreement only. Never present this as a vector match.
export function firstLook(theirs: number[], yours: number[]) {
	if (theirs.length !== 5 || yours.length !== 5 || ![...theirs, ...yours].every(valid)) return null
	const match = inviteMatch(theirs.map((score, i) => ({ score, yours: yours[i] })))

	return match && { tier: match.tier, close: match.close }
}

export const inviteQuestion = "How similar is our taste?"
export const inviteMessage = (handle: string) =>
	`@${handle} wants to know how similar your taste is. Score five titles to find out.`
export const inviteShare = (handle: string) => ({
	title: inviteQuestion,
	text: inviteMessage(handle),
})
export const resultShare = (handle: string, tier: string, count = 5) => ({
	title: inviteQuestion,
	text:
		count !== 5
			? `@${handle} and I compared ${count} scores — ${tier}. How similar is our taste?`
			: `My first look with @${handle} on five titles — ${tier}. Compare your taste with @${handle}.`,
	url: `https://goodwatch.app/u/${handle}/taste/invite`,
})

type ContrastSide = { id: string; attributes: { key: string }[]; image: unknown }
const sideNumber = (id: string) => Number(/^side-([1-8])$/.exec(id)?.[1] ?? 0)
/** Two taste groups as an address segment: "2-4" for side-2 and side-4. */
export const pairCode = (a: ContrastSide, b: ContrastSide) =>
	`${sideNumber(a.id)}-${sideNumber(b.id)}`
export function parsePairCode(code: string): [number, number] | null {
	const m = /^([1-8])-([1-8])$/.exec(code)
	return m && m[1] !== m[2] ? [Number(m[1]), Number(m[2])] : null
}

/**
 * Up to `max` pairs of a member's taste groups for the invitation's Contrasts picture: the headline pair (the two least
 * alike) first, then pairs sharing the fewest traits, using each group at most twice so the choices differ. Only
 * groups with a picture and a numbered id can be drawn.
 */
export function contrastPairs<S extends ContrastSide>(
	sides: S[],
	headline: { first: string; second: string } | null,
	max = 3,
): [S, S][] {
	const drawable = sides.filter((s) => s.image != null && sideNumber(s.id))
	const shared = (a: S, b: S) =>
		a.attributes.filter((x) => b.attributes.some((y) => y.key === x.key)).length
	const lead = (a: S, b: S) =>
		headline && [a.id, b.id].includes(headline.first) && [a.id, b.id].includes(headline.second)
			? 0
			: 1
	const candidates = drawable
		.flatMap((a, i) => drawable.slice(i + 1).map((b): [S, S] => [a, b]))
		.sort(
			([a, b], [c, d]) =>
				lead(a, b) - lead(c, d) ||
				shared(a, b) - shared(c, d) ||
				sides.indexOf(a) + sides.indexOf(b) - (sides.indexOf(c) + sides.indexOf(d)),
		)
	const uses = new Map<string, number>()
	const chosen: [S, S][] = []
	for (const pair of candidates) {
		if (chosen.length === max) break
		if (pair.some((s) => (uses.get(s.id) ?? 0) >= 2)) continue
		chosen.push(pair)
		for (const s of pair) uses.set(s.id, (uses.get(s.id) ?? 0) + 1)
	}
	return chosen
}
