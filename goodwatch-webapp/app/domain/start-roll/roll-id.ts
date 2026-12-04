// A roll's id spells the Browse blend it is (domain/browse/address.ts): the kind's path segment, then one token per
// tag as `<family>-<slug>`, in Browse's own order: "movies.mood-cozy.genre-comedy". Pure.
import {
	type Family,
	type Ingredient,
	type Kind,
	kindOfSeg,
	kindSeg,
	sortParts,
} from "~/domain/browse/address"
import type { RollTagKind } from "./roll"

/** The Browse families a tag can be, and what the page calls each. */
export const TAG_KIND_OF_FAMILY: Partial<Record<Family, RollTagKind>> = {
	mood: "mood",
	theme: "theme",
	style: "style",
	trope: "trope",
	genre: "genre",
	decade: "era",
	country: "place",
}

export const FAMILY_OF_TAG_KIND: Record<RollTagKind, Family> = {
	mood: "mood",
	theme: "theme",
	style: "style",
	trope: "trope",
	genre: "genre",
	era: "decade",
	place: "country",
}

/** A roll has two or three tags; an id may name one to three parts (a roll of three without a tag still has two). */
export const MAX_TAGS = 3
export const MIN_TAGS = 2

export function rollId(media: Kind, parts: Ingredient[]): string {
	return [kindSeg(media), ...sortParts(parts).map((part) => `${part.family}-${part.slug}`)].join(
		".",
	)
}

/** The blend an id spells, its parts in Browse's order; null when it isn't one (or names more than three parts). */
export function parseRollId(id: string): { media: Kind; parts: Ingredient[] } | null {
	if (!/^[a-z0-9.-]{3,200}$/.test(id)) return null
	const [segment, ...tokens] = id.split(".")
	const media = kindOfSeg(segment)
	if (!media || !tokens.length || tokens.length > MAX_TAGS) return null
	const parts: Ingredient[] = []
	for (const token of tokens) {
		const cut = token.indexOf("-")
		const family = token.slice(0, cut) as Family
		const slug = token.slice(cut + 1)
		if (cut < 1 || !slug || !TAG_KIND_OF_FAMILY[family]) return null
		parts.push({ family, slug })
	}
	const sorted = sortParts(parts)
	// The same part twice names no blend.
	return sorted.length === parts.length ? { media, parts: sorted } : null
}

/** Whether a blend of this many parts can stand on the page as a roll. */
export const isRollSize = (parts: number) => parts >= MIN_TAGS && parts <= MAX_TAGS
