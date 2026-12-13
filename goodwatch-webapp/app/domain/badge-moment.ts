// The earned moment's rules that the page, the server and MCP share (badge spec, The earned moment and Sharing a
// badge). Pure and browser-safe.
import { amountWords } from "./badge-progress.ts"
import type { Rarity } from "./badges.ts"
import { badgeAccess, type ProfileVisibility } from "./profile.ts"

/** The step in the member's words: "25 titles", "1 country", "Year 3"; null for a one-step badge without a unit. */
export function stepWords(badge: { id: string; unit: string }, goal: number) {
	if (badge.id === "time-still-here") return "Year " + goal
	return badge.unit ? amountWords(badge.unit, goal) : null
}

/** A step as a heading, "Took a chance: 25 titles", or inside a sentence with `joiner` ", ". */
export const stepLabel = (name: string, words: string | null, joiner = ": ") =>
	words ? name + joiner + words : name

/** A badge's public page: the Badges tab with that badge open. Share copies it and See badge opens it. */
export const badgePath = (handle: string, badge: string) =>
	`/u/${handle}/badges/${encodeURIComponent(badge)}`

/** The badge's link preview, "the badge, big" (Q50). */
export const badgeCardPath = (handle: string, badge: string) =>
	`/og/badges/${handle}/${encodeURIComponent(badge)}.jpg`

/**
 * Whether a badge's page and link preview show the badge to a signed-out visitor: the step must exist and the member's
 * Badges part must be shared with everyone. Checked on every request, cached previews included, so hiding the part or
 * opting out takes effect at once. Badges no longer wait for the profile notice (Q88).
 */
export const previewShows = (visibility: ProfileVisibility, step: number) =>
	step > 0 && badgeAccess(visibility, "guest").read

/** The line MCP `rate_title` adds for new steps, so an assistant can tell the member. */
export function stepNote(steps: { name: string; words: string | null; rarity: Rarity }[]) {
	if (!steps.length) return undefined
	const each = steps.map((s) => `${stepLabel(s.name, s.words, ", ")} (${s.rarity})`)
	return `New badge step${steps.length > 1 ? "s" : ""}: ${each.join("; ")}. ${steps.length > 1 ? "They're" : "It's"} on the member's Badges tab.`
}
