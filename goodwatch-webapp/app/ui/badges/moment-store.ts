// The earned banners of the page the member is on (badge spec, The earned moment). A score on the rating flow, the
// quick list or a title page asks, just after its minute closes, which badge steps it reached; each answer becomes a
// bar at the top that stays until it's closed or the member leaves the page. Small on purpose: the bars themselves
// load only when there is one to show.
import { useSyncExternalStore } from "react"
import type { Moment } from "~/server/badges/moment"

export type Banner = Moment & { path: string }

let banners: Banner[] = []
const listeners = new Set<() => void>()
const emit = () => {
	for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => listeners.delete(listener)
}
const NONE: Banner[] = []
const snapshot = () => banners
const serverSnapshot = () => NONE

export const useBanners = () => useSyncExternalStore(subscribe, snapshot, serverSnapshot)

export function closeBanner(key: string) {
	banners = banners.filter((b) => b.key !== key)
	emit()
}
/** Leaving the page closes its banners; the steps stay New on the Badges tab. */
export function leavePage(path: string) {
	if (!banners.some((b) => b.path !== path)) return
	banners = banners.filter((b) => b.path === path)
	emit()
}

const RETRY_MS = 5000
async function check(since: number, path: string, tries: number) {
	try {
		const response = await fetch(`/api/badges/moment?since=${since}`, {
			headers: { Accept: "application/json" },
		})
		if (!response.ok) return
		const { steps, pending } = (await response.json()) as { steps: Moment[]; pending: boolean }
		// The member moved on before the count: no banner on another page.
		if (window.location.pathname !== path) return
		const fresh = steps.filter((s) => !banners.some((b) => b.key === s.key))
		if (fresh.length) {
			banners = [...banners, ...fresh.map((s) => ({ ...s, path }))]
			emit()
		}
		if (pending && tries < 2) window.setTimeout(() => check(since, path, tries + 1), RETRY_MS)
	} catch {
		// No banner then; the step is New on the Badges tab.
	}
}

/** After a celebrated score is saved: ask for its badge steps once the server says they're counted. */
export function expectMoment(since: number, checkIn: number) {
	const path = window.location.pathname
	window.setTimeout(() => check(since, path, 0), Math.max(0, Math.min(checkIn, 70_000)))
}
