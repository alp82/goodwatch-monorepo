import { type StreamingHint, isOwnedHint } from "~/domain/streaming-hint"
import { servicesFor } from "~/server/availability-index.server"
import { streamingHintsFor } from "~/server/streaming-hints.server"
import type { ViewerContext } from "~/server/viewer.server"
import type { TitleKey } from "~/utils/title-key"

/**
 * The titles that are on one of the viewer's services by a streaming hint alone: "on my services" leaves them out.
 * What is out comes first, the latest premiere leading, then what premieres, the soonest first.
 */
export function ownPremieres(
	ctx: Pick<ViewerContext, "country" | "services">,
	keys: readonly TitleKey[],
	now = Date.now(),
): Map<TitleKey, StreamingHint> {
	if (!ctx.services.length) return new Map()
	const hints = [...streamingHintsFor(ctx.country, keys, now)].filter(([, hint]) =>
		isOwnedHint(hint, ctx.services),
	)
	const own = new Set(ctx.services)
	const carried = servicesFor(
		ctx.country,
		hints.map(([key]) => key),
	)
	return new Map(
		hints
			.filter((_, i) => !carried[i]?.some((id) => own.has(id)))
			.sort(([, a], [, b]) => (a.from <= now && b.from <= now ? b.from - a.from : a.from - b.from)),
	)
}
