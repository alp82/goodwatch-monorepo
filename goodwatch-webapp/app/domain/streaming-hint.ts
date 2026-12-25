// A streaming hint: where another source than our offers says a title streams, for shows the offers list late
// (docs/streaming-hints.md). A hint looks like an offer and carries the tag "Premiere". It never counts as one:
// filters, Newly available, notifications, the title questions and structured data don't read it.
//
// `streamingHint` is the one place that decides whether a title has a hint in a country. Every page asks it.

import { MONTH_NAMES } from "./calendar.ts"
import { familyOf, utcDay } from "./new-on-services.ts"

const DAY_MS = 86_400_000
/** How long after the premiere a hint holds when the service's own offer never arrives. */
export const HINT_DAYS = 30
/** How long after the service's first offer in any country the hint holds in the others. */
export const OTHER_COUNTRY_DAYS = 4

/** The offer types that count as streaming: a film to rent on Apple TV says nothing about an Apple TV hint. */
const STREAM_TYPES: readonly string[] = ["flatrate", "flatrate_and_buy", "free", "ads"]

export interface HintService {
	/** The id whose logo and color stand for the service. */
	id: number
	/** Every id our catalog has for it, that one included. */
	ids: number[]
	/** As the offers write it: "HBO Max", "Prime". */
	name: string
	logo: string
	/** The service's front page, when we know it. */
	site: string | null
}

export type HintType = "flatrate" | "free" | "ads"

/** What a source claims about a title, as stored. */
export interface HintClaim {
	source: string
	service: HintService
	/** How the service offers the other shows of the title's network. */
	type: HintType
	/** The countries where the service carries other shows of the title's network. */
	countries: string[]
	/** The premiere (ms at midnight UTC): the later of the source's day and ours. */
	premiere: number
	/** The first day, from the premiere on, that the service had an offer in any country (ms at midnight UTC). */
	firstOffer?: number | null
}

/** The hint that holds for a title in a country. */
export interface StreamingHint {
	service: HintService
	type: HintType
	/** The day the title comes to the service (ms at midnight UTC). */
	from: number
}

export interface HintScope {
	country: string
	/** The country's offers. */
	offers: readonly { streaming_service_id: number; streaming_type: string }[]
}

/**
 * The hint for a title in a country, or null. A claim holds in the countries it names, from before the premiere until
 * 30 days after it, or until the same service has an offer there. Once the service has one in any country, the claim
 * holds in the others for 4 more days: a service that starts a show in one country often doesn't have it in all. Other
 * services' offers don't end it, and a channel of the service inside another one ("HBO Max Amazon Channel") is another
 * service.
 */
export function streamingHint(
	claims: readonly HintClaim[],
	{ country, offers }: HintScope,
	now = Date.now(),
): StreamingHint | null {
	const streaming = new Set(
		offers
			.filter((offer) => STREAM_TYPES.includes(offer.streaming_type))
			.map((offer) => familyOf(offer.streaming_service_id)),
	)
	const claim = claims.find(
		({ service, countries, premiere, firstOffer }) =>
			countries.includes(country) &&
			utcDay(now) - premiere <= HINT_DAYS * DAY_MS &&
			(!firstOffer || utcDay(now) - firstOffer <= OTHER_COUNTRY_DAYS * DAY_MS) &&
			!service.ids.some((id) => streaming.has(familyOf(id))),
	)
	return claim ? { service: claim.service, type: claim.type, from: claim.premiere } : null
}

/** Whether the hint is for one of the member's services. */
export const isOwnedHint = (hint: StreamingHint, owned: readonly number[]) =>
	hint.service.ids.some((id) => owned.includes(id))

/** The day a hint names while the title isn't out: "December 25". Null from that day on. */
export function hintDay(hint: StreamingHint, now = Date.now()): string | null {
	if (hint.from <= now) return null
	const day = new Date(hint.from)
	return `${MONTH_NAMES[day.getUTCMonth()]} ${day.getUTCDate()}`
}

/** "On HBO Max", and before the premiere "On HBO Max from December 25". */
export function hintWords(hint: StreamingHint, now = Date.now()) {
	const day = hintDay(hint, now)
	return day ? `On ${hint.service.name} from ${day}` : `On ${hint.service.name}`
}

/** The page a hint links to. None before the premiere: the service has nothing to watch yet. */
export const hintSite = (hint: StreamingHint, now = Date.now()) =>
	hint.from <= now ? hint.service.site : null

/** An address as a page writes it: "hbomax.com", "bbc.co.uk/iplayer". */
export const siteLabel = (site: string) =>
	site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")
