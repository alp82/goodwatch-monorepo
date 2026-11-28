/**
 * A Yep is I'm in: a match counts as everyone's I'm in, a seat can step out of it (and back in), and two or more
 * titles everyone's still in on go straight to the dice. Old phones keep working: their set_in, confirm_in and
 * pick_favorite commands land on the same rules and never wedge a room.
 */
import test from "node:test"
import assert from "node:assert/strict"
import { rankingRoom, cards } from "./proposal-ranking-test-support.ts"
import {
	proposalTransition,
	proposalSnapshot,
	agreementCandidate,
	reconcile,
} from "./proposal-machine.ts"
import { initializeIns, tieHash } from "./proposal-matches-in.ts"
import { encodeMatches, decodeMatches } from "./proposal-matches-storage.ts"
import { ProposalService } from "./proposal-service.server.ts"
import { ProposalMemoryRepository, proposalFixtureCatalog } from "./proposal-test-support.ts"
import type { ProposalRoom } from "./proposal-types.ts"
import type { RoomCommand } from "../../../packages/yepwatch-contracts/proposal.ts"

const ids = ["movie_1", "movie_2", "movie_3"]
/** Everyone said Yep to every card but the last person's: nothing is a match yet. */
function room(people = 3) {
	const r = rankingRoom()
	r.candidates = cards(3).map((c, i) => ({ ...c, id: ids[i] }))
	r.participants = Array.from({ length: people }, (_, i) => ({
		...structuredClone(r.participants[0]),
		id: `person_${i}`,
		serviceIds: [1],
		ins: [],
		inRevision: 0,
		favorite: null,
		votes: Object.fromEntries(
			r.candidates.map((c) => [
				c.id,
				i === people - 1 ? { value: null, revision: 0 } : { value: "watch" as const, revision: 1 },
			]),
		),
	}))
	r.hostId = r.participants[0].id
	initializeIns(r)
	return r
}
function send(r: ProposalRoom, who: number, command: RoomCommand) {
	return proposalTransition(
		r,
		r.participants[who].id,
		{ commandId: "command", sequence: 1, command },
		Date.now(),
	)
}
const yep = (r: ProposalRoom, who: number, candidateId: string) =>
	send(r, who, {
		type: "vote",
		generation: r.generation,
		candidateId,
		value: "watch",
		expectedVoteRevision: r.participants[who].votes[candidateId]?.revision ?? 0,
	})
const setIn = (r: ProposalRoom, who: number, candidateId: string, value: boolean) =>
	send(r, who, {
		type: "set_in",
		generation: r.generation,
		candidateId,
		in: value,
		expectedOwnInRevision: r.participants[who].inRevision ?? 0,
	})
const confirm = (r: ProposalRoom, who = 0) =>
	send(r, who, { type: "confirm_in", generation: r.generation, inVersion: r.inVersion ?? 0 })
const counts = (r: ProposalRoom) => proposalSnapshot(r, r.hostId).shared.ins!.map((c) => c.count)

test("a match is everyone’s I’m in the moment the last Yep makes it", () => {
	let r = yep(room(), 2, ids[0])
	assert.deepEqual(
		r.participants.map((p) => p.ins),
		[[ids[0]], [ids[0]], [ids[0]]],
	)
	assert.deepEqual(counts(r), [3])
	for (const p of r.participants)
		assert.deepEqual(proposalSnapshot(r, p.id).own.ins!.candidateIds, [ids[0]])
	// Nothing decides by itself: Watch (confirm_in) still starts the offer check.
	assert.equal(r.agreement.state, "none")
	assert.equal(agreementCandidate(r), null)
	r = confirm(r, 1)
	assert.equal(r.agreement.state, "checking")
	assert.equal(agreementCandidate(r)?.id, ids[0])
})

test("stepping out is stored, survives later matches and storage, and stepping back in clears it", () => {
	let r = yep(room(), 2, ids[0])
	r = setIn(r, 1, ids[0], false)
	assert.deepEqual(r.participants[1].ins, [])
	assert.deepEqual(r.participants[1].stepOuts, [ids[0]])
	assert.deepEqual(counts(r), [2])
	// Another match and its reconciliation leave the step-out alone.
	r = yep(r, 2, ids[1])
	assert.deepEqual(r.participants[1].ins, [ids[1]])
	assert.deepEqual(counts(r), [2, 3])
	const loaded = structuredClone(r)
	for (const p of loaded.participants) {
		delete p.ins
		delete p.stepOuts
	}
	decodeMatches(loaded, encodeMatches(r))
	assert.deepEqual(
		loaded.participants.map((p) => p.stepOuts ?? []),
		r.participants.map((p) => p.stepOuts ?? []),
	)
	r = setIn(r, 1, ids[0], true)
	assert.deepEqual(r.participants[1].ins, [ids[1], ids[0]])
	assert.deepEqual(r.participants[1].stepOuts ?? [], [])
	assert.deepEqual(counts(r), [3, 3])
})

