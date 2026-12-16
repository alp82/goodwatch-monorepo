// Pure content model for the /recap Year-in-Numbers Open Graph teaser card (/og/u/<handle>/recap/<year>/teaser.jpg).
// Reads only saved recap counts that a signed-out visitor may see and never exposes the #1 title or its score.
import { MONTH_NAMES } from "../../domain/calendar.ts"
import { canSee, type ProfileVisibility } from "../../domain/profile.ts"
import { type RecapData, recapReadable } from "../../server/recap/model.ts"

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
 * Builds the Year-in-Numbers teaser card content for a saved recap. Returns null when the profile is opted out,
 * has no scored titles, or has no guest-visible cards. Never carries the #1 title key, name, or poster.
 */
export function buildRecapTeaserContent(
	handle: string,
	data: RecapData,
	visibility: ProfileVisibility,
	cardCount: number,
): OgRecapTeaserContent | null {
	if (!recapReadable("guest", visibility) || data.scored <= 0 || cardCount <= 0) return null

	const lines: OgRecapTeaserLine[] = [
		{
			n: data.scored.toLocaleString("en-US"),
			words: data.scored === 1 ? "title scored" : "titles scored",
		},
	]

	if (data.passport && data.passport.countries >= 3) {
		lines.push({ n: String(data.passport.countries), words: "countries" })
	} else if (canSee(visibility, "hours", "guest") && data.minutes >= 60) {
		const hours = Math.round(data.minutes / 60)
		lines.push({
			n: hours.toLocaleString("en-US"),
			words: hours === 1 ? "hour watched" : "hours watched",
		})
	} else if (data.decade && data.decade.decades.length >= 2) {
		lines.push({
			n: String(data.decade.decades.length),
			words: "decades explored",
		})
	}

	const peakCount = Math.max(...data.months, 0)
	if (peakCount > 0) {
		const peakMonth = MONTH_NAMES[data.months.indexOf(peakCount)]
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
		cardCount,
	}
}
