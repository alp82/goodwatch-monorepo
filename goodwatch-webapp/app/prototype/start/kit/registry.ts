// PROTOTYPE (start page, round 1) - throwaway, never merge.
// The variants, found by folder: `variants/<key>/index.tsx` default-exports a `StartVariant` (or exports `variant`).
// Nobody edits this file to add one.
import type { StartVariant } from "./types"

const modules = import.meta.glob<{ default?: StartVariant; variant?: StartVariant }>(
	"../variants/*/index.tsx",
	{ eager: true },
)

/** Every registered variant, by key: a to e first, the kit's check (z) last. */
export const VARIANTS: readonly StartVariant[] = Object.entries(modules)
	.flatMap(([path, module]) => {
		const found = module.default ?? module.variant
		const key = /\/variants\/([^/]+)\/index\.tsx$/.exec(path)?.[1]
		if (!found || !key) return []
		// The folder names the variant, whatever its `key` says.
		return [{ ...found, key }]
	})
	.sort((a, b) => a.key.localeCompare(b.key))

/** Today's page, in the switcher beside the variants. */
export const LIVE = "live"

export const variantOf = (key: string | null | undefined): StartVariant | null =>
	VARIANTS.find((variant) => variant.key === key) ?? null

/** The variant a `?variant=` value means: a registered key, "live", or (no value, unknown value) the first variant. */
export function resolveVariant(value: string | null | undefined): StartVariant | typeof LIVE {
	if (value === LIVE) return LIVE
	return variantOf(value) ?? VARIANTS[0] ?? LIVE
}

/** The switcher's order: the variants, then today's page. */
export const SWITCHER_KEYS: readonly string[] = [...VARIANTS.map((variant) => variant.key), LIVE]