test("a record without step-outs stays readable by the previous release", () => {
	const r = yep(room(), 2, ids[0])
	assert.equal(encodeMatches(r).includes("stepOuts"), false)
})

test("two or more titles everyone’s in on go straight to the dice, with no favorites", () => {
	let r = yep(yep(room(), 2, ids[0]), 2, ids[1])
	assert.deepEqual(counts(r), [3, 3])
	r = confirm(r)
	const tie = r.tiebreak!
	assert.deepEqual(tie.candidateIds, ids.slice(0, 2))
	const among = ids.slice(0, 2)
	assert.deepEqual(tie.outcome, {
		candidateId: among[tieHash(`${tie.seed}:${among.join(",")}`) % among.length],
		spun: true,
		among,
	})
	assert.equal(r.agreement.state, "checking")
	assert.equal(agreementCandidate(r)?.id, tie.outcome!.candidateId)
	const shared = proposalSnapshot(r, r.hostId).shared
	assert.equal(shared.tiebreak!.seed, tie.seed)
	assert.deepEqual(
		shared.tiebreak!.favorites.map((f) => f.count),
		[0, 0],
	)
})

test("the dice covers only what everyone’s still in on", () => {
	let r = yep(yep(yep(room(), 2, ids[0]), 2, ids[1]), 2, ids[2])
	r = setIn(r, 0, ids[1], false)
	r = confirm(r)
	assert.deepEqual(r.tiebreak!.candidateIds, [ids[0], ids[2]])
	assert.ok([ids[0], ids[2]].includes(r.tiebreak!.outcome!.candidateId))
})

test("old phones: a favorite after the dice is accepted and changes nothing", () => {
	const r = confirm(yep(yep(room(), 2, ids[0]), 2, ids[1]))
	const outcome = structuredClone(r.tiebreak!.outcome)
	const after = send(r, 1, {
		type: "pick_favorite",
		generation: r.generation,
		tiebreakVersion: r.tiebreak!.version,
		candidateId: ids[1],
	})
	assert.deepEqual(after.tiebreak!.outcome, outcome)
	assert.equal(after.participants[1].favorite, null)
	assert.equal(after.agreement.state, "checking")
	// A favorite for a tiebreak that no longer exists is still refused, as before.
	assert.throws(
		() =>
			send(room(), 0, {
				type: "pick_favorite",
				generation: 1,
				tiebreakVersion: 0,
				candidateId: null,
			}),
		/The tiebreak changed/,
	)
})

