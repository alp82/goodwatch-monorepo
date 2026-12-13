import type { Change } from "./activity.ts"
import { DAY, distinct, type Title, type Counts } from "./rules.ts"

export function calendarFor(actions: Change[]) {
	const zones = actions.filter((a) => a.zone && a.source === "zone").reverse()
	const formats = new Map<string, Intl.DateTimeFormat>()
	return (at: number) => {
		const zone = zones.find((a) => a.at <= at)?.zone
		if (!zone) return Math.floor(at / DAY)
		let format = formats.get(zone)
		if (!format) {
			format = new Intl.DateTimeFormat("sv-SE", {
				timeZone: zone,
				year: "numeric",
				month: "2-digit",
				day: "2-digit",
			})
			formats.set(zone, format)
		}
		return Date.parse(format.format(at)) / DAY
	}
}
export function serviceIds(value?: string) {
	return (value ?? "")
		.split(",")
		.map(Number)
		.filter((n) => Number.isSafeInteger(n) && n > 0)
}
export function preferencesAt(
	changes: Change[],
	at: number,
	current: { country: string; services: number[] },
) {
	return {
		country:
			[...changes].reverse().find((a) => a.at <= at && a.country !== undefined)?.country ??
			changes.find((a) => a.country !== undefined)?.priorCountry ??
			current.country,
		services:
			[...changes].reverse().find((a) => a.at <= at && a.services !== undefined)?.services ??
			changes.find((a) => a.services !== undefined)?.priorServices ??
			current.services,
	}
}
export function featureCounts(actions: Change[], titles: Title[]) {
	const counts: Counts = {}
	const cards = actions.filter((a) => a.source === "card" && a.list)
	for (const field of ["design", "theme"] as const) {
		const byList = new Map<string, string[]>()
		for (const a of cards) {
			const options = byList.get(a.list!) ?? []
			if (a[field]) options.push(a[field])
			byList.set(a.list!, options)
		}
		counts[field === "design" ? "lists-card-designer" : "lists-in-color"] = {
			have: distinct([...byList.values()]),
			titles: [],
		}
	}
	const byTitle = new Map(titles.map((t) => [t.key, t]))
	for (const [source, id] of [
		["grid", "feature-see-the-pattern"],
		["stream", "feature-straight-to-watching"],
		["fingerprint", "feature-closer-look"],
	]) {
		const hits = new Set<string>()
		for (const a of actions) {
			if (a.source !== source) continue
			const key = a.type + ":" + a.id
			const watches = (byTitle.get(key)?.watches ?? []).filter((w) => !w.quiet)
			if (source === "fingerprint" && watches.some((w) => w.at != null && w.at <= a.at)) continue
			if (
				watches.some(
					(w) =>
						w.at != null &&
						w.at > a.at &&
						(source !== "grid" || (a.season === w.s && a.episode === w.e && w.source !== "seen")),
				)
			)
				hits.add(key)
		}
		counts[id] = { have: hits.size, titles: [...hits].slice(-5) }
	}
	return counts
}
