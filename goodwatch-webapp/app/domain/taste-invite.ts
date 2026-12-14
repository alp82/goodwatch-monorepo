import { agreement } from "../server/taste/member-match-formula.ts"
import { canSee, isOptedOut, type ProfileVisibility } from "./profile.ts"
import { matchTier } from "./profile-taste.ts"

export function inviteVisible(visibility: ProfileVisibility, blocked: boolean) {
	return !blocked && !isOptedOut(visibility) && canSee(visibility, "taste", "guest")
}

const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= 10
export function inviteDeck<T extends { key: string; score: number; votes: number }>(titles: T[]) {
	return titles
		.filter((t) => valid(t.score))
		.sort((a, b) => b.votes - a.votes || a.key.localeCompare(b.key))
		.slice(0, 20)
}
export function swapTitle<T>(deck: T[], index: number) {
	if (deck.length <= 5) return deck
	const next = deck.slice(0, 5)
	next[index] = deck[5]
	return [...next, ...deck.slice(6), deck[index]]
}

// Use the profile tier boundaries on agreement only. Never present this as a vector match.
export function firstLook(theirs: number[], yours: number[]) {
	if (theirs.length !== 5 || yours.length !== 5 || ![...theirs, ...yours].every(valid)) return null
	const gaps = theirs.map((n, i) => Math.abs(n - yours[i]))
	const similarity = agreement(theirs.map((n, i) => [n, yours[i]])) ?? 0
	return { tier: matchTier(100 * similarity), close: gaps.filter((gap) => gap <= 1).length }
}

export const inviteQuestion = "How similar is our taste?"
export const inviteMessage = (handle: string) =>
	`@${handle} wants to know how similar your taste is. Score five titles to find out.`
export const inviteShare = (handle: string) => ({
	title: inviteQuestion,
	text: inviteMessage(handle),
})
export const resultShare = (handle: string, tier: string) => ({
	title: inviteQuestion,
	text: `My first look with @${handle} on five titles — ${tier}. Compare your taste with @${handle}.`,
	url: `https://goodwatch.app/u/${handle}/taste/invite`,
})
