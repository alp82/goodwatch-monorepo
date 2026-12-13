// feedback_report rows of kind `talk` (spec, section 6): the feedback store's own insert, so every report on a post
// lands on one row and one staff thread (dedupe_key, duplicate_count), plus reading a report and recording the staff's
// decisions on it in its metadata. No schema change: kind and metadata are free columns. SQL comes in from the caller,
// so tests run the same code on a fake.
import type { Report } from "../feedback/handler.server.ts"
import { feedbackStatusSchema } from "../feedback/schema.ts"
import { createFeedbackStore } from "../feedback/store.server.ts"
import type { TalkReportRow, TalkReports } from "./moderation.server.ts"

export type Sql = (
	sql: string,
	params: unknown[],
) => Promise<{ rowcount: number; json?: unknown[] }>

type Stored = Omit<TalkReportRow, "version" | "status"> & {
	kind: string
	status: unknown
	_version: number
}

export function createTalkReports(run: Sql): TalkReports {
	const feedback = createFeedbackStore(run)
	return {
		insert: (report: Report) => feedback.insert(report),
		discordId: (id, messageId, threadId) => feedback.discordId(id, messageId, threadId),
		async get(id) {
			// By primary key, so the read sees the latest write without a refresh.
			const result = await run(
				"SELECT id, kind, status, member_id, discord_thread_id, duplicate_count, metadata, _version FROM doc.feedback_report WHERE id = ?",
				[id],
			)
			const row = result.json?.[0] as Stored | undefined
			if (!row || row.kind !== "talk") return null
			const status = feedbackStatusSchema.safeParse(row.status)
			return {
				id: row.id,
				status: status.success ? status.data : "new",
				member_id: row.member_id,
				discord_thread_id: row.discord_thread_id,
				duplicate_count: row.duplicate_count,
				metadata: row.metadata,
				version: row._version,
			}
		},
		async update(id, version, fields) {
			const result = await run(
				"UPDATE doc.feedback_report SET status = ?, handled_by = ?, updated_at = ?, metadata = ? WHERE id = ? AND _version = ?",
				[fields.status, fields.handled_by, fields.updated_at, fields.metadata, id, version],
			)
			return result.rowcount === 1
		},
	}
}
