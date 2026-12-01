// Where the tropes page's links go.
import { type Address, type Kind, ing, place } from "~/domain/browse/address"
import { tropeUrlOf } from "~/domain/tropes/catalog"
import type { HubRow, HubTitle } from "~/domain/tropes/hub"
import { withTrope } from "~/ui/details/tropes/selection"
import { titlePath } from "~/utils/helpers"
import { parseTitleKey } from "~/utils/title-key"

export type To = (a: Address, extra?: Record<string, string | undefined>) => string

/** A trope's own page. */
export const tropeHref = (to: To, kind: Kind, t: Pick<HubRow, "slug" | "only">) =>
	to(place(t.only ?? kind, [ing("trope", t.slug)]))

/** A title's own tropes page, opened on one trope when given (by its full identity there, its TV Tropes address). */
export function titleTropesHref(t: HubTitle, tropeId?: string) {
	const path = `${titlePath(t.media, parseTitleKey(t.key).tmdbId, t.title)}/tropes`
	return tropeId ? withTrope(path, tropeUrlOf(tropeId)) : path
}
