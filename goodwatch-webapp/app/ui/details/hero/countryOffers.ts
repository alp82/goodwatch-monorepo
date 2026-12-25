import { hintWords } from "~/domain/streaming-hint"
import type { MovieResult, ShowResult } from "~/server/types/details-types"
import { regionName } from "~/utils/display-names"
import {
	OFFER_TABS,
	type OfferTab,
	brandName,
	getShorterProviderLabel,
} from "~/utils/streaming-links"

type Media = MovieResult | ShowResult

/** "Not streaming in Germany", "Also for rent in 3 other countries". */
export const OFFER_VERB: Record<OfferTab, string> = {
	flatrate: "streaming",
	rent: "for rent",
	buy: "for sale",
}

export interface CountryCount {
	code: string
	name: string
	/** How many services the country has for the tab. */
	count: number
}

export type CountryService = { id: number; name: string; logoPath: string }

/** The countries that have the title for the tab, most services first, then by name. */
export function countriesWithOffers(media: Media, tab: OfferTab): CountryCount[] {
	return rankCountries(media.streaming_countries?.counts ?? {}, tab)
}

/** The countries with a count above zero for the tab, most first, then by name. Counts are per tab, in tab order. */
export function rankCountries(
	counts: Record<string, readonly number[]>,
	tab: OfferTab,
): CountryCount[] {
	const index = OFFER_TABS.indexOf(tab)
	return Object.entries(counts)
		.map(([code, counts]) => ({
			code,
			name: regionName(code),
			count: counts[index] ?? 0,
		}))
		.filter((c) => c.count > 0)
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** The three countries besides the current one with most services for the tab, with their services. */
export function topCountries(
	media: Media,
	tab: OfferTab,
	current: string,
): (CountryCount & { services: CountryService[] })[] {
	const catalog = new Map((media.streaming_services ?? []).map((s) => [s.tmdb_id, s]))
	return (media.streaming_countries?.top[tab] ?? [])
		.filter((c) => c.country_code !== current)
		.slice(0, 3)
		.map((c) => ({
			code: c.country_code,
			name: regionName(c.country_code),
			count: c.ids.length,
			services: toServices(c.ids, catalog),
		}))
}

/** The services of these ids that a catalog names, for their logos. */
export function toServices(
	ids: number[],
	catalog: ReadonlyMap<number, { name: string; logo: string }>,
): CountryService[] {
	return ids.flatMap((id) => {
		const s = catalog.get(id)
		return s
			? [
					{
						id,
						name: brandName(getShorterProviderLabel(s.name)),
						logoPath: s.logo,
					},
				]
			: []
	})
}

/** How long after a show's premiere missing offers more likely mean the source is late than that it isn't streaming. */
const PREMIERE_LAG_MS = 30 * 24 * 60 * 60 * 1000

export const NO_STREAMING_INFO = "No streaming info yet"

/**
 * True for a show that is about to premiere or did so in the last 30 days, in a country without any offer. The offer
 * source often lists a show days after its premiere, and some countries before others, so "Not streaming" would claim
 * more than is known.
 */
export function awaitsStreamingInfo(media: Media, country: string, now = Date.now()): boolean {
	if (media.mediaType !== "show" || !media.details.first_air_date) return false
	const premiere = new Date(media.details.first_air_date).getTime()
	if (Number.isNaN(premiere) || now - premiere > PREMIERE_LAG_MS) return false
	return !media.streaming_countries?.counts[country]?.some((count) => count > 0)
}

/** The hint that holds in the country, as the page names it: "On HBO Max", "On HBO Max from December 25". */
export function shownHint(
	media: Media,
	now = Date.now(),
): (CountryService & { words: string }) | null {
	const hint = media.streaming_hint
	if (!hint) return null
	const { id, name, logo } = hint.service
	const label = brandName(getShorterProviderLabel(name))
	return { id, name: label, logoPath: logo, words: hintWords(label, hint, now) }
}

export const plural = (count: number, word: string, words: string) =>
	`${count} ${count === 1 ? word : words}`
