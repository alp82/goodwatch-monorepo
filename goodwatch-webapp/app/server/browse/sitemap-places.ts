// The place pages and family indexes the Browse sitemap lists (sitemap.server.ts), apart so that they can be tested
// without the snapshot and the database.
import {
	type Address,
	type Ingredient,
	type Kind,
	browsePath,
	familyPage,
	ing,
	place,
} from "~/domain/browse/address"
import { MIN_INDEXED_TITLES, isIndexable } from "~/domain/browse/indexing"
import {
	type BrowseUrl,
	KEEP_LISTED_TITLES,
	LISTED_FAMILIES,
	LISTED_PLACE_FAMILIES,
} from "~/domain/browse/sitemap"
import { breathe } from "./breathe"
import type { Places } from "./places.server"

async function addPage(
	out: BrowseUrl[],
	a: Address,
	count: number,
	atlas: Places,
	parts: Ingredient[],
	listedBefore: ReadonlySet<string>,
) {
	const path = browsePath(a)
	const min = listedBefore.has(path) ? KEEP_LISTED_TITLES : MIN_INDEXED_TITLES
	if (!isIndexable(a, count, min)) return
	await breathe()
	out.push({ path, weight: count, print: atlas.memberKeys(parts).join(",") })
}

/** An index page's print: its places (their counts move whenever a title in any of them crosses the vote line). */
export const indexPrint = (refs: { slug: string }[]) => refs.map((ref) => ref.slug).join(",")

/**
 * The family indexes and place pages of one kind that the sitemap lists, at the US address: every LISTED_FAMILIES
 * index, and the places of LISTED_PLACE_FAMILIES. A place in `listedBefore` (the sitemap answered so far) stays down to
 * KEEP_LISTED_TITLES; a new one needs MIN_INDEXED_TITLES.
 */
export async function placeUrls(
	us: Places,
	kind: Kind,
	listedBefore: ReadonlySet<string>,
): Promise<BrowseUrl[]> {
	const out: BrowseUrl[] = []
	for (const family of LISTED_FAMILIES) {
		out.push({
			path: browsePath(familyPage(kind, family)),
			weight: Number.MAX_SAFE_INTEGER,
			print: indexPrint(us.members(family)),
		})
		if (!LISTED_PLACE_FAMILIES.includes(family)) continue
		// Down to the band's floor, so a listed place below the entry line is still weighed (addPage).
		for (const ref of us.members(family, KEEP_LISTED_TITLES)) {
			const parts: Ingredient[] = [ing(family, ref.slug)]
			await addPage(out, place(kind, parts), us.count(parts), us, parts, listedBefore)
		}
	}
	return out
}
