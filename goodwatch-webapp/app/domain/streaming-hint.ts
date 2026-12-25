// A streaming hint: where another source than our offers says a title streams, for shows the offers list late
// (docs/streaming-hints.md). A hint is a claim and never an offer. It says so in its words ("On HBO Max", without a
// link), and filters, Newly available and notifications don't read it.
//
// `streamingHint` is the one place that decides whether a title has a hint in a country. Every page asks it.

import { MONTH_NAMES } from "./calendar.ts"
import { familyOf, utcDay } from "./new-on-services.ts"

const DAY_MS = 86_400_000
/** How long after the premiere a hint holds when the service's own offer never arrives. */
export const HINT_DAYS = 30

/** The offer types that count as streaming: a film to rent on Apple TV says nothing about an Apple TV hint. */
const STREAM_TYPES: readonly string[] = ["flatrate", "flatrate_and_buy", "free", "ads"]

/** What a source claims about a title, as stored. */
export interface HintClaim {
	source: string
	/** The service, under every id our catalog has for it. */
	services: { id: number; name: string; logo: string }[]
	/** The countries where the service carries other shows of the title's network. */
	countries: string[]
	/** The premiere day the source names (ms), or null. */
	premiere: number | null
}

/** The hint that holds for a title in a country. */
export interface StreamingHint {
	service: { id: number; name: string; logo: string }
	/** The day the title comes to the service (ms at midnight UTC). */
	from: number
}

export interface HintScope {
	country: string
	/** The title's own premiere (ms or an ISO date). */
	premiere: number | string | null | undefined
	/** The country's offers. */
	offers: readonly { streaming_service_id: number; streaming_type: string }[]
}

/**
 * The hint for a title in a country, or null. A claim holds in the countries it names, from before the premiere until
 * 30 days after it, or until the same service has an offer there. Other services' offers don't end it, and a channel
 * of the service inside another one ("HBO Max Amazon Channel") is another service.
 */
export function streamingHint(
	claims: readonly HintClaim[],
	{ country, premiere, offers }: HintScope,
	now = Date.now(),
): StreamingHint | null {
	if (premiere === null || premiere === undefined) return null
	const premiereDay = utcDay(new Date(premiere).getTime())
	if (Number.isNaN(premiereDay) || utcDay(now) - premiereDay > HINT_DAYS * DAY_MS) return null
	const streaming = new Set(
		offers
			.filter((offer) => STREAM_TYPES.includes(offer.streaming_type))
			.map((offer) => familyOf(offer.streaming_service_id)),
	)
	for (const claim of claims) {
		const [service] = claim.services
		if (!service || !claim.countries.includes(country)) continue
		if (claim.services.some(({ id }) => streaming.has(familyOf(id)))) continue
		// Two sources can name two days. The later one never promises a show that isn't there yet.
		return { service, from: Math.max(premiereDay, utcDay(claim.premiere ?? premiereDay)) }
	}
	return null
}

/** The day a hint names while the title isn't out: "December 25". Null from that day on. */
export function hintDay(hint: Pick<StreamingHint, "from">, now = Date.now()): string | null {
	if (hint.from <= now) return null
	const day = new Date(hint.from)
	return `${MONTH_NAMES[day.getUTCMonth()]} ${day.getUTCDate()}`
}

/** "On HBO Max", and before the premiere "On HBO Max from December 25". */
export function hintWords(name: string, hint: Pick<StreamingHint, "from">, now = Date.now()) {
	const day = hintDay(hint, now)
	return day ? `On ${name} from ${day}` : `On ${name}`
}
