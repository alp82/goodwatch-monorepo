// doc.member_event: each community activity event recorded once (community-page spec, section 2). Every query is keyed
// by user_id or bounded by occurred_at; nothing joins user_score.
import { ACTIVITY_KEEP_DAYS, type MemberEvent } from "~/domain/activity"
import { resetActivity } from "./activity-cache.server"
import { execute, insertRows } from "~/utils/crate"

const COLUMNS = ["user_id", "id", "kind", "media_type", "tmdb_id", "subject", "occurred_at"]
const row = (userId: string, e: MemberEvent) => [
	userId,
	e.id,
	e.kind,
	e.mediaType,
	e.tmdbId,
	e.subject,
	new Date(e.occurredAt),
]

/**
 * Inserts events that aren't stored yet; a stored id keeps its first time. Never throws: a producer never fails its own
 * write over activity, it logs and moves on.
 */
export async function recordEvents(userId: string, events: MemberEvent[]): Promise<number> {
	if (!events.length) return 0
	try {
		const { rowcount } = await insertRows(
			"member_event",
			COLUMNS,
			events.map((e) => row(userId, e)),
			{ conflict: ["user_id", "id"] },
		)
		if (rowcount > 0) await resetActivity()
		return rowcount
	} catch (error) {
		console.warn("Activity event not recorded:", (error as Error)?.message)
		return 0
	}
}

/** Fire and forget, so the producer's own write never waits on activity. */
export function recordEvent(userId: string, ...events: MemberEvent[]): void {
	void recordEvents(userId, events)
}

/** Account deletion. The refresh lets the DELETE see events written in the last second. */
export async function deleteEvents(userId: string): Promise<void> {
	await execute("REFRESH TABLE doc.member_event", [])
	await execute("DELETE FROM doc.member_event WHERE user_id = ?", [userId])
	await resetActivity()
}

/** The nightly job keeps 90 days. */
export async function purgeEvents(now: number): Promise<void> {
	await execute("DELETE FROM doc.member_event WHERE occurred_at < ?", [
		new Date(now - ACTIVITY_KEEP_DAYS * 86_400_000),
	])
}
