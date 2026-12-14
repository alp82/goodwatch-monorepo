import { ACTIVITY_DAYS } from "~/domain/activity"
import { parseVisibility, sharesWithMembers } from "~/domain/profile"
import { showsBesideScore } from "~/domain/title-follows"
import { tastePath } from "~/domain/member-paths"
import { query } from "~/utils/crate"
import { canonicalTitleId } from "~/utils/title-identity"
import { titleKey } from "~/utils/title-key"
import { hiddenFrom } from "../community/block.server"
import { followingIds } from "../community/follow.server"
import { profilesOf } from "../community/followed-profiles.server"
import { getDisplayFields, MAX_KEYS } from "~/server/title-cards.server"
import { summary } from "./links.ts"

interface Subject {
	user_id: string
	media_type: "movie" | "show"
	tmdb_id: number
}
interface EventRow extends Subject {
	kind: "rated" | "finished"
	occurred_at: Date
}
// At most 300 events per call: hidden events can't turn one read into a walk of the whole window.
const MAX_PAGES = 5
const key = (row: Subject) => titleKey(row.media_type, row.tmdb_id)
const scoreKey = (row: Subject) => row.user_id + ":" + key(row)

async function scoresFor(rows: EventRow[]) {
	const keys = [...new Map(rows.map((row) => [scoreKey(row), row])).values()]
	const predicates = keys.map(() => "(user_id = ? AND tmdb_id = ? AND media_type = ?)")
	const scores = await query<Subject & { score: number }>(
		`SELECT user_id, tmdb_id, media_type, score FROM doc.user_score
		WHERE score > 0 AND (${predicates.join(" OR ")}) LIMIT ?`,
		keys.flatMap((row) => [row.user_id, row.tmdb_id, row.media_type]).concat([keys.length]),
	)
	return new Map(scores.map((row) => [scoreKey(row), row.score]))
}

async function visibleActors(viewer: string) {
	const actors = new Map<string, { handle: string; finishes: boolean }>()
	const following = await followingIds(viewer)
	if (!following.size) return actors
	const hidden = await hiddenFrom(viewer)
	const ids = [...following].filter((id) => id !== viewer && !hidden.has(id))
	if (!ids.length) return actors
	const { profiles } = await profilesOf(ids)
	for (const [id, profile] of profiles) {
		if (!showsBesideScore(id, { viewer, following, hidden, profiles })) continue
		const visibility = parseVisibility(
			profile.visibility === undefined ? {} : JSON.parse(profile.visibility),
		)
		if (!sharesWithMembers(visibility, "activity")) continue
		actors.set(id, {
			handle: profile.handle,
			finishes: sharesWithMembers(visibility, "seen") && sharesWithMembers(visibility, "shows"),
		})
	}
	return actors
}

export async function readFollowingActivity(
	viewer: string,
	origin: string,
	titleId?: string,
	now = Date.now(),
) {
	const actors = await visibleActors(viewer)
	const ids = [...actors.keys()]
	if (!ids.length) return { items: [], returned: 0 }
	const [type, id] = titleId?.split(":") ?? []
	const filter = titleId ? [type, canonicalTitleId(type, Number(id))] : []
	const items = []
	// A deleted score or hidden finish must not displace an older visible event.
	for (let offset = 0; items.length < 30 && offset < MAX_PAGES * MAX_KEYS; offset += MAX_KEYS) {
		const rows = await query<EventRow>(
			`SELECT user_id, kind, occurred_at, media_type, tmdb_id FROM doc.member_event
		WHERE user_id = ANY(?) AND kind IN ('rated', 'finished') AND occurred_at >= ? AND occurred_at <= ?
		${titleId ? "AND media_type = ? AND tmdb_id = ?" : ""}
		ORDER BY occurred_at DESC, user_id, id LIMIT ? OFFSET ?`,
			[
				ids as never,
				new Date(now - ACTIVITY_DAYS * 86400000),
				new Date(now),
				...filter,
				MAX_KEYS,
				offset,
			],
		)
		const visible = rows.filter((row) => row.kind === "rated" || actors.get(row.user_id)?.finishes)
		if (visible.length) {
			const [scores, displays] = await Promise.all([
				scoresFor(visible),
				getDisplayFields(visible.map(key)),
			])
			for (const row of visible) {
				const title = displays.get(key(row))
				const handle = actors.get(row.user_id)?.handle
				const score = scores.get(scoreKey(row)) ?? null
				if (!title || !handle || (row.kind === "rated" && score === null)) continue
				const url = new URL(tastePath(handle), origin).href
				items.push({
					...summary(title, origin),
					kind: row.kind,
					handle,
					score,
					date: new Date(row.occurred_at).toISOString(),
					profile_url: url,
					profile_link: `[@${handle}](${url})`,
				})
				if (items.length === 30) break
			}
		}
		if (rows.length < MAX_KEYS) break
	}
	return { items, returned: items.length }
}
