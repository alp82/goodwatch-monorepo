// Which badge-journal rows and stored rows are community activity (community-page spec, sections 1 and 2). Pure, with
// relative imports only, so the launch backfill script can run it with plain node.
import { type Change, bulkMinutes } from "../badges/activity.ts"
import {
	type MemberEvent,
	badgeEvent,
	finishedEvent,
	isActivityList,
	listEvent,
	ratedEvent,
} from "../../domain/activity.ts"

type Classified = Change & { quiet: boolean }
const isTitleType = (type: string): type is "movie" | "show" => type === "movie" || type === "show"
/** Watch origins that complete the badges' rule 2 (rules.ts: a watch of the last aired episode). */
const FINISHING_ORIGINS = new Set(["single", "upto", "season", "score"])

/**
 * The activity in a member's pending journal rows, once their scoring minute has closed and bulk classification is
 * final (the badge drain). Quiet rows (imports, undo, bulk minutes) never count.
 */
export function drainEvents(rows: Classified[]): MemberEvent[] {
	const events: MemberEvent[] = []
	for (const r of rows) {
		if (r.quiet || r.imported || r.source === "undo" || !isTitleType(r.type)) continue
		if (r.kind === "transition") {
			const t = r.transition
			if (r.type === "show" && t?.to === "seen" && t.rule === "2")
				events.push(finishedEvent(r.id, r.pass ?? 1, r.at))
			continue
		}
		// A first score of a whole title: no episode or season part, no prior score.
		if (!r.kind && !r.watch && !r.part && r.score && !r.previous)
			events.push(ratedEvent(r.type, r.id, r.at))
	}
	return events
}

type Stamp = number | string | Date
const ms = (at: Stamp) => new Date(at).getTime()
export type Backfilled = { userId: string; event: MemberEvent }

/**
 * Rated for the launch backfill, from user_score rows created in the window. Imported titles (`user:type:id`, from
 * user_import_item rows with apply_state 'added') and bulk minutes are left out, the way /stats leaves them out.
 */
export function backfillRated(
	scores: { user_id: string; media_type: string; tmdb_id: number; created_at: Stamp }[],
	imported: Set<string>,
): Backfilled[] {
	const byUser = new Map<string, typeof scores>()
	for (const r of scores) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r])
	const out: Backfilled[] = []
	for (const [userId, rows] of byUser) {
		const bulk = bulkMinutes(
			rows.map((r) => ({ id: r.media_type + ":" + r.tmdb_id, at: ms(r.created_at), score: 1 })),
		)
		for (const r of rows) {
			const at = ms(r.created_at)
			if (!isTitleType(r.media_type) || bulk.has(Math.floor(at / 60000))) continue
			if (imported.has(`${userId}:${r.media_type}:${r.tmdb_id}`)) continue
			out.push({ userId, event: ratedEvent(r.media_type, r.tmdb_id, at) })
		}
	}
	return out
}

/**
 * Finished for the launch backfill, from show watches logged in the window: a watch of the last regular episode that
 * had aired when it was logged, through a finishing origin, not imported. Once per member, show and pass, at the
 * earliest such watch.
 */
export function backfillFinished(
	watches: {
		user_id: string
		tmdb_id: number
		season_number: number
		episode_number: number
		origin: string
		pass: number | null
		import_id: string | null
		created_at: Stamp
	}[],
	episodes: Map<number, { season_number: number; episode_number: number; air_date: Stamp }[]>,
): Backfilled[] {
	const found = new Map<string, Backfilled>()
	for (const w of watches) {
		if (!FINISHING_ORIGINS.has(w.origin) || w.import_id != null) continue
		const at = ms(w.created_at)
		let last: { season_number: number; episode_number: number } | null = null
		for (const e of episodes.get(w.tmdb_id) ?? []) {
			if (e.season_number <= 0 || ms(e.air_date) > at) continue
			if (
				!last ||
				e.season_number > last.season_number ||
				(e.season_number === last.season_number && e.episode_number > last.episode_number)
			)
				last = e
		}
		if (!last || last.season_number !== w.season_number || last.episode_number !== w.episode_number)
			continue
		const event = finishedEvent(w.tmdb_id, w.pass ?? 1, at)
		const k = w.user_id + " " + event.id
		const prior = found.get(k)
		if (!prior || prior.event.occurredAt > at) found.set(k, { userId: w.user_id, event })
	}
	return [...found.values()]
}

/** Share lists for the launch backfill: public share cards created in the window, never AI-app collections. */
export function backfillLists(
	lists: {
		id: string
		user_id: string
		created_at: Stamp
		visibility: string
		collection_metadata: string | null
	}[],
): Backfilled[] {
	return lists
		.filter((l) => isActivityList({ visibility: l.visibility, collection: l.collection_metadata }))
		.map((l) => ({ userId: l.user_id, event: listEvent(l.id, ms(l.created_at)) }))
}

/**
 * Badge steps for the launch backfill: live steps only. Import, bulk and historical backfilled steps were stored
 * already seen at their reach time (evaluateBadges), so those are skipped.
 */
export function backfillBadges(
	steps: {
		user_id: string
		badge: string
		step: number
		reached_at: Stamp
		seen_at: Stamp | null
		by_import: boolean
	}[],
): Backfilled[] {
	return steps
		.filter((s) => !s.by_import && (s.seen_at == null || ms(s.seen_at) !== ms(s.reached_at)))
		.map((s) => ({ userId: s.user_id, event: badgeEvent(s.badge, s.step, ms(s.reached_at)) }))
}

/**
 * The backfill's tally of one Crate bulk_args answer: each row's rowcount is 1 when inserted, 0 when ON CONFLICT DO
 * NOTHING kept a stored event, and -2 when the row failed. A failure must never read as "stored already".
 */
export function bulkOutcome(results: { rowcount: number }[] | undefined) {
	const out = { inserted: 0, stored: 0, failed: 0 }
	for (const { rowcount } of results ?? []) {
		if (rowcount > 0) out.inserted += rowcount
		else if (rowcount === 0) out.stored++
		else out.failed++
	}
	return out
}
