import { badges } from "~/domain/badges"
import { badgeAccess, parseVisibility, isOptedOut } from "~/domain/profile"
import { hiddenFrom } from "~/server/community/block.server"
import { followingIds } from "~/server/community/follow.server"
import { loadProfileShell } from "~/server/profile/page.server"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { titlePath } from "~/utils/helpers"
import { parseTitleKey, titleKey } from "~/utils/title-key"
import { query, execute } from "~/utils/crate"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { type Card, present, people, rarityText } from "./view"

async function followed(viewer: string) {
	const [ids, hidden] = await Promise.all([followingIds(viewer), hiddenFrom(viewer)])
	const allowed = [...ids].filter((id) => !hidden.has(id))
	if (!allowed.length) return []
	const rows = await query<{
		user_id: string
		handle: string
		badge: string
		step: number
		visibility: string | null
	}>(
		`SELECT p.user_id,p.handle,b.badge,b.step,v.value AS visibility FROM doc.user_profile p JOIN doc.user_badge b ON p.user_id=b.user_id JOIN doc.user_setting n ON n.user_id=p.user_id AND n.key='profile_badge_notice_seen' LEFT JOIN doc.user_setting v ON v.user_id=p.user_id AND v.key='profile_visibility' WHERE n.value='yes' AND b.step>0 AND p.deleted_at IS NULL AND p.handle IS NOT NULL AND p.user_id IN (${allowed.map(() => "?")}) LIMIT 188000`,
		allowed,
	)
	return rows.flatMap((r) => {
		try {
			return [
				{
					...r,
					visibility: parseVisibility(JSON.parse(r.visibility ?? "{}")),
					seen: true,
					blocked: hidden.has(r.user_id),
				},
			]
		} catch {
			return []
		}
	})
}
type Stored = { badge: string; step: number; have: number; titles: string[] }
const seenBadge = (id: string) =>
	/^(shows-|time-|rare-(thousand|three|leap|exactly|from)|feature-(wish|once))/.test(id) &&
	!["time-every-month", "time-week-by-week", "time-still-here"].includes(id)
async function titles(user: string, rows: Stored[], access: ReturnType<typeof badgeAccess>) {
	const result = new Map<string, number[]>()
	for (const part of ["scores", "seen"] as const) {
		if (!access.title(part)) continue
		const candidates = rows.filter(
			(b) => b.step && b.titles?.length && seenBadge(b.badge) === (part === "seen"),
		)
		if (!candidates.length) continue
		const current = await query<{ media_type: "movie" | "show"; tmdb_id: number }>(
			part === "scores"
				? "SELECT media_type,tmdb_id FROM doc.user_score WHERE user_id=? AND score IS NOT NULL LIMIT 1000000"
				: "SELECT DISTINCT media_type,tmdb_id FROM doc.user_watch_log WHERE user_id=? LIMIT 1000000",
			[user],
		)
		const keys = new Map(
			current.map((t) => [t.media_type + ":" + t.tmdb_id, titleKey(t.media_type, t.tmdb_id)]),
		)
		for (const b of candidates)
			result.set(
				b.badge,
				b.titles.flatMap((k) => keys.get(k) ?? []),
			)
	}
	const display = await titleDisplays([...result.values()].flat())
	return (id: string) =>
		(result.get(id) ?? []).flatMap((k) => {
			const info = display.get(k)
			const { mediaType, tmdbId } = parseTitleKey(k)
			return info ? [{ name: info.title, href: titlePath(mediaType, tmdbId, info.title) }] : []
		})
}
/** The owner's unopened launch line. Every profile page asks, so a badge store outage never fails the page. */
export async function badgeLaunchLine(ownerId: string) {
	try {
		const [row] = await query<{ inbox_line: string | null }>(
			"SELECT inbox_line FROM doc.user_badge_launch WHERE user_id=? AND opened_at IS NULL",
			[ownerId],
		)
		return row?.inbox_line ?? undefined
	} catch {
		console.warn("Badge launch line unavailable")
		return undefined
	}
}
const openLaunch = (ownerId: string) =>
	execute(
		"UPDATE doc.user_badge_launch SET opened_at=CURRENT_TIMESTAMP WHERE user_id=? AND opened_at IS NULL",
		[ownerId],
	)
export async function loadBadges(request: Request, handle: string) {
	const loaded = await loadProfileShell(request, handle)
	if (loaded instanceof Response) throw loaded
	const { shell, ownerId, viewerId } = loaded
	const access = badgeAccess(shell.visibility, shell.viewer, !!shell.badgeNoticeSeen)
	if (!access.read) throw new Response(null, { status: 404 })
	const owner = shell.viewer === "owner"
	const [rows, unseen, rarity, follows] = await Promise.all([
		query<Stored>("SELECT badge,step,have,titles FROM doc.user_badge WHERE user_id=? LIMIT 500", [
			ownerId,
		]),
		owner
			? query<{ badge: string; n: number }>(
					"SELECT badge,count(*) AS n FROM doc.user_badge_step WHERE user_id=? AND seen_at IS NULL GROUP BY badge LIMIT 500",
					[ownerId],
				)
			: [],
		query<{ badge: string; step: number; earners: number; percent: number }>(
			"SELECT badge,step,earners,percent FROM doc.badge_rarity LIMIT 5000",
		),
		viewerId && shell.viewer !== "guest" ? followed(viewerId) : [],
	])
	const displays = await titles(ownerId, rows, access)
	const cards: Card[] = badges.map((b) => {
		const row = rows.find((r) => r.badge === b.id)
		const card = present(
			b,
			row?.step ?? 0,
			row?.have ?? 0,
			Number(unseen.find((r) => r.badge === b.id)?.n ?? 0),
			owner,
		)
		return {
			...card,
			titles: displays(card.id),
			following: people(
				follows.filter((f) => f.badge === card.id),
				card.step || 1,
			),
			rarity: card.steps.map((_, i) => {
				const measurement = rarity.find((r) => r.badge === card.id && r.step === i + 1)
				return measurement
					? rarityText(measurement.earners, measurement.percent)
					: "Measuring rarity"
			}),
		}
	})
	const inbox = owner ? await badgeLaunchLine(ownerId) : undefined
	return { shell, cards, owner, inbox }
}
export async function seen(request: Request, handle: string, id: string, step: number) {
	const loaded = await loadProfileShell(request, handle)
	if (loaded instanceof Response || loaded.shell.viewer !== "owner")
		throw new Response(null, { status: 403 })
	if (id === "launch") {
		await openLaunch(loaded.ownerId)
		return
	}
	const b = badges.find((b) => b.id === id)
	if (!b || !Number.isSafeInteger(step) || step < 1) throw new Response(null, { status: 400 })
	const { ownerId, shell } = loaded
	const result = await execute(
		"UPDATE doc.user_badge_step SET seen_at=CURRENT_TIMESTAMP WHERE user_id=? AND badge=? AND step<=? AND seen_at IS NULL",
		[ownerId, id, step],
	)
	if (result.rowcount) {
		await execute("REFRESH TABLE doc.user_badge_step")
		if (
			shell.badgeNoticeSeen &&
			shell.visibility.badges === "everyone" &&
			!isOptedOut(shell.visibility)
		)
			captureProductEvent(ownerId, "badge seen", { badge: b.secret ? "secret" : id, step })
	}
	await openLaunch(ownerId)
}
