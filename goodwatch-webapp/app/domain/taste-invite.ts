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
