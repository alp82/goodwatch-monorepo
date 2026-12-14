import type { MatchTier } from "~/domain/profile-taste"

export const cardTiers: [MatchTier, string][] = [
	["Taste twins", "You score titles almost the same way."],
	["Like-minded", "You usually agree."],
	["Common ground", "Shared favorites, with room for surprises."],
]
export function similarTasteCards<T extends { tier: MatchTier }>(matches: readonly T[]) {
	return matches.filter((m) => cardTiers.some(([tier]) => tier === m.tier)).slice(0, 6)
}
