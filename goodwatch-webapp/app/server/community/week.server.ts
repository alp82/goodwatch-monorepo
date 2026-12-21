import { lastSevenDays } from "~/domain/activity"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { cached } from "~/utils/cache"
import { titlePath } from "~/utils/helpers"
import { parseTitleKey } from "~/utils/title-key"
import { memberCounts } from "../stats/members"
import { snapshot, currentFacts, onTitle, keyOf, actorKey } from "./activity-facts.server"
import { weeklyCounts } from "./activity-week"

// Anonymous totals include private activity. Never return the underlying member identifiers.
export async function weekStats(now = Date.now()) {
	const start = lastSevenDays(now)
	return cached({
		name: "community-week-v1",
		ttlMinutes: 60,
		staleMinutes: 0,
		params: { start },
		target: async () => {
			const counts = memberCounts([])
			const { live, scores } = await currentFacts(
				(await snapshot(now)).filter((r) => r.at >= start && counts(r.user_id, "anonymous")),
			)
			const { mostWatched, mostLoved, ...totals } = weeklyCounts(
				live.map((r) => ({
					userId: r.user_id,
					kind: r.kind,
					at: r.at,
					...(onTitle(r) && { titleKey: keyOf(r), score: scores.get(actorKey(r))?.score }),
				})),
				now,
			)
			const titles = await titleDisplays([mostWatched, mostLoved].filter((k) => k !== undefined))
			function title(key: number) {
				const data = titles.get(key)
				if (!data) return
				const { mediaType, tmdbId } = parseTitleKey(key)
				return { title: data.title, href: titlePath(mediaType, tmdbId, data.title) }
			}
			return {
				...totals,
				...(mostWatched && { mostWatched: title(mostWatched) }),
				...(mostLoved && { mostLoved: title(mostLoved) }),
			}
		},
	})
}
export type WeekStats = Awaited<ReturnType<typeof weekStats>>
