import { type StreamingHint, isOwnedHint } from "~/domain/streaming-hint"
import type { MovieResult } from "~/server/types/details-types"
import type { StreamingLink } from "~/utils/streaming-links"

/** An offer, or the title's streaming hint in the place of one. */
export type WatchLink = StreamingLink & { hint?: StreamingHint }

/**
 * The offers to stream with the title's hint among them: first when it's one of the member's services, else last.
 * Beside it, an offer that is only called the same keeps its full name ("HBO Max Amazon Channel").
 */
export function withHint(
	links: StreamingLink[],
	media: Pick<MovieResult, "streaming_hint" | "streaming_services">,
	owned: readonly number[],
): WatchLink[] {
	const hint = media.streaming_hint
	if (!hint) return links
	const { id, name, logo, site } = hint.service
	const offers = links.map((link) => {
		const full =
			link.name === name && media.streaming_services?.find((s) => s.tmdb_id === link.id)?.name
		return full ? { ...link, name: full.trim() } : link
	})
	const row: WatchLink = {
		id,
		name,
		logoPath: logo,
		url: site ?? "",
		type: hint.type,
		owned: isOwnedHint(hint, owned),
		order: 999,
		hint,
	}
	return row.owned ? [row, ...offers] : [...offers, row]
}
