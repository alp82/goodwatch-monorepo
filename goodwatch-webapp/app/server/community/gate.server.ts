import { FOLLOW_GATE_SCORES, type GateFailure, type GateMissing } from "~/domain/community"
import { getProfileByUserId } from "~/server/share-lists/view.server"
import { query } from "~/utils/crate"

export type SessionMember = { id: string; email_confirmed_at?: string | null }
export async function followGate(me: SessionMember): Promise<{ ok: true } | GateFailure> {
	const [profile, [row]] = await Promise.all([
		getProfileByUserId(me.id),
		query<{ n: number }>(
			"SELECT count(*) AS n FROM doc.user_score WHERE user_id = ? AND score IS NOT NULL AND media_type IN ('movie', 'show')",
			[me.id],
		),
	])
	const scored = Number(row.n)
	const missing: GateMissing[] = []
	if (!profile?.handle) missing.push("handle")
	if (!me.email_confirmed_at) missing.push("email")
	if (scored < FOLLOW_GATE_SCORES) missing.push("scores")
	return missing.length ? { ok: false, missing, scored } : { ok: true }
}
