// Writing Inbox lines: the one interface every producer uses (follows and badge steps today, Talk's replies,
// reactions and share-list comments when Talk ships). A producer calls `addLine` after its own write and never fails
// over it: an Inbox error is logged and swallowed. The member's switch for a kind doesn't stop writing, so turning it
// back on shows the lines again.
import { FOLLOW_REPEAT_DAYS, INBOX_KEEP_DAYS, type StoredKind, gatherId } from "~/domain/inbox"
import { previousPickWeeks, weekKey } from "../../domain/weekly-email.ts"
import { execute, query } from "~/utils/crate"
import { toldPremieres } from "./weekly-premieres.ts"
import { resetInboxCount } from "./count-cache.server"

const DAY = 86_400_000
const toldStore = toldPremieres(query, execute)

export interface NewLine {
	kind: StoredKind
	/** `badge:<badge>:<step>`, or the Talk post the line is about (Talk chooses its keys); empty for follow. */
	object?: string
	/** The member who did it; none for badge steps. */
	actorId?: string
	/** Reaction lines: the emoji the actor reacted with. */
	reaction?: string
	/** Adds to the bell's number while new. Every stored kind counts today. */
	counts?: boolean
	at?: Date
}

type Row = { id: string; actor_ids: string[] | null; reactions: Record<string, string[]> | null }

async function sameFollowLately(userId: string, actorId: string, at: Date) {
	const rows = await query<{ id: string }>(
		"SELECT id FROM doc.user_inbox WHERE user_id = ? AND kind = 'follow' AND ? = ANY(actor_ids) AND created_at > ? LIMIT 1",
		[userId, actorId, new Date(+at - FOLLOW_REPEAT_DAYS * DAY)],
	)
	return rows.length > 0
}

async function reactionsWith(userId: string, id: string, actorId: string, emoji: string) {
	const [row] = await query<Row>(
		"SELECT id, actor_ids, reactions FROM doc.user_inbox WHERE user_id = ? AND id = ?",
		[userId, id],
	)
	const reactions = { ...(row?.reactions ?? {}) }
	reactions[actorId] = [...new Set([...(reactions[actorId] ?? []), emoji])]
	return reactions
}

async function write(userId: string, line: NewLine) {
	const object = line.object ?? ""
	const at = line.at ?? new Date()
	const actor = line.actorId
	if (actor === userId) return false
	if ((line.kind === "badge") !== !actor) return false
	if (line.kind === "reaction" && !line.reaction) return false
	if (line.kind === "follow" && actor && (await sameFollowLately(userId, actor, at))) return false
	const id = gatherId(line.kind, object, at)
	const reactions =
		line.kind === "reaction" && actor && line.reaction
			? await reactionsWith(userId, id, actor, line.reaction)
			: null
	// A new actor on a line already read makes it new again.
	await execute(
		`INSERT INTO doc.user_inbox (user_id, id, kind, subject, actor_ids, reactions, counts, created_at, updated_at, read_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
ON CONFLICT (user_id, id) DO UPDATE SET actor_ids = array_unique(actor_ids, excluded.actor_ids), reactions = excluded.reactions, updated_at = excluded.updated_at, read_at = NULL`,
		[
			userId,
			id,
			line.kind,
			object,
			(actor ? [actor] : []) as unknown as string,
			reactions as unknown as string,
			(line.counts ?? true) as unknown as string,
			at,
			at,
		],
	)
	// An immediate switch searches by subject and actor, outside the primary key.
	if (line.kind === "reaction") await execute("REFRESH TABLE doc.user_inbox", [])
	await resetInboxCount(userId)
	return true
}

/** Adds a line or gathers the actor into today's line. Never throws: answers whether it wrote. */
export async function addLine(userId: string, line: NewLine): Promise<boolean> {
	try {
		return await write(userId, line)
	} catch (error) {
		console.warn("Inbox line not added:", (error as Error)?.message)
		return false
	}
}

