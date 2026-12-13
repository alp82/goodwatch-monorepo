import type { ActionFunctionArgs } from "@remix-run/node"
import { getUserIdFromRequest } from "~/utils/auth"
import { query, insertRows } from "~/utils/crate"
import { feedbackStaff } from "~/server/feedback/corrections"
import { getUserLink } from "~/server/discord/link.server"
import { shipFix } from "~/server/badges/fixes"
import { receipt } from "~/server/badges/activity"
import { schedule } from "~/server/badges/record.server"

/** POST {fix: "stable-release-or-issue-ref"} after deployment. Only explicitly listed staff can attest shipment. */
export async function action({ request, params }: ActionFunctionArgs) {
	if (request.method !== "POST") return new Response(null, { status: 405 })
	const origin =
		process.env.APP_ORIGIN ||
		(process.env.NODE_ENV === "production" ? "https://goodwatch.app" : new URL(request.url).origin)
	if (
		request.headers.get("origin") !== origin ||
		request.headers.get("content-type")?.split(";")[0] !== "application/json"
	)
		return new Response(null, { status: 403 })
	const user = await getUserIdFromRequest({ request, fresh: true })
	const link = user ? await getUserLink(user) : null
	const body = await request.json().catch(() => null)
	const status = await shipFix(params.reportId ?? "", body?.fix, {
		staff: feedbackStaff(link?.discord_user_id),
		async reporter(id) {
			const [report] = await query<{ member_id: string | null }>(
				"SELECT member_id FROM doc.feedback_report WHERE id=? AND kind='bug' AND status IN ('new','in_progress','done')",
				[id],
			)
			return report?.member_id ?? null
		},
		async write(member, row) {
			// Acknowledge only a durable receipt. Conflict means this report has already been processed.
			await insertRows(
				"user_badge_activity",
				["user_id", "event_id", "kind", "logged_at", "by_import", "payload"],
				[[member, receipt(row), "fix", new Date(row.at), false, JSON.stringify(row)]],
				{ conflict: ["user_id", "event_id"] },
			)
			schedule(member)
		},
	})
	return new Response(null, { status })
}
