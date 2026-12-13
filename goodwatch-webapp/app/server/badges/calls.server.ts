import { query, insertRows } from "~/utils/crate"
import { hiddenFrom } from "../community/block.server"
import { receipt, type Change } from "./activity"
import { calls, callAnswers, callCounts } from "./calls"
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
	const reverse: Change[] = []
	for (const { followee_id: id, created_at } of peers) {
		if (id === user || hidden.has(id)) continue
		const events = await query<{ payload: string }>(
			answers.size
				? "SELECT payload FROM doc.user_badge_activity WHERE user_id=? AND kind IN ('score','part','call') ORDER BY logged_at,event_id LIMIT 1000000"
				: "SELECT payload FROM doc.user_badge_activity WHERE user_id=? AND kind='call' LIMIT 1000000",
			[id],
		)
		const rows = events.map((e) => JSON.parse(e.payload) as Change)
		for (const r of rows)
			if (r.kind === "call" && r.token === user) reverse.push({ ...r, token: id })
		if (!answers.size) continue
		const earned = calls(user, +new Date(created_at), rows, actions).filter((r) =>
			actions.some(
				(a) => a.at === r.at && a.id === r.id && a.type === r.type && answers.has(receipt(a)),
			),
		)
		if (!earned.length) continue
		await insertRows(
			"user_badge_activity",
			["user_id", "event_id", "kind", "logged_at", "by_import", "payload"],
			earned.map((r) => [id, receipt(r), "call", new Date(r.at), false, JSON.stringify(r)]),
			{ conflict: ["user_id", "event_id"] },
		)
		schedule(id)
		reverse.push(...earned.map((r) => ({ ...r, token: id })))
	}
	return callCounts(
		ledger.filter((r) => !hidden.has(r.token!)),
		reverse,
	)
}
