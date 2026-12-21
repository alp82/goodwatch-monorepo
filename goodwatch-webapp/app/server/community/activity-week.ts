import { lastSevenDays, type ActivityKind } from "../../domain/activity.ts"
import { MIN_TITLE_MEMBERS } from "../stats/members.ts"

type Fact = {
	userId: string
	kind: ActivityKind
	at: number
	titleKey?: number
	score?: number | null
}
export function weeklyCounts(events: Fact[], now: number) {
	const since = lastSevenDays(now)
	const week = events.filter((e) => e.at >= since && e.at <= now)
	const people = (rows: Fact[]) => new Set(rows.map((r) => r.userId)).size
	const members = people(week)
	const ratings = week.filter((e) => e.kind === "rated")
	const finished = week.filter((e) => e.kind === "finished")
	function most(rows: Fact[]) {
		const groups = new Map<number, Set<string>>()
		for (const { titleKey, userId } of rows) {
			if (titleKey == null) continue
			const group = groups.get(titleKey) ?? new Set<string>()
			group.add(userId)
			groups.set(titleKey, group)
		}
		return [...groups]
			.filter(([, ids]) => ids.size >= MIN_TITLE_MEMBERS)
			.sort(([a, x], [b, y]) => y.size - x.size || a - b)[0]?.[0]
	}
	const mostWatched = most([...ratings, ...finished])
	const mostLoved = most(ratings.filter((e) => (e.score ?? 0) >= 8))
	return {
		...(members >= MIN_TITLE_MEMBERS && { members }),
		...(people(ratings) >= MIN_TITLE_MEMBERS && { ratings: ratings.length }),
		...(people(finished) >= MIN_TITLE_MEMBERS && { finished: finished.length }),
		...(mostWatched && { mostWatched }),
		...(mostLoved && { mostLoved }),
	}
}
