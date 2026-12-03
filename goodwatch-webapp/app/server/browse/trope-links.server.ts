// Where the links in a trope text go: TV Tropes names a Main page, and the link leads to our page of that trope for
// the page's kind when the trope has written text and a well-known title of the kind (the tropes index knows both,
// tropes-hub/data.server.ts). Every other link stays plain text.
import type { Kind } from "~/domain/browse/address"
import { type TextLink, type TropeLinkTo, resolveLinks } from "~/domain/tropes/text-links"
import { linkTarget, tropesHub } from "./tropes-hub/data.server"

export type ResolveLinks = (links: readonly TextLink[] | undefined) => TropeLinkTo[]

/** Turns links to Main pages into links to our trope pages of the kind, never to `self`. Without the index, none. */
export async function tropeLinkResolver(kind: Kind, self?: string): Promise<ResolveLinks> {
	const hub = await tropesHub().catch(() => null)
	if (!hub) return () => []
	const target = linkTarget(hub, kind, self)
	return (links) => resolveLinks(links, target)
}
