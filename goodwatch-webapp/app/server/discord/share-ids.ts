import { titleCode, titleOfCode } from "./trope-trail.ts"
import type { GuestTitle } from "./cards.ts"

// Snapshot just the visible IDs. Re-running a personal query could share a different page.
type ListKind = "next" | "arrivals" | "new"
/** Where and when a Wishlist title arrived: public catalog facts the shared /arrivals copy shows. */
export interface Arrival {
	service?: number
	/** Whole UTC days since 1970, when the arrival date is exact. */
	day?: number
}
const DAY = 86_400_000
export const arrivalDay = (at: number) => Math.floor(at / DAY)
export const dayStart = (day: number) => day * DAY

/** `arrivals` carries each title's service and day ("m1~8~k2p"), so the shared copy can say where it arrived. */
export function listShareId(
	kind: ListKind,
	country: string,
	shown: (GuestTitle & Arrival)[],
	slug?: string,
) {
	const codes = shown
		.map((t) => {
			const code = titleCode(t.id)
			if (kind !== "arrivals" || !t.service) return code
			return code + "~" + t.service.toString(36) + (t.day ? "~" + t.day.toString(36) : "")
		})
		.join(".")
	const id = `gw1:${kind}-share:${country}:${codes}` + (slug ? ":" + slug : "")
	if (!parseListShare(id)) throw new Error("Invalid custom ID")
	return id
}

export function parseListShare(id: string) {
	if (id.length > 100) return null
	const m = /^gw1:(next|arrivals|new)-share:([A-Z]{2}):([a-z0-9.~]+)(?::([a-z0-9-]+))?$/.exec(id)
	if (!m || (m[1] === "new") !== !!m[4]) return null
	const parts = m[3].split(".").map((part) => part.split("~"))
	if (parts.some((p) => p.length > 3)) return null
	if (parts.some((p) => p.length > 1) && m[1] !== "arrivals") return null
	const ids = parts.map((p) => titleOfCode(p[0]))
	if (parts.length > (m[1] === "next" ? 8 : 3) || !ids.every((v): v is string => !!v)) return null
	if (m[1] === "next" && ids.some((id) => !id.startsWith("show:"))) return null
	const arrivals: Arrival[] = []
	for (const [, service, day] of parts) {
		if (service !== undefined && !/^[1-9a-z][0-9a-z]{0,5}$/.test(service)) return null
		if (day !== undefined && !/^[1-9a-z][0-9a-z]{0,4}$/.test(day)) return null
		arrivals.push({
			...(service ? { service: parseInt(service, 36) } : {}),
			...(day ? { day: parseInt(day, 36) } : {}),
		})
	}
	return {
		kind: m[1] as ListKind,
		country: m[2],
		ids,
		slug: m[4],
		...(m[1] === "arrivals" ? { arrivals } : {}),
	}
}
