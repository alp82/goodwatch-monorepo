import { browsePath, ing, place, type Kind } from "../browse/address"
import { tropeDiscoverPath, tropeUrl } from "../trope-filter"
import { tropeById, tropeSlugOf } from "./catalog"

/**
 * Where a trope link goes: every TV Tropes Main page has a Browse trope page (the catalog's own slug, or the id's for
 * an uncatalogued trope). Anything else falls back to Discover.
 */
export function tropePath(url: string, kind: Kind = "all"): string {
	const id = tropeUrl(url)?.split("/").at(-1)
	const trope = id && tropeById(id)
	if (trope) return browsePath(place(kind, [ing("trope", trope.slug)]))
	if (id && /^[A-Za-z0-9]+$/.test(id))
		return browsePath(place(kind, [ing("trope", tropeSlugOf(id))]))
	const href = tropeDiscoverPath(url)
	return kind !== "all" && id ? href + "&type=" + kind : href
}