test("old phones: set_in false steps out, set_in true steps back in, and mixed rooms still finish", () => {
	let r = yep(room(2), 1, ids[0])
	assert.deepEqual(counts(r), [2])
	r = setIn(r, 0, ids[0], false)
	assert.deepEqual(counts(r), [1])
	assert.throws(() => confirm(r), /The I'm ins changed/)
	r = setIn(r, 0, ids[0], true)
	assert.deepEqual(counts(r), [2])
	// A legacy agree from an older phone still decides the one title everyone's in on.
	r = send(r, 1, {
		type: "agree",
		generation: r.generation,
		candidateId: ids[0],
		agreed: true,
		expectedRosterVersion: r.rosterVersion,
		expectedProposalVersion: r.proposalVersion,
		expectedOwnAgreementRevision: r.participants[1].agreementRevision,
	})
	assert.equal(r.agreement.state, "checking")
	assert.equal(agreementCandidate(r)?.id, ids[0])
})

test("a late joiner is not in on matches made before they joined, and joins the count with their Yep", () => {
	let r = yep(room(2), 1, ids[0])
	const before = structuredClone(r)
	r.participants.push({
		...structuredClone(r.participants[0]),
		id: "late",
		votes: {},
		ins: [],
		inRevision: 0,
		stepOuts: [],
		approvedProposalVersion: null,
		agreementRevision: 0,
	})
	r.rosterVersion++
	reconcile(r, before)
	// The title stops being a match until the joiner says Yep; the others stay in.
	assert.deepEqual(
		r.participants.map((p) => p.ins),
		[[ids[0]], [ids[0]], []],
	)
	assert.deepEqual(proposalSnapshot(r, r.hostId).shared.matches, [])
	r = yep(r, 2, ids[0])
	assert.deepEqual(
		r.participants.map((p) => p.ins),
		[[ids[0]], [ids[0]], [ids[0]]],
	)
})

test("restart clears step-outs with the ins", () => {
	let r = setIn(yep(room(), 2, ids[0]), 1, ids[0], false)
	r = send(r, 0, {
		type: "restart",
		expectedRevision: r.revision,
		expectedGeneration: r.generation,
	})
	assert.ok(r.participants.every((p) => !(p.stepOuts ?? []).length && !p.ins!.length))
})

test("the service decides the dice’s title after one confirm", async () => {
	const repo = new ProposalMemoryRepository(),
		checked: string[] = []
	const service = new ProposalService(
		repo,
		{
			...proposalFixtureCatalog,
			async recheck(_room, candidate) {
				checked.push(candidate.id)
				return candidate.availability
			},
		},
		"yep-counts-service-secret-at-least-thirty-two",
	)
	const request = (nickname: string) => ({
		contractVersion: 3 as const,
		commandId: nickname,
		admissionSecret: nickname.repeat(43),
		nickname,
	})
	const a = await service.create(request("a"))
	const b = await service.join(a.credential.roomId, { ...request("b"), inviteCode: a.invite.code })
	const stored = repo.rows.get(a.credential.roomId)!.room
	const base = room(2)
	stored.phase = "choosing"
	stored.generation = 1
	stored.candidates = base.candidates
	stored.screens = base.screens
	for (const p of stored.participants) {
		p.votes = structuredClone(base.participants[0].votes)
		p.ins = []
		p.inRevision = 0
		p.screenId = "room"
		p.serviceIds = [1]
	}
	stored.participants[1].votes[ids[2]] = { value: null, revision: 0 }
	let sequence = 0
	const command = async (who: typeof a, value: RoomCommand) => {
		const snapshot = await service.read(stored.id, who.credential)
		return service.command(stored.id, who.credential, {
			commandId: `cmd_${++sequence}`,
			sequence: snapshot.own.nextSequence,
			command: value,
		})
	}
	// b's Yep makes the third match; two are already everyone's (the first command reconciles them).
	await command(b, {
		type: "vote",
		generation: 1,
		candidateId: ids[2],
		value: "watch",
		expectedVoteRevision: 0,
	})
	const before = await service.read(stored.id, b.credential)
	assert.deepEqual(
		before.shared.ins!.map((c) => c.count),
		[2, 2, 2],
	)
	await command(b, {
		type: "set_in",
		generation: 1,
		candidateId: ids[2],
		in: false,
		expectedOwnInRevision: before.own.ins!.revision,
	})
	const ready = await service.read(stored.id, a.credential)
	const result = await command(a, {
		type: "confirm_in",
		generation: 1,
		inVersion: ready.shared.inVersion!,
	})
	const shared = result.snapshot.shared
	assert.equal(shared.phase, "decided")
	assert.ok(ids.slice(0, 2).includes(shared.decision!.candidateId))
	assert.deepEqual(shared.tiebreak?.outcome?.among ?? ids.slice(0, 2), ids.slice(0, 2))
	assert.deepEqual(checked, [shared.decision!.candidateId])
})

test("someone leaving never decides a room of current apps; Watch still does", async () => {
	const repo = new ProposalMemoryRepository()
	const service = new ProposalService(
		repo,
		proposalFixtureCatalog,
		"yep-counts-leave-secret-at-least-thirty-two",
	)
	const request = (nickname: string) => ({
		contractVersion: 3 as const,
		commandId: nickname,
		admissionSecret: nickname.repeat(43),
		nickname,
	})
	const a = await service.create(request("a"))
	const b = await service.join(a.credential.roomId, { ...request("b"), inviteCode: a.invite.code })
	const c = await service.join(a.credential.roomId, { ...request("c"), inviteCode: a.invite.code })
	const stored = repo.rows.get(a.credential.roomId)!.room
	const base = room(3)
	stored.phase = "choosing"
	stored.generation = 1
	stored.candidates = base.candidates
	stored.screens = base.screens
	for (const p of stored.participants) {
		p.votes = Object.fromEntries(base.candidates.map((x) => [x.id, { value: null, revision: 0 }]))
		p.ins = []
		p.inRevision = 0
		p.screenId = "room"
		p.serviceIds = [1]
	}
	let sequence = 0
	const command = async (who: typeof a, value: RoomCommand) => {
		const snapshot = await service.read(stored.id, who.credential)
		return service.command(
			stored.id,
			who.credential,
			{ commandId: `cmd_${++sequence}`, sequence: snapshot.own.nextSequence, command: value },
			Promise.resolve(),
			{ matchesIn: true },
		)
	}
	for (const who of [a, b])
		await command(who, {
			type: "vote",
			generation: 1,
			candidateId: ids[0],
			value: "watch",
			expectedVoteRevision: 0,
		})
	await command(c, {
		type: "vote",
		generation: 1,
		candidateId: ids[0],
		value: "pass",
		expectedVoteRevision: 0,
	})
	const left = await command(c, { type: "leave" })
	assert.equal(left.snapshot.own.left, true)
	const after = await service.read(stored.id, a.credential)
	assert.equal(after.shared.phase, "choosing")
	assert.equal(after.shared.agreement.state, "none")
	assert.deepEqual(
		after.shared.ins!.map((x) => x.count),
		[2],
	)
	const decided = await command(a, {
		type: "confirm_in",
		generation: 1,
		inVersion: after.shared.inVersion!,
	})
	assert.equal(decided.snapshot.shared.phase, "decided")
	assert.equal(decided.snapshot.shared.decision!.candidateId, ids[0])
})
