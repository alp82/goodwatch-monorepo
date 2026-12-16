import { titleCode, titleOfCode } from "./trope-trail.ts"
import type { GuestTitle } from "./cards.ts"

// Snapshot just the visible IDs. Re-running a personal query could share a different page.
type ListKind = "next" | "arrivals" | "new"
export function listShareId(kind: ListKind, country: string, shown: GuestTitle[], slug?: string) {
	const codes = shown.map((t) => titleCode(t.id)).join(".")
	const id = `gw1:${kind}-share:${country}:${codes}` + (slug ? ":" + slug : "")
	if (!parseListShare(id)) throw new Error("Invalid custom ID")
	return id
}

export function parseListShare(id: string) {
	if (id.length > 100) return null
	const m = /^gw1:(next|arrivals|new)-share:([A-Z]{2}):([a-z0-9.]+)(?::([a-z0-9-]+))?$/.exec(id)
	if (!m || (m[1] === "new") !== !!m[4]) return null
	const ids = m[3].split(".").map(titleOfCode)
	if (ids.length > (m[1] === "next" ? 8 : 3) || !ids.every((v): v is string => !!v)) return null
	return { kind: m[1] as ListKind, country: m[2], ids, slug: m[4] }
}
