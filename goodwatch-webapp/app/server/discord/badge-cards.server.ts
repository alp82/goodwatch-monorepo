import { badges } from "../../domain/badges.ts"
import { badgeCardPath, badgePath, previewShows } from "../../domain/badge-moment.ts"
import { isOptedOut, type ProfileVisibility } from "../../domain/profile.ts"
import { publicVisibility, roster } from "./audience.server.ts"
import { AMBER, container, message, textCard, type Component } from "./cards.ts"
import { hiddenPartCard } from "./profile-cards.ts"
import { discordRest } from "./rest.server.ts"

type Earned = { badge: string; step: number }
export type BadgeData = {
	handle: string | null
	visibility: ProfileVisibility
	blocked: boolean
	earned: Earned[]
}

// Read through primary keys on every press. Neither a cached link nor a preview authorizes a share.
export async function badgeData(discord: string, guild?: string): Promise<BadgeData | null> {
	const { query } = await import("../../utils/crate")
	const [link] = await query<{ user_id: string }>(
		"SELECT user_id FROM doc.user_discord_link WHERE discord_user_id=? AND deleted_at IS NULL",
		[discord],
	)
	if (!link) return null
	const user = link.user_id
	const [[profile], [setting], earned, blocks] = await Promise.all([
		query<{ handle: string | null }>(
			"SELECT handle FROM doc.user_profile WHERE user_id=? AND deleted_at IS NULL",
			[user],
		),
		query<{ value: string }>(
			"SELECT value FROM doc.user_setting WHERE user_id=? AND key='profile_visibility'",
			[user],
		),
		query<Earned>(
			"SELECT b.badge,b.step FROM doc.user_badge b JOIN doc.user_badge_step s ON s.user_id=b.user_id AND s.badge=b.badge AND s.step=b.step WHERE b.user_id=? AND b.step>0 ORDER BY s.reached_at DESC,b.badge LIMIT 500",
			[user],
		),
		query<{ discord_user_id: string }>(
			`SELECT l.discord_user_id FROM doc.user_block b JOIN doc.user_discord_link l ON l.user_id=b.blocked_id WHERE b.blocker_id=? AND l.deleted_at IS NULL
 UNION ALL SELECT l.discord_user_id FROM doc.user_block b JOIN doc.user_discord_link l ON l.user_id=b.blocker_id WHERE b.blocked_id=? AND l.deleted_at IS NULL LIMIT 10000`,
			[user, user],
		),
	])
	let blocked = blocks.length > 0
	// A DM or an inaccessible server has no verifiable audience. Fail closed if there are linked blocks.
	if (blocked && guild && blocks.length < 10000) {
		const audience = await roster(
			guild,
			discordRest({ botToken: process.env.DISCORD_BOT_TOKEN }),
			AbortSignal.timeout(1600),
		)
		blocked = blocks.some((row) => audience.has(row.discord_user_id))
	}
	return {
		handle: profile?.handle ?? null,
		visibility: publicVisibility(setting?.value ?? null),
		earned,
		blocked,
	}
}

export function badgeReply(data: BadgeData, interaction: string, press?: string) {
	const { visibility, handle, blocked } = data
	if (!handle) return textCard("Pick a handle on GoodWatch to share a badge.")
	if (visibility.badges !== "everyone") return hiddenPartCard("badges", visibility.badges)
	if (blocked || isOptedOut(visibility)) return textCard("Your badges can’t be shared here.")
	const key = (row: Earned) => `gw:badge:${handle}:${row.badge}:${row.step}`
	const row = data.earned.find(
		(r) =>
			previewShows(visibility, r.step) &&
			(!press || key(r) === press) &&
			badges.some((b) => b.id === r.badge && !b.secret),
	)
	if (!row)
		return textCard(
			press ? "That badge changed. Run /badges again." : "You have no public badges to share yet.",
		)
	const origin = "https://goodwatch.app"
	const buttons: Component[] = [
		{ type: 2, style: 5, label: "Open on GoodWatch", url: origin + badgePath(handle, row.badge) },
	]
	if (!press) buttons.push({ type: 2, style: 2, label: "Share to channel", custom_id: key(row) })
	// A distinct proxy URL makes Discord fetch the public image again for the shared copy.
	const url = origin + badgeCardPath(handle, row.badge) + "?v=" + encodeURIComponent(interaction)
	return message(
		[
			container(
				[
					{ type: 12, items: [{ media: { url }, description: `@${handle} on GoodWatch` }] },
					{ type: 1, components: buttons },
				],
				AMBER,
			),
		],
		!press,
	)
}
