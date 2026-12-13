import { json } from "@remix-run/node"
import { endFollows } from "./edges.server"
import { BLOCKS_PER_DAY } from "~/domain/community"
import { getProfileByHandle } from "~/server/share-lists/view.server"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { execute, query } from "~/utils/crate"
import { enforce } from "./limits.server"

export function missing(): never {
	throw new Response("Not found", {
		status: 404,
		headers: { "Cache-Control": "private, no-store" },
	})
}
export async function targetId(me: string, handle: string) {
	const target = await getProfileByHandle(handle)
	if (!target) missing()
	if (target.userId === me) throw json({ error: "Choose another member." }, { status: 400 })
	return target.userId
}
async function hasBlocked(a: string, b: string) {
	return (
		(
			await query<{ blocked_id: string }>(
				"SELECT blocked_id FROM doc.user_block WHERE blocker_id = ? AND blocked_id = ?",
				[a, b],
			)
		).length > 0
	)
}
async function pair(a: string, b: string) {
	return Promise.all([hasBlocked(a, b), hasBlocked(b, a)])
}
export async function blockedEitherWay(a: string, b: string) {
	return a !== b && (await pair(a, b)).some(Boolean)
}

// Check the live identity before any shared profile, match or list cache.
export async function guardProfile(viewer: string | null, handle: string) {
	if (!viewer) return
	const owner = await getProfileByHandle(handle)
	if (!owner) missing()
	if (owner.userId === viewer) return
	const [mine, theirs] = await pair(viewer, owner.userId)
	if (mine)
		throw json(
			{ blockedHandle: owner.handle },
			{ status: 403, headers: { "Cache-Control": "private, no-store" } },
		)
	if (theirs) missing()
}

export async function guardList(viewer: string, id: string) {
	const [list] = await query<{ user_id: string }>(
		"SELECT user_id FROM doc.user_list WHERE id = ? AND deleted_at IS NULL",
		[id],
	)
	if (!list || (await blockedEitherWay(viewer, list.user_id))) missing()
}

export async function hiddenFrom(userId: string) {
	const rows = await query<{ blocker_id: string; blocked_id: string }>(
		"SELECT blocker_id, blocked_id FROM doc.user_block WHERE blocker_id = ? OR blocked_id = ? LIMIT 1000000",
		[userId, userId],
	)
	return new Set(rows.map((row) => (row.blocker_id === userId ? row.blocked_id : row.blocker_id)))
}

export async function blockedHandles(userId: string, both = false) {
	const rows = await query<{ handle: string }>(
		`SELECT p.handle FROM doc.user_profile p JOIN doc.user_block b ON p.user_id = b.blocked_id WHERE b.blocker_id = ? AND p.deleted_at IS NULL
${both ? "UNION ALL SELECT p.handle FROM doc.user_profile p JOIN doc.user_block b ON p.user_id = b.blocker_id WHERE b.blocked_id = ? AND p.deleted_at IS NULL" : ""} LIMIT 1000000`,
		both ? [userId, userId] : [userId],
	)
	return rows.map((row) => row.handle).sort()
}

export async function block(me: string, handle: string) {
	const other = await targetId(me, handle)
	if (!(await hasBlocked(me, other))) {
		await enforce(
			"block",
			me,
			[{ limit: BLOCKS_PER_DAY, seconds: 86400 }],
			"Try blocking again tomorrow.",
		)
		await execute(
			"INSERT INTO doc.user_block (blocker_id, blocked_id, created_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT (blocker_id, blocked_id) DO NOTHING",
			[me, other],
		)
		captureProductEvent(me, "member blocked")
	}
	await execute("REFRESH TABLE doc.user_block", [])
	await endFollows(me, other)
	return { blocked: true }
}

export async function unblock(me: string, handle: string) {
	const other = await targetId(me, handle)
	const result = await execute(
		"DELETE FROM doc.user_block WHERE blocker_id = ? AND blocked_id = ?",
		[me, other],
	)
	await execute("REFRESH TABLE doc.user_block", [])
	if (result.rowcount) captureProductEvent(me, "member unblocked")
	return { blocked: false }
}

export async function deleteBlocks(id: string) {
	await execute("DELETE FROM doc.user_block WHERE blocker_id = ? OR blocked_id = ?", [id, id])
	await execute("REFRESH TABLE doc.user_block", [])
}
