// Uses the HTTP metrics' existing request/headers clock; no new listener, timer, I/O or account read.
import type {
	IncomingMessage,
	OutgoingHttpHeader,
	OutgoingHttpHeaders,
	ServerResponse,
} from "node:http"
import {
	deliveryCacheResult,
	deliveryCountry,
	deliveryLanguage,
	deliveryMilliseconds,
} from "../utils/homepage-delivery.ts"

type HeaderValues = OutgoingHttpHeaders | OutgoingHttpHeader[]
type WriteHead = [number, HeaderValues?] | [number, string, HeaderValues?]

function duration(header: string | null, name: string): number | undefined {
	const found = header?.split(",").find((part) => part.trim().startsWith(`${name};`))
	const value = found && /(?:^|;)\s*dur=(\d+(?:\.\d+)?)(?:;|$)/.exec(found.trim())?.[1]
	return value === undefined ? undefined : deliveryMilliseconds(Number(value))
}

/** Only this small locale pair survives in stored HTML's timing metadata; rendered durations never do. */
export function homepageVariantTiming(locale: unknown): string {
	const pair = locale as { country?: unknown; language?: unknown } | null
	const country = deliveryCountry(pair?.country)
	const language = deliveryLanguage(pair?.language)
	return [
		country && `home_country;desc="${country}"`,
		language && `home_language;desc="${language}"`,
	]
		.filter(Boolean)
		.join(", ")
}

export function storedHomepageVariantTiming(header: string | null): string {
	return homepageVariantTiming({
		country: /(?:^|,)\s*home_country;desc="([A-Z]{2})"(?:,|$)/.exec(header ?? "")?.[1],
		language: /(?:^|,)\s*home_language;desc="([a-zA-Z-]{2,7})"(?:,|$)/.exec(header ?? "")?.[1],
	})
}

/** Separate root/account preparation and homepage data, which Remix loads concurrently; don't add them together. */
export function homepageRenderTiming(
	root: Headers | undefined,
	route: Headers | undefined,
	locale: unknown,
	renderMs: number,
): string {
	const parts = [homepageVariantTiming(locale)]
	for (const [name, value] of [
		["home_root_data", duration(root?.get("Server-Timing") ?? null, "total")],
		["home_route_data", duration(route?.get("Server-Timing") ?? null, "total")],
		["home_render", deliveryMilliseconds(renderMs)],
	] as const)
		if (value !== undefined) parts.push(`${name};dur=${value}`)
	return parts.filter(Boolean).join(", ")
}

/** Preserve every writeHead overload, including headers supplied directly rather than with setHeader. */
export function homepageHeaderTiming(
	request: IncomingMessage,
	response: ServerResponse,
	args: WriteHead,
	elapsedMs: number,
): WriteHead {
	if (request.method !== "GET" || (request.url ?? "").split("?", 1)[0] !== "/") return args
	const supplied = typeof args[1] === "string" ? args[2] : args[1]
	const header = (name: string): string => {
		if (Array.isArray(supplied)) {
			const values: string[] = []
			for (let i = 0; i < supplied.length; i += 2)
				if (String(supplied[i]).toLowerCase() === name) values.push(String(supplied[i + 1]))
			if (values.length) return values.join(", ")
		} else if (supplied && typeof supplied === "object") {
			for (const key in supplied) if (key.toLowerCase() === name) return String(supplied[key] ?? "")
		}
		return String(response.getHeader(name) ?? "")
	}
	if (!header("content-type").startsWith("text/html")) return args
	const previous = header("server-timing")
	const cache = deliveryCacheResult(header("gw-page-cache"))
	const elapsed = deliveryMilliseconds(elapsedMs)
	const timing = [
		previous,
		elapsed !== undefined && `home_headers;dur=${elapsed}`,
		cache && !/(?:^|,)\s*page_cache;/.test(previous) && `page_cache;desc="${cache}"`,
	]
		.filter(Boolean)
		.join(", ")
	if (!supplied) {
		response.setHeader("Server-Timing", timing)
		return args
	}
	let updated: HeaderValues
	if (Array.isArray(supplied)) {
		const headers = supplied.slice()
		for (let i = headers.length - 2; i >= 0; i -= 2)
			if (String(headers[i]).toLowerCase() === "server-timing") headers.splice(i, 2)
		headers.push("Server-Timing", timing)
		updated = headers
	} else {
		const headers = { ...supplied }
		for (const key in headers) if (key.toLowerCase() === "server-timing") delete headers[key]
		headers["Server-Timing"] = timing
		updated = headers
	}
	return typeof args[1] === "string" ? [args[0], args[1], updated] : [args[0], updated]
}
