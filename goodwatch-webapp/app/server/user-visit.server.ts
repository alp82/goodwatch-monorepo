import { execute } from "../utils/crate.ts"

const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TRACKED_MEMBERS = 10_000
const FAILURE_COOLDOWN_MS = 5 * 60_000
const berlinDay = new Intl.DateTimeFormat("en-CA", {
	timeZone: "Europe/Berlin",
})

export type VisitWriter = (userId: string, visitedAt: Date) => Promise<unknown>

type VisitMark = { day: string; retryAfter?: number }
const recorded = new Map<string, VisitMark>()
let testWriter: VisitWriter | null = null

export function setVisitWriterForTest(writer: VisitWriter | null): void {
	testWriter = writer
}

export function resetMemberVisitsForTest(): void {
	recorded.clear()
	testWriter = null
}

async function writeVisit(userId: string, visitedAt: Date): Promise<void> {
	if (testWriter) {
		await testWriter(userId, visitedAt)
		return
	}
	if (!process.env.CRATE_HOSTS) return
	await execute(
		`INSERT INTO doc.user_visit (user_id, last_visit_at, source, updated_at)
		VALUES (?, ?, 'visit', ?)
		ON CONFLICT (user_id) DO UPDATE SET
			last_visit_at = GREATEST(last_visit_at, excluded.last_visit_at),
			source = excluded.source,
			updated_at = excluded.updated_at`,
		[userId, visitedAt, visitedAt],
	)
}

/**
 * Records a signed-in member's visit at most once per Berlin calendar day.
 * Cheap (O(1) map lookup on repeat visits) and fire-and-forget so it never blocks a page.
 */
export function recordMemberVisit(userId: string, now = Date.now()): void {
	if (!ACCOUNT_ID.test(userId)) return
	const day = berlinDay.format(now)
	const existing = recorded.get(userId)
	if (existing?.day === day && (existing.retryAfter === undefined || now < existing.retryAfter)) {
		return
	}
	if (existing) {
		recorded.delete(userId)
	} else if (recorded.size >= MAX_TRACKED_MEMBERS) {
		const oldest = recorded.keys().next().value
		if (oldest !== undefined) recorded.delete(oldest)
	}
	const mark: VisitMark = { day }
	recorded.set(userId, mark)
	void writeVisit(userId, new Date(now)).catch((error) => {
		if (recorded.get(userId) === mark) {
			recorded.set(userId, { day, retryAfter: now + FAILURE_COOLDOWN_MS })
		}
		console.error("Failed to record member visit:", error)
	})
}
