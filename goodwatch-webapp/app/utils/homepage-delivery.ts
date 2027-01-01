// One bounded delivery sample on the existing homepage FCP event. Phases overlap (TLS is part of connect);
// unavailable or privacy-hidden timings are omitted, never inferred from the visitor's URL or identity.
import { MEDIA_LANGUAGES } from "./media-language.ts"

export const MAX_DELIVERY_MS = 60_000
export const PAGE_CACHE_RESULTS = ["hit", "miss", "stale", "joined", "bypass"] as const

export function deliveryMilliseconds(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.min(MAX_DELIVERY_MS, Math.round(value))
		: undefined
}

export function deliveryCountry(value: unknown): string | undefined {
	return typeof value === "string" && /^[A-Z]{2}$/.test(value) ? value : undefined
}

export function deliveryLanguage(value: unknown): string | undefined {
	return MEDIA_LANGUAGES.find((language) => language === value)
}

export function deliveryCacheResult(value: unknown): string | undefined {
	return PAGE_CACHE_RESULTS.find((result) => result === value)
}

const SERVER_DURATIONS = {
	home_headers: "home_server_headers_ms",
	home_root_data: "home_root_data_ms",
	home_route_data: "home_route_data_ms",
	home_render: "home_render_ms",
} as const

/** Native entries are read directly, before any serialization can discard their getters. */
export function homepageDeliveryProperties(
	navigation: PerformanceNavigationTiming,
): Record<string, number | string> {
	const properties: Record<string, number | string> = {}
	if (
		((navigation as { activationStart?: number }).activationStart ?? 0) > 0 ||
		!(navigation.responseStart > 0)
	)
		return properties
	const phase = (name: string, start: number, end: number) => {
		if (!(start > 0) || !(end >= start)) return
		const ms = deliveryMilliseconds(end - start)
		if (ms !== undefined) properties[name] = ms
	}
	// Zero redirect timestamps/count can hide cross-origin redirects. TLS zero can mean a reused connection.
	phase("home_nav_redirect_ms", navigation.redirectStart, navigation.redirectEnd)
	phase("home_nav_dns_ms", navigation.domainLookupStart, navigation.domainLookupEnd)
	phase("home_nav_connect_ms", navigation.connectStart, navigation.connectEnd)
	phase("home_nav_tls_ms", navigation.secureConnectionStart, navigation.connectEnd)
	phase("home_nav_worker_ms", navigation.workerStart, navigation.fetchStart)
	if (navigation.workerStart === 0) properties.home_nav_worker_ms = 0
	phase("home_nav_request_ttfb_ms", navigation.requestStart, navigation.responseStart)
	// This site sends 103 Early Hints. Keep final HTML wait distinct from the first (possibly interim) byte.
	const final = navigation as PerformanceNavigationTiming & {
		finalResponseHeadersStart?: number
		firstInterimResponseStart?: number
	}
	phase("home_nav_final_headers_ms", navigation.requestStart, final.finalResponseHeadersStart ?? 0)
	phase("home_nav_interim_ms", navigation.requestStart, final.firstInterimResponseStart ?? 0)
	// Read at most a fixed number of entries; no raw names or descriptions travel to analytics.
	for (const timing of (navigation.serverTiming ?? []).slice(0, 64)) {
		const property = Object.prototype.hasOwnProperty.call(SERVER_DURATIONS, timing.name)
			? SERVER_DURATIONS[timing.name as keyof typeof SERVER_DURATIONS]
			: undefined
		const value = property ? deliveryMilliseconds(timing.duration) : undefined
		if (property && value !== undefined) properties[property] = value
		const description =
			timing.name === "page_cache"
				? deliveryCacheResult(timing.description)
				: timing.name === "home_country"
					? deliveryCountry(timing.description)
					: timing.name === "home_language"
						? deliveryLanguage(timing.description)
						: undefined
		if (description !== undefined)
			properties[timing.name === "page_cache" ? "home_cache_result" : timing.name] = description
	}
	return properties
}
