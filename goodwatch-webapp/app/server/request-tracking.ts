export const TRACKING_PARAMETERS = [
	"utm_*",
	"gad_source",
	"mc_cid",
	"mc_eid",
	"gclid",
	"gclsrc",
	"dclid",
	"gbraid",
	"wbraid",
	"fbclid",
	"msclkid",
	"twclid",
	"li_fat_id",
	"igshid",
	"ttclid",
	"_ga",
	"_gl",
] as const
const tracking = new Set<string>(TRACKING_PARAMETERS)

const isTracking = (part: string) => {
	let name = part.split("=", 1)[0]
	try {
		name = decodeURIComponent(name.replace(/\+/g, " "))
	} catch {
		/* Keep malformed names. */
	}
	return name.startsWith("utm_") || tracking.has(name)
}

/**
 * A request target without its tracking parameters, and the parameters that were dropped. Works on the raw string:
 * every other parameter keeps its bytes and its place, and a `?` with nothing behind it goes too.
 */
export function stripTracking(raw: string): { url: string; dropped: string } {
	const at = raw.indexOf("?")
	if (at < 0) return { url: raw, dropped: "" }
	const kept: string[] = []
	const dropped: string[] = []
	for (const part of raw.slice(at + 1).split("&")) (isTracking(part) ? dropped : kept).push(part)
	if (!dropped.length && kept.some(Boolean)) return { url: raw, dropped: "" }
	const query = kept.filter(Boolean).join("&")
	return {
		url: raw.slice(0, at) + (query ? `?${query}` : ""),
		dropped: dropped.join("&"),
	}
}
