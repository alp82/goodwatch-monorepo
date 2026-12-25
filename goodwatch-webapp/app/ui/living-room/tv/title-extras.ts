import {
	type StreamingHint,
	hintDay,
	hintSite,
	isOwnedHint,
	siteLabel,
} from "~/domain/streaming-hint"
import type { MovieResult, ShowResult } from "~/server/types/details-types"
import type { TitleInput } from "~/ui/fingerprint/fingerprintText"
import { type LetterboxdFields, letterboxdScore, letterboxdStars } from "~/utils/letterboxd"
import { brandName, getShorterProviderLabel, ignoredProviders } from "~/utils/streaming-links"

export type TvOffer = {
	id: number
	name: string
	type: string
	/** The title at the service. For a hint the service's front page, and null when there is none to open. */
	url: string | null
	/** The service's logo, a TMDB path, when the catalog has one. */
	logo?: string | null
	/** Set when a streaming hint and not an offer says so (docs/streaming-hints.md). */
	hint?: StreamingHint
}

/** The source scores as the title page shows them (ui/details/hero/RatingChips.tsx); null where there is none. */
export type TvSourceScores = {
	imdb: string | null
	mc: string | null
	mcUser: string | null
	rt: string | null
	rtUser: string | null
	/** Letterboxd's stars with one decimal. Movies only. */
	lb: string | null
	lbCount: number | null
}

export type TvTitleExtras = {
	country: string
	offers: TvOffer[]
	trailer: string | null
	fingerprint: TitleInput | null
	/** What the title screen tells beyond the card: the synopsis, the genres and every source score. */
	facts?: {
		synopsis: string | null
		genres: string[]
		scores: TvSourceScores
	}
}

/** A score as its chip writes it, or null when the site has none. 0 is a real score: 0% from 500 ratings is shown. */
function shown(score: number | null | undefined, format: (score: number) => string): string | null {
	return score == null ? null : format(score)
}

/** The source scores of a title's details, as the title page's chips write them. */
export function sourceScores(
	d: Pick<
		MovieResult["details"],
		| "imdb_user_score_original"
		| "metacritic_meta_score_original"
		| "metacritic_user_score_original"
		| "rotten_tomatoes_tomato_score_original"
		| "rotten_tomatoes_audience_score_original"
	> &
		LetterboxdFields,
	mediaType: "movie" | "show",
): TvSourceScores {
	const lb = letterboxdScore({ mediaType, details: d })
	return {
		imdb: shown(d.imdb_user_score_original, (n) => n.toFixed(1)),
		mc: shown(d.metacritic_meta_score_original, (n) => String(Math.floor(n))),
		mcUser: shown(d.metacritic_user_score_original, (n) => n.toFixed(1)),
		rt: shown(d.rotten_tomatoes_tomato_score_original, (n) => `${Math.floor(n)}%`),
		rtUser: shown(d.rotten_tomatoes_audience_score_original, (n) => `${Math.floor(n)}%`),
		lb: lb && letterboxdStars(lb.stars),
		lbCount: lb?.count ?? null,
	}
}

/** A streaming hint as a row among the offers. */
const hintOffer = (hint: StreamingHint): TvOffer => ({
	id: hint.service.id,
	name: hint.service.name,
	type: hint.type,
	url: hintSite(hint),
	logo: hint.service.logo || null,
	hint,
})

/** The Watch key's words. A hint's key names the site it opens, since that isn't the title's own page. */
export const watchWords = ({ name, hint, url }: TvOffer) =>
	`Watch on ${hint && url ? siteLabel(url) : name}`

/** The Watch key's face. A hint's address stands alone: the desktop's row of keys has no room for more. */
export const watchKeyWords = (offer: TvOffer) =>
	offer.hint && offer.url ? `${siteLabel(offer.url)} \u2197` : watchWords(offer)

/** What stands at the end of a hint's row without a link: the premiere's day, or nothing once it is out. */
export const hintFrom = (hint: StreamingHint) => {
	const day = hintDay(hint)
	return day && `from ${day}`
}

/** Only catalog offer URLs may claim to open a provider. Missing links remain on Where to watch. */
export function directOffers(
	media: Pick<
		MovieResult | ShowResult,
		"streaming_availabilities" | "streaming_services" | "streaming_hint"
	>,
): TvOffer[] {
	const hint = media.streaming_hint
	const offers = (media.streaming_availabilities ?? []).flatMap((offer) => {
		const service = media.streaming_services?.find((s) => s.tmdb_id === offer.streaming_service_id)
		if (!service || ignoredProviders.includes(service.tmdb_id) || !offer.stream_url) return []
		try {
			const url = new URL(offer.stream_url)
			if (url.protocol !== "https:" && url.protocol !== "http:") return []
		} catch {
			return []
		}
		const name = brandName(getShorterProviderLabel(service.name))
		return [
			{
				id: service.tmdb_id,
				// Beside the hint, "HBO Max Amazon Channel" is another service and keeps its full name.
				name: name === hint?.service.name ? service.name : name,
				type: offer.streaming_type,
				url: offer.stream_url,
				logo: service.logo || null,
			},
		]
	})
	return hint ? [...offers, hintOffer(hint)] : offers
}

const ownedBy = (mine: readonly { id: number }[]) => {
	const ids = mine.map((service) => service.id)
	return (offer: TvOffer) => (offer.hint ? isOwnedHint(offer.hint, ids) : ids.includes(offer.id))
}

/** Prefer the viewer's subscription/free offers. Rental and purchase never masquerade as subscriptions. */
export function primaryOffer(
	offers: readonly TvOffer[],
	mine: readonly { id: number }[],
): TvOffer | null {
	const streaming = offers.filter(
		(o) => o.url && ["flatrate", "flatrate_and_buy", "free", "ads"].includes(o.type),
	)
	return streaming.find(ownedBy(mine)) ?? streaming[0] ?? null
}

/**
 * The rows of a title screen's Where to watch: the streaming offers, the viewer's own services first, one per
 * service, three of them; with more than three, two and a row to all of them on the title's page (`more`). Rental
 * and purchase are on that page only. Without any, the row to the page alone.
 */
export function whereRows(
	offers: readonly TvOffer[],
	mine: readonly { id: number }[],
): { rows: TvOffer[]; more: boolean } {
	const owned = ownedBy(mine)
	const seen = new Set<string>()
	const streaming = offers
		.filter((o) => ["flatrate", "flatrate_and_buy", "free", "ads"].includes(o.type))
		.sort((a, b) => Number(owned(b)) - Number(owned(a)))
		.filter((o) => {
			if (seen.has(o.name)) return false
			seen.add(o.name)
			return true
		})
	if (streaming.length > 3) return { rows: streaming.slice(0, 2), more: true }
	return { rows: streaming, more: streaming.length === 0 }
}
