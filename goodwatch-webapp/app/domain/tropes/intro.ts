import { openingOf } from "./opening"
import { proseOf } from "./prose"

const OPENING_READ = 900

/** The first paragraph that says something, cut at a sentence end; `raw` may stop mid-sentence. */
function openingOfRaw(raw: string): string | null {
	const para = raw
		.split(/\n\s*\n/)
		.map((p) => p.replace(/\s+/g, " ").trim())
		.find((p) => p.length > 60 && !/^(?:This|The following) (?:page|trope) /i.test(p))
	if (!para) return null
	// The read stops at OPENING_READ characters: the last paragraph's last sentence may be cut off.
	const cut = raw.length >= OPENING_READ && raw.replace(/\s+/g, " ").trim().endsWith(para)
	return openingOf(para, cut)
}

export interface TropeIntro {
	source: "goodwatch" | "tv-tropes"
	opening: string | null
	prose: string[]
}

/** One source for both layouts. Our descriptions are already editorial paragraphs. */
export function tropeIntro(raw: string, original?: string): TropeIntro {
	if (original?.trim()) {
		const prose = original.trim().split(/\n\s*\n/)
		return { source: "goodwatch", opening: openingOf(prose[0]), prose }
	}
	return {
		source: "tv-tropes",
		opening: openingOfRaw(raw.slice(0, OPENING_READ)),
		prose: proseOf(raw),
	}
}

export function showsTvTropesProse(intro: TropeIntro, layout: "full" | "short"): boolean {
	return (
		intro.source === "tv-tropes" &&
		(layout === "full" ? intro.prose.length > 0 : Boolean(intro.opening))
	)
}
