import { query, execute } from "../../utils/crate.ts"
import { titlePath } from "../../utils/helpers.ts"
import { parseTitleKey } from "../../utils/title-key.ts"
import { countryServices, availabilityLoaded } from "../availability-index.server.ts"
import { explorerPool } from "../explorer/pool.server.ts"
import { loadTaste } from "../taste/index.server.ts"
import { getServiceCards } from "../title-cards.server.ts"
import { getTitleSnapshot } from "../title-snapshot/index.server.ts"
import { getMemberViewerContext } from "../viewer.server.ts"
import { pickHistory, selectWeekly, type WeeklyPick } from "./weekly-picks.ts"

export const historyStore = pickHistory(query, execute)

export async function weeklyPicks(userId: string, week: string): Promise<WeeklyPick[]> {
	const snapshot = getTitleSnapshot()
	if (!snapshot) return []
	const [ctx, taste, recent] = await Promise.all([
		getMemberViewerContext(userId, "", { excludeFavorites: true }),
		loadTaste({ kind: "member", userId }),
		historyStore.recent(userId, week),
	])
	if (!recent || !taste.vector) return []
	const pool = await explorerPool(snapshot)
	if (ctx.country && !(await availabilityLoaded(ctx.country, 3000))) return []
	const country = ctx.country ? countryServices(ctx.country) : null
	if (ctx.country && !country) return []
	const own = new Set(ctx.services.map((id) => country?.indexOfService(id)))
	const service = country
		? (key: number) => {
				const row = country.rowOf(key)
				if (row < 0) return null
				for (let at = country.offsets[row]; at < country.offsets[row + 1]; at++) {
					const id = country.entries[at]
					if (!own.size || own.has(id)) return country.services[id]
				}
				return null
			}
		: null
	const indices = selectWeekly({ pool, ctx, taste, recent, service })
	const keys = indices.map((i) => pool.keys[i])
	const matches = taste.match(keys)
	const ids = keys.map((key) => service?.(key) ?? null)
	const names = await Promise.all(
		ids.map(async (id) => (id === null ? null : ((await getServiceCards([id]))[0]?.name ?? null))),
	)
	return indices.map((i, n) => {
		const key = keys[n]
		const { mediaType, tmdbId } = parseTitleKey(key)
		const { title, poster, backdrop, year, genres } = pool.display[i]
		return {
			key,
			title,
			poster,
			backdrop,
			href: titlePath(mediaType, tmdbId, title),
			match: matches[n]!,
			service: names[n],
			detail: [mediaType === "movie" ? "Movie" : "Show", year, ...genres]
				.filter(Boolean)
				.join(" · "),
		}
	})
}
