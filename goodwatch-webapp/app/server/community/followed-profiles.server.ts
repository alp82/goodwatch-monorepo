import type { FollowedProfile } from "~/domain/title-follows"
import { query } from "~/utils/crate"
import { handleProblem } from "~/utils/handles"

// At most 1,000 profile IDs, with up to five settings each.
export async function profilesOf(
	ids: string[],
	purpose: "all" | "handles" | "lists" | "scores" = "all",
) {
	const keys = ["profile_public_notice_seen", "profile_avatar", "profile_provider_photo"]
	if (purpose !== "handles") keys.push("profile_visibility")
	if (purpose === "all") keys.push("profile_badge_notice_seen")

	const [rows, settings] = await Promise.all([
		query<{ user_id: string; handle: string | null; created_at: number | null }>(
			"SELECT user_id, handle, created_at FROM doc.user_profile WHERE user_id = ANY(?) AND deleted_at IS NULL LIMIT 1000",
			[ids as never],
		),
		query<{ user_id: string; key: string; value: string }>(
			`SELECT user_id, key, value FROM doc.user_setting WHERE user_id = ANY(?) AND key IN ('${keys.join("','")}') LIMIT ${Math.min(1000, ids.length) * keys.length}`,
			[ids as never],
		),
	])
	const stored = new Map<string, Record<string, string>>()
	for (const { user_id, key, value } of settings)
		stored.set(user_id, { ...stored.get(user_id), [key]: value })
	const profiles = new Map<string, FollowedProfile>()
	for (const row of rows) {
		if (!row.handle || handleProblem(row.handle)) continue
		const s = stored.get(row.user_id) ?? {}
		profiles.set(row.user_id, {
			handle: row.handle,
			claimedAt: row.created_at == null ? null : new Date(row.created_at).toISOString(),
			noticeSeen: s.profile_public_notice_seen === "yes",
			visibility: s.profile_visibility,
		})
	}
	return { profiles, stored }
}
