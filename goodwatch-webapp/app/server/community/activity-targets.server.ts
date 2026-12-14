import { ACTIVITY_DAYS, BURST_MS } from "~/domain/activity"
import { query } from "~/utils/crate"
import type { Event } from "./activity-facts.server"

type RecordRow = Omit<Event, "at"> & { occurred_at: Date }
const select =
	"SELECT user_id,id,kind,media_type,tmdb_id,subject,occurred_at FROM doc.member_event WHERE user_id=?"
const eventOf = ({ occurred_at, ...rest }: RecordRow): Event => ({
	...rest,
	at: +new Date(occurred_at),
})
export const activityTarget = (owner: string, id: string) => `activity:${owner}:${id}`

// Inbox keeps lines beyond the feed window. Resolve only the requested keys while the events exist.
export async function targetEvents(owner: string, targets: readonly string[]) {
	const prefix = activityTarget(owner, "")
	const ids = [
		...new Set(targets.filter((t) => t.startsWith(prefix)).map((t) => t.slice(prefix.length))),
	]
	if (!ids.length) return []
	const rows = await query<RecordRow>(select + " AND id=ANY(?) LIMIT 1000", [owner, ids as never])
	return rows.map(eventOf)
}

// Only newer ratings can absorb this row. Follow the chain up to the first six-hour gap:
// a rating five hours ahead can itself belong to a burst ten hours ahead.
export async function reactionCandidates(owner: string, target: string) {
	const [event] = await targetEvents(owner, [target])
	const now = Date.now()
	const since = now - ACTIVITY_DAYS * 86400000
	if (!event || event.at < since || event.at > now) return []
	if (event.kind !== "rated") return [event]
	const newer = await query<RecordRow>(
		select +
			" AND kind='rated' AND (occurred_at>? OR (occurred_at=? AND id<?)) AND occurred_at<=? ORDER BY occurred_at ASC,id DESC LIMIT 1001",
		[owner, new Date(event.at), new Date(event.at), event.id, new Date(now)],
	)
	const ratings = [event]
	for (const row of newer) {
		const rating = eventOf(row)
		if (rating.at - ratings[ratings.length - 1].at > BURST_MS) break
		if (ratings.length === 1000) return [] // Never accept a burst whose anchor we cannot verify.
		ratings.push(rating)
	}
	ratings.reverse()
	// Only finishes of these shows can suppress a rating in Everything.
	const shows = ratings.flatMap((r) =>
		r.media_type === "show" && r.tmdb_id != null ? [r.tmdb_id] : [],
	)
	if (!shows.length) return ratings
	const finishes = await query<RecordRow>(
		select +
			" AND kind='finished' AND tmdb_id=ANY(?) AND occurred_at>=? AND occurred_at<=? LIMIT 1001",
		[
			owner,
			shows as never,
			new Date(Math.max(since, event.at - BURST_MS)),
			new Date(Math.min(now, ratings[0].at + BURST_MS)),
		],
	)
	return finishes.length > 1000 ? [] : [...ratings, ...finishes.map(eventOf)]
}
