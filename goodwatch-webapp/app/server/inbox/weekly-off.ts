// The Weekly email's one-tap off (Inbox spec, Turning it on and off): a link signed for one member, an HMAC of their
// id and this purpose with the server's secret, so the link works without signing in and can't be made for anyone
// else. The page it opens has one button, so link scanners that fetch it don't switch anything off; mail apps use the
// List-Unsubscribe headers and POST to the same address (RFC 8058).
import { createHmac, timingSafeEqual } from "node:crypto"

export const WEEKLY_OFF_PATH = "/email/weekly-off"
const PURPOSE = "weekly-email-off"

export function weeklyOffToken(userId: string, secret: string) {
	return createHmac("sha256", secret).update(`${PURPOSE}:${userId}`).digest("base64url")
}

export function weeklyOffValid(
	userId: string | null | undefined,
	token: string | null | undefined,
	secret: string | undefined,
) {
	if (!userId || !token || !secret) return false
	const expected = Buffer.from(weeklyOffToken(userId, secret))
	const given = Buffer.from(token)
	return given.length === expected.length && timingSafeEqual(given, expected)
}

export function weeklyOffUrl(origin: string, userId: string, secret: string) {
	const url = new URL(WEEKLY_OFF_PATH, origin)
	url.searchParams.set("u", userId)
	url.searchParams.set("t", weeklyOffToken(userId, secret))
	return url.toString()
}

/** One-click unsubscribe (RFC 8058) and a mailto for mail apps without it. */
export function unsubscribeHeaders(offUrl: string, mailbox: string) {
	return {
		"List-Unsubscribe": `<${offUrl}>, <mailto:${mailbox}?subject=${encodeURIComponent("Turn off the weekly email")}>`,
		"List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
	}
}
