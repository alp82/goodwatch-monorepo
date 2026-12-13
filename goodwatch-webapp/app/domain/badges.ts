import catalogue from "./badge-catalogue.json" with { type: "json" }
/** A step's rarity, commonest first: the catalogue's tiers. */
export const RARITIES = ["Common", "Uncommon", "Rare", "Epic", "Legendary"] as const
export type Rarity = (typeof RARITIES)[number]
function rarity(value: string): Rarity {
	const known = RARITIES.find((r) => r === value)
	if (!known) throw new Error(`Unknown badge rarity: ${value}`)
	return known
}
export const badges = catalogue.badges.map((b, index) => ({
	id: b.id,
	index,
	family: b.family,
	secret: b.secret,
	backfill: b.backfill,
	name: b.name,
	condition: b.condition,
	unit: b.unit,
	steps: b.steps.flatMap((s) =>
		typeof s.step === "number" ? [{ goal: s.step, rarity: rarity(s.rarity) }] : [],
	),
}))
export type Badge = (typeof badges)[number]
export function ladder(b: Badge, years: number): { goal: number; rarity: Rarity }[] {
	return b.steps.length
		? b.steps
		: Array.from({ length: years + 1 }, (_, i) => ({
				goal: i + 1,
				rarity: RARITIES[Math.min(4, Math.floor((i + 1) / 2))],
			}))
}
export function measuredTier(percent: number) {
	return percent >= 25 ? 0 : percent >= 10 ? 1 : percent >= 3 ? 2 : percent >= 0.5 ? 3 : 4
}
