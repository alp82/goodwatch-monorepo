import { json } from "@remix-run/node"
import { schedule } from "../badges/record.server.ts"
import { FOLLOW_LIMIT, FOLLOW_WINDOWS, PAIR_WINDOWS, followStateOf } from "~/domain/community"
import { addLine } from "~/server/inbox/lines.server"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { execute, query } from "~/utils/crate"
import { blockedEitherWay, missing, targetId } from "./block.server"
import { refreshFollows, removeFollow } from "./edges.server"
import { followGate, type SessionMember } from "./gate.server"
import { enforce } from "./limits.server"

async function follows(a: string, b: string) {
	return (
		(
			await query<{ followee_id: string }>(
				"SELECT followee_id FROM doc.user_follow WHERE follower_id = ? AND followee_id = ?",
				[a, b],
			)
		).length > 0
	)
}
export async function followState(me: string, other: string) {
	return followStateOf(...(await Promise.all([follows(me, other), follows(other, me)])))
}

async function count(column: "follower_id" | "followee_id", id: string) {
	const [row] = await query<{ n: number }>(
		`SELECT count(*) AS n FROM doc.user_follow WHERE ${column} = ?`,
		[id],
	)
	return Number(row?.n ?? 0)
}

function full(): never {
	throw json({ error: "You follow 1,000 people, the most there is." }, { status: 403 })
}

async function change(me: SessionMember, handle: string, on: boolean) {
	const other = await targetId(me.id, handle)
	if (await blockedEitherWay(me.id, other)) missing()
	const state = await followState(me.id, other)
	const current = state === "friends" || state === "following"
	if (current === on) return { state, followers: await count("followee_id", other) }
	if (on) {
		const gate = await followGate(me)
		if (!gate.ok) {
			captureProductEvent(me.id, "follow gate shown", { missing: gate.missing })
			throw json({ gate }, { status: 403 })
		}
		if ((await count("follower_id", me.id)) >= FOLLOW_LIMIT) full()
		await enforce(
			"follow",
			me.id,
			FOLLOW_WINDOWS,
			"You've followed a lot of people today. Try again tomorrow.",
		)
	}
	await enforce(
		"follow-pair",
		me.id,
		PAIR_WINDOWS,
		"Try changing this follow again tomorrow.",
		me.id + ":" + other,
	)
	if (on) {
		const inserted = await execute(
			"INSERT INTO doc.user_follow (follower_id, followee_id, created_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT (follower_id, followee_id) DO NOTHING",
			[me.id, other],
		)
		// No transactions in Crate. Close races with a concurrent block or last available slot.
		await refreshFollows()
		const blocked = await blockedEitherWay(me.id, other)
		if (blocked || (await count("follower_id", me.id)) > FOLLOW_LIMIT) {
			await removeFollow(me.id, other)
			await refreshFollows()
			if (blocked) missing()
			full()
		}
		if (inserted.rowcount) {
			schedule(me.id)
			schedule(other)
			// After the follow is written; addLine never throws, so the Inbox can't fail the follow.
			await addLine(other, { kind: "follow", actorId: me.id })
		}
		if (inserted.rowcount) captureProductEvent(me.id, "member followed")
	} else {
		const deleted = await removeFollow(me.id, other)
		await refreshFollows()
		if (deleted.rowcount) captureProductEvent(me.id, "member unfollowed")
	}
	return {
		state: followStateOf(on, state === "friends" || state === "followsYou"),
		followers: await count("followee_id", other),
	}
}
export const follow = (me: SessionMember, handle: string) => change(me, handle, true)
export const unfollow = (me: SessionMember, handle: string) => change(me, handle, false)

export async function followCounts(userId: string) {
	const [followers, following] = await Promise.all([
		count("followee_id", userId),
		count("follower_id", userId),
	])
	return { followers, following }
}

async function ids(me: string, outgoing: boolean) {
	const rows = await query<{ id: string }>(
		outgoing
			? "SELECT followee_id AS id FROM doc.user_follow WHERE follower_id = ? ORDER BY created_at DESC, followee_id LIMIT 1000"
			: "SELECT follower_id AS id FROM doc.user_follow WHERE followee_id = ? ORDER BY created_at DESC, follower_id LIMIT 1000000",
		[me],
	)
	return new Set(rows.map((row) => row.id))
}
export const followingIds = (me: string) => ids(me, true)
export const followerIds = (me: string) => ids(me, false)
export async function friendIds(me: string) {
	const [out, incoming] = await Promise.all([followingIds(me), followerIds(me)])
	return new Set([...out].filter((id) => incoming.has(id)))
}