/**
 * Takes an actor back out of the lines about one object: an unreaction (just that emoji when given) or a deleted
 * reply. A line left without actors is deleted. Never throws.
 */
export async function removeActor(
	userId: string,
	kind: StoredKind,
	object: string,
	actorId: string,
	reaction?: string,
): Promise<void> {
	try {
		const rows = await query<Row>(
			"SELECT id, actor_ids, reactions FROM doc.user_inbox WHERE user_id = ? AND kind = ? AND subject = ? AND ? = ANY(actor_ids) LIMIT 400",
			[userId, kind, object, actorId],
		)
		const gone: string[] = []
		for (const row of rows) {
			const reactions = row.reactions ? { ...row.reactions } : null
			let leaves = true
			if (reactions && reaction) {
				reactions[actorId] = (reactions[actorId] ?? []).filter((e) => e !== reaction)
				leaves = reactions[actorId].length === 0
			}
			if (reactions && leaves) delete reactions[actorId]
			const actors = (row.actor_ids ?? []).filter((id) => !leaves || id !== actorId)
			if (!actors.length) {
				gone.push(row.id)
				continue
			}
			await execute(
				"UPDATE doc.user_inbox SET actor_ids = ?, reactions = ? WHERE user_id = ? AND id = ?",
				[actors as unknown as string, reactions as unknown as string, userId, row.id],
			)
		}
		if (gone.length) {
			await execute("REFRESH TABLE doc.user_inbox", [])
			await execute(
				`DELETE FROM doc.user_inbox WHERE user_id = ? AND id IN (${gone.map(() => "?").join(", ")})`,
				[userId, ...gone],
			)
		}
		if (rows.length && kind === "reaction") await execute("REFRESH TABLE doc.user_inbox", [])
		if (rows.length) await resetInboxCount(userId)
	} catch (error) {
		console.warn("Inbox actor not removed:", (error as Error)?.message)
	}
}

/** Account deletion: the member's own lines and Weekly email log. */
export async function deleteInbox(userId: string) {
	await execute("REFRESH TABLE doc.user_inbox, doc.user_weekly_email, doc.user_weekly_pick", [])
	await execute("DELETE FROM doc.user_weekly_pick WHERE user_id = ?", [userId])
	await execute("DELETE FROM doc.user_inbox WHERE user_id = ?", [userId])
	await execute("DELETE FROM doc.user_weekly_email WHERE user_id = ?", [userId])
	await toldStore.forget(userId)
}

/** Keep lines and told premieres for a year, and picks for the current and previous eight ISO weeks. */
export async function pruneInbox(now = Date.now()) {
	await execute("REFRESH TABLE doc.user_inbox", [])
	const result = await execute("DELETE FROM doc.user_inbox WHERE updated_at < ?", [
		new Date(now - INBOX_KEEP_DAYS * DAY),
	])
	const weeks = previousPickWeeks(weekKey(now))
	await execute("REFRESH TABLE doc.user_weekly_pick", [])
	await execute("DELETE FROM doc.user_weekly_pick WHERE week < ?", [weeks[weeks.length - 1]])
	await toldStore.prune(weekKey(now - INBOX_KEEP_DAYS * DAY))
	return result
}

/**
 * On a deployed page server: once a UTC day, delete the lines older than a year (reading already hides them). One
 * process wins the day through Redis, like the badges' nightly recount.
 */
export function startInboxUpkeep() {
	if (
		process.env.NODE_ENV !== "production" ||
		!/^[a-f0-9]{40}$/.test(process.env.SOURCE_COMMIT ?? "")
	)
		return
	const run = async () => {
		const { getRedisCluster } = await import("~/utils/cache")
		const redis = getRedisCluster()
		const key = "inbox:prune:" + new Date().toISOString().slice(0, 10)
		if (!redis || !(await redis.set(key, "1", "EX", 172800, "NX"))) return
		await pruneInbox()
	}
	setInterval(
		() => run().catch(() => console.warn("Inbox upkeep failed, will retry")),
		3_600_000,
	).unref()
}
