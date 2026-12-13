// Marking Inbox lines viewed (Q91: once at least half of a line has been on screen for a second) and Mark all read.
// A badge line is its step: viewing it marks the step seen, as the Badges tab does, so the earned banner and the tab
// agree. The launch line is opened the way See badges opens it.
import { VIEWED_BATCH, parseBadgeObject } from "~/domain/inbox"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { execute, query } from "~/utils/crate"
import { resetInboxCount } from "./count-cache.server"
import { inboxCount } from "./read.server"

const LAUNCH = "badge-launch"
const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ")

async function seeSteps(userId: string, objects: string[]) {
	let changed = false
	for (const object of objects) {
		const step = parseBadgeObject(object)
		if (!step) continue
		const result = await execute(
			"UPDATE doc.user_badge_step SET seen_at = CURRENT_TIMESTAMP WHERE user_id = ? AND badge = ? AND step <= ? AND seen_at IS NULL",
			[userId, step.badge, step.step],
		)
		if (result.rowcount) {
			changed = true
			captureProductEvent(userId, "badge seen", { badge: step.badge, step: step.step })
		}
	}
	if (changed) await execute("REFRESH TABLE doc.user_badge_step", [])
}

const openLaunch = (userId: string) =>
	execute(
		"UPDATE doc.user_badge_launch SET opened_at = CURRENT_TIMESTAMP WHERE user_id = ? AND opened_at IS NULL",
		[userId],
	)

/** Only the member's own stored lines, by id; anything else in the list is ignored. */
export function viewedIds(input: unknown): string[] {
	if (!Array.isArray(input)) return []
	return [
		...new Set(input.filter((id): id is string => typeof id === "string" && id.length <= 400)),
	].slice(0, VIEWED_BATCH)
}

export async function markViewed(userId: string, ids: string[]) {
	const stored = ids.filter((id) => id !== LAUNCH && !id.startsWith("available:"))
	if (ids.includes(LAUNCH)) await openLaunch(userId)
	if (stored.length) {
		const rows = await query<{ id: string; kind: string; subject: string }>(
			`SELECT id, kind, subject FROM doc.user_inbox WHERE user_id = ? AND id IN (${marks(stored.length)}) LIMIT ${VIEWED_BATCH}`,
			[userId, ...stored],
		)
		if (rows.length) {
			await execute(
				`UPDATE doc.user_inbox SET read_at = ? WHERE user_id = ? AND id IN (${marks(rows.length)}) AND read_at IS NULL`,
				[new Date(), userId, ...rows.map((r) => r.id)],
			)
			await seeSteps(
				userId,
				rows.filter((r) => r.kind === "badge").map((r) => r.subject),
			)
			await execute("REFRESH TABLE doc.user_inbox", [])
			await resetInboxCount(userId)
		}
	}
	return inboxCount(userId)
}

export async function markAllRead(userId: string) {
	const { count } = await inboxCount(userId)
	const badgeRows = await query<{ subject: string }>(
		"SELECT subject FROM doc.user_inbox WHERE user_id = ? AND kind = 'badge' AND read_at IS NULL LIMIT 1000",
		[userId],
	)
	await execute("UPDATE doc.user_inbox SET read_at = ? WHERE user_id = ? AND read_at IS NULL", [
		new Date(),
		userId,
	])
	await seeSteps(
		userId,
		badgeRows.map((r) => r.subject),
	)
	await openLaunch(userId)
	await execute("REFRESH TABLE doc.user_inbox", [])
	await resetInboxCount(userId)
	return { before: count, ...(await inboxCount(userId)) }
}
