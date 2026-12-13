import catalogue from "./badge-catalogue.json" with { type: "json" }
export const tiers = catalogue.tiers
export const badges = catalogue.badges.map((b, index) => ({
	id: b.id,
	index,
	family: b.family,
	secret: b.secret,
	backfill: b.backfill,
	name: b.id === "taste-took-a-chance" ? "Risky click" : b.name,
	condition: b.condition.replace(/taste neighbors?/gi, "Closest members"),
	unit: b.unit.replace("neighbors", "Closest members"),
	steps: b.steps.flatMap((s) =>
		typeof s.step === "number" ? [{ goal: s.step, rarity: s.rarity }] : [],
	),
}))
export type Badge = (typeof badges)[number]
export function ladder(b: Badge, years: number) {
	return b.steps.length
		? b.steps
		: Array.from({ length: years + 1 }, (_, i) => ({
				goal: i + 1,
				rarity: tiers[Math.min(4, Math.floor((i + 1) / 2))],
			}))
}
export function measuredTier(percent: number) {
	return percent >= 25 ? 0 : percent >= 10 ? 1 : percent >= 3 ? 2 : percent >= 0.5 ? 3 : 4
}
