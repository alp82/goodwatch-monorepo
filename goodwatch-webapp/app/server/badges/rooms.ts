import { createHash } from "node:crypto"
import { canonicalTitleId } from "../../utils/title-identity.ts"
import type { ProposalParticipant, ProposalRoom } from "../yepwatch/proposal-types.ts"
import type { Change } from "./activity.ts"
import type { Counts } from "./rules.ts"
import { record } from "./record.server.ts"

export type RoomEvidence = {
	host: string
	self: string
	dice: boolean
	seats: { id: string; member?: string; vote: "yep" | "implied" | "pass" | null }[]
}
const memberKey = (round: string, id: string) =>
	createHash("sha256")
		.update(JSON.stringify([round, id]))
		.digest("hex")
type Round = {
	id: string
	at: number
	host: string
	candidate: string
	dice: boolean
	type: string
	tmdbId: number
}
export function decisionRows(
	d: Round,
	people: Pick<ProposalParticipant, "id" | "memberUserId" | "votes">[],
) {
	const seats: RoomEvidence["seats"] = people.map((p) => {
		const v = p.votes[d.candidate]
		return {
			id: p.id,
			member: p.memberUserId ? memberKey(d.id, p.memberUserId) : undefined,
			vote:
				v?.value === "watch"
					? v.timingSource === "implied"
						? "implied"
						: "yep"
					: (v?.value ?? null),
		}
	})
	return people.flatMap((p) => {
		if (!p.memberUserId) return []
		const row: Change = {
			kind: "feature",
			source: "yepwatch",
			token: d.id,
			type: d.type,
			id: canonicalTitleId(d.type, d.tmdbId),
			at: d.at,
			room: { self: p.id, host: d.host, dice: d.dice, seats },
		}
		return [{ user: p.memberUserId, row }]
	})
}
export async function publishDecision(room: ProposalRoom) {
	const d = room.decision
	if (!d) return
	const c = room.candidates.find((x) => x.id === d.candidateId)
	const round = room.history?.find((h) => h.decidedAt === d.decidedAt)
	if (!c || !round) return
	const outcome = room.tiebreak?.outcome
	const entries = decisionRows(
		{
			id: round.id,
			at: d.decidedAt,
			candidate: c.id,
			host: room.hostId,
			type: c.identity.kind === "movie" ? "movie" : "show",
			tmdbId: c.identity.tmdbId,
			dice: !!outcome?.spun && outcome.candidateId === c.id,
		},
		room.participants.filter((p) => round.participantIds.includes(p.id)),
	)
	await Promise.all(entries.map(({ user, row }) => record(user, [row])))
}
export function historyOpen(rows: Change[], token: string, at: number): Change | undefined {
	const r = rows.find((x) => x.room && x.token === token && x.at < at)
	if (r)
		return {
			type: r.type,
			id: r.id,
			at,
			source: "yep-history",
			kind: "open",
			selection: { source: "yep-history", at, filters: [] },
		}
}
export function sharedBefore(rows: Change[], friend: string, since: number) {
	return rows.some(
		(r) =>
			r.room && r.at < since && r.room.seats.some((s) => s.member === memberKey(r.token!, friend)),
	)
}
export function roomCounts(rows: Change[], linked: Change[]): Counts {
	const key = (r: Change) => r.type + ":" + r.id
	const hosts = new Set<string>(),
		yeps = new Set<string>(),
		dice = new Set<string>()
	let all = 0
	for (const r of rows) {
		if (!r.room) continue
		const { seats, self, host } = r.room
		if (host === self && seats.filter((s) => s.id !== self && s.vote === "yep").length >= 2)
			hosts.add(r.token!)
		if (seats.some((s) => s.id === self && s.vote === "yep")) yeps.add(key(r))
		if (seats.every((s) => s.vote === "yep")) all = Math.max(all, seats.length)
		if (
			r.room.dice &&
			rows.some((w) => w.watch && w.source !== "date" && w.at > r.at && key(w) === key(r))
		)
			dice.add(key(r))
	}
	const count = (have: number) => ({ have, titles: [] })
	return {
		"apps-room-host": count(hosts.size),
		"apps-count-me-in": count(yeps.size),
		"apps-roll-with-it": count(dice.size),
		"apps-all-in": count(all),
		"apps-we-chose-it": count(
			new Set(linked.filter((w) => w.watch && w.selection?.source === "yep-history").map(key)).size,
		),
	}
}
