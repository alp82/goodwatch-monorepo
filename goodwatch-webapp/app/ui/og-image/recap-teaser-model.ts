// Pure content model for the /recap Year-in-Numbers Open Graph teaser card (/og/u/<handle>/recap/<year>/teaser.jpg).
// Reads only figures from the story cards a signed-out visitor sees and never exposes the #1 title or its score.
import { MONTH_NAMES } from "../../domain/calendar.ts"
import type { ProfileVisibility } from "../../domain/profile.ts"
import { type RecapCard, type RecapData, recapReadable } from "../../server/recap/model.ts"

export interface OgRecapTeaserLine {
	n: string
	words: string
	/** Shorter words when `words` doesn't fit beside the figure. */
	short?: string
}

export interface OgRecapTeaserContent {
	kind: "recap-teaser"
	handle: string
	year: number
	/** Up to three real numbers from the member's saved recap. */
	lines: OgRecapTeaserLine[]
	/** Guest-visible story card count, for "Revealed in your N-card story". */
	cardCount: number
}

/** Whether a saved recap has real stats to draw the Year-in-Numbers teaser card. */
export function hasRecapTeaser(data: RecapData): boolean {
	return data.scored > 0
}

/**
 * Builds the Year-in-Numbers teaser card content for a saved recap from the story `cards` a signed-out visitor sees
 * (recapFor as guest), so it only teases figures the story itself shows. Returns null when the profile is opted out,
 * has no scored titles, or has no guest-visible cards. Never carries the #1 title key, name, or poster.
 */
export function buildRecapTeaserContent(
	handle: string,
	data: RecapData,
	visibility: ProfileVisibility,
	cards: readonly RecapCard[],
): OgRecapTeaserContent | null {
	if (!recapReadable("guest", visibility) || data.scored <= 0 || !cards.length) return null
	const card = <K extends RecapCard["kind"]>(kind: K) =>
		cards.find((c): c is Extract<RecapCard, { kind: K }> => c.kind === kind)

	const lines: OgRecapTeaserLine[] = [
		{
			n: data.scored.toLocaleString("en-US"),
			words: data.scored === 1 ? "title scored" : "titles scored",
		},
	]

	// The titles card carries minutes only when Hours is public.
	const minutes = card("titles")?.minutes ?? null
	const passport = card("passport")
	const decade = card("decade")?.fact
	if (passport) {
		lines.push({ n: String(passport.fact.countries), words: "countries" })
	} else if (minutes !== null && minutes >= 60) {
		const hours = Math.round(minutes / 60)
		lines.push({
			n: hours.toLocaleString("en-US"),
			words: hours === 1 ? "hour watched" : "hours watched",
		})
	} else if (decade && decade.decades.length >= 2) {
		lines.push({
			n: String(decade.decades.length),
			words: "decades explored",
		})
	}

	const months = card("months")?.months ?? []
	const peakCount = Math.max(...months, 0)
	if (peakCount > 0) {
		const peakMonth = MONTH_NAMES[months.indexOf(peakCount)]
		if (peakMonth) {
			lines.push({
				n: String(peakCount),
				words: `${peakCount === 1 ? "title" : "titles"} in ${peakMonth}`,
				short: `in ${peakMonth}`,
			})
		}
	}

	return {
		kind: "recap-teaser",
		handle,
		year: data.year,
		lines: lines.slice(0, 3),
		cardCount: cards.length,
	}
}
