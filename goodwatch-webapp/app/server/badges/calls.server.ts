import { query, insertRows } from "~/utils/crate"
import { hiddenFrom } from "../community/block.server"
import { receipt, type Change } from "./activity"
import { callAnswers, callCounts, peerCalls } from "./calls"
import { getProfileSettings } from "../profile/settings.server"
import { schedule } from "./record.server"

export async function goodCalls(user: string, actions: Change[], pending: Change[]) {
	const ledger = actions.filter((r) => r.kind === "call")
	const answers = pending.some((r) => !r.kind && Number(r.score) >= 6)
		? callAnswers(pending, (await getProfileSettings(user)).visibility)
		: new Set<string>()
	if (!ledger.length && !answers.size) return {}
	const hidden = await hiddenFrom(user)
	const peers = await query<{ followee_id: string; created_at: Date }>(
		"SELECT followee_id,created_at FROM doc.user_follow WHERE follower_id=? LIMIT 1000000",
		[user],
	)
	const followed = peers
		.filter((p) => p.followee_id !== user && !hidden.has(p.followee_id))
		.map((p) => ({ id: p.followee_id, since: +new Date(p.created_at) }))
	const events = !followed.length
		? []
		: await query<{ user_id: string; payload: string }>(
				answers.size
					? "SELECT user_id,payload FROM doc.user_badge_activity WHERE user_id = ANY(?) AND kind IN ('score','part','call') ORDER BY logged_at,event_id LIMIT 1000000"
					: "SELECT user_id,payload FROM doc.user_badge_activity WHERE user_id = ANY(?) AND kind='call' LIMIT 1000000",
				[followed.map((p) => p.id) as unknown as string],
			)
	const { earned, reverse } = peerCalls(
		user,
		followed,
		events.map((e) => ({ user: e.user_id, row: JSON.parse(e.payload) as Change })),
		actions,
		answers,
	)
	for (const [id, credit] of earned) {
		await insertRows(
			"user_badge_activity",
			["user_id", "event_id", "kind", "logged_at", "by_import", "payload"],
			credit.map((r) => [id, receipt(r), "call", new Date(r.at), false, JSON.stringify(r)]),
			{ conflict: ["user_id", "event_id"] },
		)
		schedule(id)
	}
	return callCounts(
		ledger.filter((r) => !hidden.has(r.token!)),
		reverse,
	)
}
