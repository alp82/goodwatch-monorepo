import { badges } from "../../domain/badges.ts"
import { badgeCardPath, badgePath, previewShows } from "../../domain/badge-moment.ts"
import { isOptedOut, type ProfileVisibility } from "../../domain/profile.ts"
import { blockedIn, publicVisibility } from "./audience.server.ts"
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

export type ShareAudience = {
	user: string
	handle: string | null
	visibility: ProfileVisibility
	blocked: boolean
}

/**
 * Who is sharing and whether this audience may see it, read through primary keys on every press: the linked member,
 * their handle and who sees which part, and whether anyone on either side of one of their blocks is in this server. A
 * DM or an inaccessible server has no verifiable audience, so linked blocks fail closed. Neither a cached link nor a
 * preview authorizes a share. Null when the Discord user isn't linked.
 */
export async function shareAudience(
	discord: string,
	guild?: string,
): Promise<ShareAudience | null> {
	const { query } = await import("../../utils/crate")
	const [link] = await query<{ user_id: string }>(
		"SELECT user_id FROM doc.user_discord_link WHERE discord_user_id=? AND deleted_at IS NULL",
		[discord],
	)
	if (!link) return null
	return memberAudience(link.user_id, guild)
}

// A Taste twin may not have linked Discord. Check their audience by GoodWatch ID.
export async function memberAudience(user: string, guild?: string): Promise<ShareAudience> {
	const { query } = await import("../../utils/crate")
	const [[profile], [setting], blocks] = await Promise.all([
		query<{ handle: string | null }>(
			"SELECT handle FROM doc.user_profile WHERE user_id=? AND deleted_at IS NULL",
			[user],
		),
		query<{ value: string }>(
			"SELECT value FROM doc.user_setting WHERE user_id=? AND key='profile_visibility'",
			[user],
		),
		query<{ discord_user_id: string }>(
			`SELECT l.discord_user_id FROM doc.user_block b JOIN doc.user_discord_link l ON l.user_id=b.blocked_id WHERE b.blocker_id=? AND l.deleted_at IS NULL
 UNION ALL SELECT l.discord_user_id FROM doc.user_block b JOIN doc.user_discord_link l ON l.user_id=b.blocker_id WHERE b.blocked_id=? AND l.deleted_at IS NULL LIMIT 10000`,
			[user, user],
		),
	])
	const blocked =
		blocks.length >= 10000 ||
		(await blockedIn(
			guild,
			blocks.map((row) => row.discord_user_id),
			discordRest({ botToken: process.env.DISCORD_BOT_TOKEN }),
			AbortSignal.timeout(1600),
		))
	return {
		user,
		handle: profile?.handle ?? null,
		visibility: publicVisibility(setting?.value ?? null),
		blocked,
	}
}

export async function badgeData(discord: string, guild?: string): Promise<BadgeData | null> {
	const audience = await shareAudience(discord, guild)
	if (!audience) return null
	const { query } = await import("../../utils/crate")
	const earned = await query<Earned>(
		"SELECT b.badge,b.step FROM doc.user_badge b JOIN doc.user_badge_step s ON s.user_id=b.user_id AND s.badge=b.badge AND s.step=b.step WHERE b.user_id=? AND b.step>0 ORDER BY s.reached_at DESC,b.badge LIMIT 500",
		[audience.user],
	)
	return {
		handle: audience.handle,
		visibility: audience.visibility,
		earned,
		blocked: audience.blocked,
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
