import { roomVisit } from "../badges/visits.ts"
import { publishDecision } from "../badges/rooms.ts"
import { PosterPreviews } from "./proposal-poster-preview.ts"
import { initializeIns, setIn } from "./proposal-matches-in.ts"
import { ideasForServiceReread } from "./proposal-redesign.ts"
import { emitRoundOutcome, recordOutcome } from "./proposal-outcome.ts"
import type { TasteProfiles } from "./proposal-taste-profile.ts"
import { mark, timed, timedSync } from "./server-timing.ts"
import { MemoryTicketStore, type TicketStore } from "./proposal-tickets.ts"
import { ExclusionKeepAlive } from "./proposal-member-exclusions.ts"
import { MemoryAccountRooms } from "./proposal-account-store.ts"
import { MemoryDeletionStore, requireNotDeleting, type DeletionStore } from "./proposal-deletion.ts"
import type { AccountRoomsStore, RoomAccount } from "./proposal-types.ts"
import type { AccountHome } from "../../../packages/yepwatch-contracts/proposal.ts"
import type { RoomCommand } from "../../../packages/yepwatch-contracts/proposal.ts"
import {
	PENDING_IDEA_ATTRIBUTE,
	REVISION_MESSAGE_MAX,
	ideaPending,
} from "../../../packages/yepwatch-contracts/proposal.ts"
import {
	redesignCommands,
	retireIneligible,
	refreshServices,
	attributeCandidates,
	titleKey,
} from "./proposal-redesign.ts"
import { SearchBusy, type InterpretRoom } from "./proposal-intent.ts"
import { activeRoom, normalizeRoomContext } from "./proposal-context.ts"
import {
	PreparedDecks,
	refillInputs,
	type PreparedDecksOptions,
} from "./proposal-prepared-decks.ts"
import { CONTINUOUS_LIMITS as L } from "./continuous-types.ts"
import type {
	CommandEnvelope,
	CommandResult,
	GuestAdmission,
	CreateRoomRequest,
	GuestAdmissionRequest,
	JoinRoomRequest,
	RoomSetupRequest,
	RealtimeAttachment,
	RealtimeTicket,
	RealtimeViewResponse,
	RealtimeViewsResponse,
	RoomCommitted,
	RoomInvalidation,
	InvitePreview,
} from "../../../packages/yepwatch-contracts/proposal.ts"
import {
	shortInvite,
	previousInvite,
	INVITE_ATTEMPTS,
	normalizeShortInvite,
} from "./proposal-invites.ts"
import { hash, equal, keyed, random, sign, verify } from "./crypto.server.ts"
import { IndeterminateWrite, RoomError, requireRoom } from "./errors.ts"
import {
	actor,
	agreementCandidate,
	continuousLive,
	proposalSnapshot,
	proposalTransition,
	preflight,
	reconcile,
	retire,
	staleRefill,
} from "./proposal-machine.ts"
import type {
	ProposalCatalog,
	ProposalParticipant,
	ProposalRepository,
	ProposalRoom,
	ProposalStored,
} from "./proposal-types.ts"
import type { ActorCredential } from "./service.server.ts"
interface Lease {
	roomId: string
	participantId: string
	epoch: number
	expiresAt: number
	scope: "shared:read"
	format: 3
	sessionId?: string
}
/** Optional release-only guard; legacy runtimes retain existing behavior. */
export interface ProposalOperationGuard {
	/** Throws unless the room is live and holds its capacity. What it resolves to may be passed to `command`. */
	active(room: Pick<ProposalRoom, "id" | "expiresAt">): Promise<unknown>
	/**
	 * Reserves the room in its creator's allowance; there is no shared cap on active rooms. `proceed`: whether the
	 * room still needs creating (its existence read). The guard may read alongside it, but writes nothing until it
	 * resolves true, and resolves null without writing when it resolves false.
	 */
	create(
		roomId: string,
		admissionDigest: string,
		creatorDigest: string,
		proceed?: Promise<boolean>,
		/** Receives a last capacity write the guard didn't wait for; the room is stored only once it settled. */
		deferProof?: (proof: Promise<void>) => void,
	): Promise<number | null>
	join(roomId: string, actorId: string, admissionDigest: string): Promise<void>
	/** `checked`: what `active` just resolved to for this room, so the guard can start from what it read. */
	command(roomId: string, actorId: string, commandDigest: string, checked?: unknown): Promise<void>
}
type Interpretation = NonNullable<ProposalRoom["intent"]>
type StoredIdea = NonNullable<ProposalRoom["ideas"]>[number]
/**
 * An idea stored pending, and the attempt whose answer may land on it. `job` (random, never a timestamp) names
 * the attempt holding the idea's lease: a takeover stores a new job, and so does an edit. Only the holder lands a
 * result. `lease` is when the attempt claimed the idea (its `interpretedAt`).
 */
interface PendingIdea {
	ideaId: string
	text: string
	job: string
	lease: number
}
/**
 * How long a pending idea's search may run before any process may take it over: the search times out after
 * 12 s, so a lease this old means the process running it crashed, restarted or never got to it.
 */
export const INTERPRETATION_LEASE_MS = 15_000
/**
 * A queued attempt starts on the lease its command stored only this soon after; later it claims a fresh lease
 * first, so the search (12 s at most) still ends inside the lease.
 */
const LEASE_START_GRACE_MS = 2_000
/** Background searches one API process runs at once: GoodWatch search admits about 4 in flight per instance. */
export const INTERPRETATION_CONCURRENCY = 3
/** Retry backoff of a room whose background interpretation failed in a way that may pass (overload, store errors). */
const RETRY_BASE_MS = 30_000
const RETRY_MAX_MS = 15 * 60_000
const token = () => random().slice(0, 22)
/**
 * Stores the pending marker with its job in the attribute's text (the key stays PENDING_IDEA_ATTRIBUTE's, so a
 * store query finds pending ideas by it). Snapshots show PENDING_IDEA_ATTRIBUTE itself. The idea's ranked titles stay
 * until the answer lands: a new or edited idea has none, and an idea re-read after a service change keeps steering the
 * deck with its last reading meanwhile (a Start right after picking services).
 */
function markPending(idea: StoredIdea, pending: PendingIdea) {
	idea.attributes = [{ ...PENDING_IDEA_ATTRIBUTE, text: pending.job }]
	idea.interpretedAt = pending.lease
}
const refusals = new WeakSet<Promise<unknown>>()
/** `promise`, remembering when it was refused (refused()). */
function settles<T>(promise: Promise<T>): Promise<T> {
	promise.catch(() => refusals.add(promise))
	return promise
}
/** Whether a promise passed through settles() was already refused. */
const refused = (promise: Promise<unknown>) => refusals.has(promise)
const revisionMessages = new WeakMap<object, string>()
/** The bus message for a revision event: its JSON, made once per event (the size check and the publish share it). */
export function revisionMessage(event: RoomInvalidation | RoomCommitted): string {
	let message = revisionMessages.get(event)
	if (message === undefined) revisionMessages.set(event, (message = JSON.stringify(event)))
	return message
}
/** The job holding a pending idea's lease; null when it isn't pending. */
function heldBy(idea: StoredIdea | undefined) {
	return idea && ideaPending(idea) ? idea.attributes[0].text : null
}
/** A refill's page built before the command took the room's lane (ProposalService.refillPage). */
type RefillPage = {
	/** refillInputs of the room it was built for. */
	inputs: string
	/** The cards that room held: a page built for at least as many is never too long for the room now. */
	cards: number
	page: Awaited<ReturnType<ProposalCatalog["page"]>>
}

export class ProposalService {
	readonly deletions: DeletionStore
	readonly accounts: AccountRoomsStore
	readonly repository: ProposalRepository
	readonly catalog: ProposalCatalog
	/** Realtime tickets, kept outside the room so they never take the room's write lane. */
	readonly tickets: TicketStore
	private secret: string
	private publish: (event: RoomInvalidation | RoomCommitted) => Promise<void>
	private guard?: ProposalOperationGuard
	private now: () => number
	private interpret?: InterpretRoom
	/** Private profile access for HTTP routes and catalog preparation. */
	readonly profiles?: TasteProfiles
	private profileRooms = new Map<string, Set<string>>()
	private profileWarmups = new Map<string, Promise<void>>()
	/** First decks built during setup, so Start doesn't wait for the catalog. */
	private readonly posterPreviews: PosterPreviews
	readonly decks: PreparedDecks
	/** Refill pages being built ahead of their commands' lane (refillPage), by room, sender and command. */
	private refills = new Map<string, Promise<RefillPage>>()
	/** Interpretations this process has queued, running or landing, by `${roomId}:${ideaId}`. */
	private interpreting = new Map<string, Promise<void>>()
	/** Background searches running now, at most `concurrency`; `waiting` are queued for a slot. */
	private searching = 0
	private waiting: (() => void)[] = []
	private concurrency: number
	/**
	 * Rooms whose background interpretation failed lately, oldest first: retry cycles failed in a row, when to retry,
	 * and `recorded`, this process's attempt clock when the failure was recorded. An attempt that started before then
	 * belongs to the same cycle: its failure doesn't count again, and its success doesn't clear the newer failure.
	 */
	private retries = new Map<string, { failures: number; at: number; recorded: number }>()
	/** Orders attempt starts and recorded failures in this process. */
	private attemptClock = 0
	private writes = new Map<string, { tail: Promise<void>; count: number }>()
	/** Rooms' expiries (fixed at creation) by id, most recently read last: lets a read check capacity alongside. */
	private expiries = new Map<string, number>()
	/** Keeps members' seen copies recent while a room is set up (Start uses them instead of asking GoodWatch). */
	readonly exclusionKeepAlive: ExclusionKeepAlive
	constructor(
		repository: ProposalRepository,
		catalog: ProposalCatalog,
		secret: string,
		publish: (event: RoomInvalidation | RoomCommitted) => Promise<void> = async () => {},
		now: () => number = Date.now,
		guard?: ProposalOperationGuard,
		interpret?: InterpretRoom,
		options: {
			decks?: PreparedDecksOptions
			interpretations?: number
			tickets?: TicketStore
			profiles?: TasteProfiles
		} = {},
	) {
		if (secret.length < 32) throw new Error("Room secret too short")
		this.profiles = options.profiles
		if (this.profiles)
			this.profiles.changed = async (profileId) => {
				for (const id of this.profileRooms.get(profileId) ?? []) this.decks.schedule(id)
			}
		this.repository = repository
		this.accounts = repository.accountStore ?? new MemoryAccountRooms()
		this.deletions = repository.deletionStore ?? new MemoryDeletionStore()
		this.catalog = catalog
		this.tickets = options.tickets ?? new MemoryTicketStore()
		this.secret = secret
		this.publish = publish
		this.now = now
		this.guard = guard
		this.interpret = interpret
		this.concurrency = options.interpretations ?? INTERPRETATION_CONCURRENCY
		this.exclusionKeepAlive = new ExclusionKeepAlive(
			async (id) => (await repository.read(id))?.room ?? null,
			(room) => catalog.refreshExcludedKeys?.(room),
			{ now },
		)
		catalog.onInputsChanged?.((id) => this.decks.schedule(id))
		this.decks = new PreparedDecks(
			catalog,
			async (id) => {
				const stored = await repository.read(id)
				if (!stored || stored.room.format !== 2 || stored.room.flowVersion !== 3) return null
				await this.prepareProfiles(stored.room)
				return stored.room
			},
			{
				now,
				// Start then finds the prepared deck's cards already stored and writes only what changed.
				...(repository.prestore
					? { store: (room, page) => repository.prestore!(room, page.candidates) }
					: {}),
				...options.decks,
			},
		)
		this.posterPreviews = new PosterPreviews(catalog, now, this.decks)
	}
	/** Use held revisions immediately. Cold reads warm a later build without delaying rooms or admissions. */
	async prepareProfiles(room: ProposalRoom) {
		if (!this.profiles) return
		const profiles = this.profiles
		const people = activeRoom(room).participants.filter((p) => p.profileId)
		this.trackProfiles(room)
		for (const p of people) p.tasteRevision = profiles.revisionHeld(p.profileId!) ?? p.tasteRevision
		if (!people.length || this.profileWarmups.has(room.id)) return
		const revisions = new Map(
			people.map((p) => [p.profileId!, profiles.revisionHeld(p.profileId!)]),
		)
		const warming = profiles
			.signals([...revisions.keys()])
			.then(() => {
				// Never mutate a room after returning it to its caller. A later build picks up the warmed revisions.
				if ([...revisions].some(([id, revision]) => profiles.revisionHeld(id) !== revision))
					this.decks.schedule(room.id)
			})
			.catch(() => {})
			.finally(() => {
				this.profileWarmups.delete(room.id)
			})
		this.profileWarmups.set(room.id, warming)
	}
	/** Which rooms a profile's answer rebuilds the prepared deck of (bounded, this process only). */
	private trackProfiles(room: ProposalRoom) {
		for (const p of activeRoom(room).participants) {
			if (!p.profileId) continue
			let rooms = this.profileRooms.get(p.profileId)
			if (!rooms) this.profileRooms.set(p.profileId, (rooms = new Set()))
			rooms.add(room.id)
			if (rooms.size > 100) rooms.delete(rooms.values().next().value!)
		}
		while (this.profileRooms.size > 5000)
			this.profileRooms.delete(this.profileRooms.keys().next().value!)
	}
	/** Attaches only after authenticating this device's room credential. The profile secret never enters the room. */
	async bindProfile(id: string, credential: ActorCredential, profileId: string) {
		if (!this.profiles) return
		// Authenticate and check the link before entering the room lane, even with a cold profile cache.
		// Revision refresh belongs to preparation; a repeated admission never needs a room write.
		const { room } = await this.get(id)
		const participant = this.auth(room, credential)
		if (participant.profileId === profileId) return this.trackProfiles(room)
		// Store latency must not hold up room commands. HTTP runs this whole best-effort link in the background.
		let revision: number
		try {
			revision = await this.profiles.touch(profileId)
		} catch {
			return
		}
		await this.write(id, async () => {
			for (let i = 0; i < 6; i++) {
				const old = await this.get(id),
					room = structuredClone(old.room)
				const p = this.auth(room, credential)
				if (p.profileId === profileId) return this.trackProfiles(room)
				p.profileId = profileId
				p.tasteRevision = revision
				room.revision++
				if (!(await this.repository.compareAndSwap(old, room, true))) continue
				this.trackProfiles(room)
				this.decks.schedule(id)
				await this.notify(id)
				return
			}
			throw new RoomError("busy", "Profile link will need another attempt", 503, true)
		})
	}
	/** Avoid retry storms between this process's joins, votes and socket handshakes.
	 * Database CAS remains the authority across processes and background repair.
	 */
	private async write<T>(id: string, work: () => Promise<T>): Promise<T> {
		const lane = this.writes.get(id) ?? { tail: Promise.resolve(), count: 0 }
		if (lane.count >= 32) throw new RoomError("busy", "Room busy; retry shortly", 503, true)
		const queuedAt = Date.now()
		const waitStarted = performance.now()
		const previous = lane.tail
		let release!: () => void
		lane.tail = new Promise<void>((resolve) => {
			release = resolve
		})
		lane.count++
		this.writes.set(id, lane)
		try {
			await previous
			// Time spent behind this room's earlier writes (a vote behind a Start, a Start behind a join).
			mark("lane", performance.now() - waitStarted)
			if (Date.now() - queuedAt >= 10000)
				throw new RoomError("busy", "Room busy; retry shortly", 503, true)
			return await work()
		} finally {
			lane.count--
			release()
			if (!lane.count) this.writes.delete(id)
		}
	}
	private async get(id: string): Promise<ProposalStored> {
		return (await this.readChecked(id)).stored
	}
	/** A stored room any answer may be built from: a v3 room, not expired, its capacity reservation still active. */
	private async live(stored: ProposalStored | null): Promise<ProposalStored> {
		return (await this.checked(stored)).stored
	}
	/**
	 * Reads the room and checks it like live(), also returning what the guard's capacity check read (for the
	 * command's permit). A room's expiry is fixed when it is created, so once this process has read the room the
	 * capacity check runs alongside the room read instead of after it: one store round trip on every read, vote
	 * and realtime refresh instead of two.
	 */
	private async readChecked(id: string): Promise<{ stored: ProposalStored; check: unknown }> {
		const { stored, early } = await this.readStored(id)
		return this.checked(stored, early)
	}
	/** readChecked's store reads (the room, and its capacity check when this process knows its expiry), unchecked. */
	private async readStored(id: string) {
		const expiresAt = this.expiries.get(id)
		if (!this.guard || expiresAt === undefined) return { stored: await this.repository.read(id) }
		const early = this.guard.active({ id, expiresAt }).then(
			(check) => ({ check }),
			(error: unknown) => ({ error }),
		)
		const stored = await this.repository.read(id)
		return { stored, early: stored?.room.expiresAt === expiresAt ? early : undefined }
	}
	/** live(), also returning what the guard's capacity check read. `early`: that check, already started for this room's expiry. */
	private async checked(
		stored: ProposalStored | null,
		early?: Promise<{ check: unknown } | { error: unknown }>,
	): Promise<{ stored: ProposalStored; check: unknown }> {
		requireRoom(
			stored && stored.room.format === 2 && stored.room.flowVersion === 3,
			"not_found",
			"Room unavailable",
			404,
		)
		continuousLive(stored.room, this.now())
		this.resumeInterpretations(stored.room)
		this.expiries.delete(stored.room.id)
		this.expiries.set(stored.room.id, stored.room.expiresAt)
		if (this.expiries.size > 4096) this.expiries.delete(this.expiries.keys().next().value!)
		const result = early ? await early : { check: await this.guard?.active(stored.room) }
		if ("error" in result) throw result.error
		return { stored, check: result.check }
	}
	private auth(room: ProposalRoom, credential: ActorCredential, allowLeft = false) {
		const p = actor(room, credential.participantId)
		requireRoom(allowLeft || p.leftAt == null, "forbidden", "You have left this room", 403)
		requireRoom(
			!p.revoked &&
				(p.memberUserId
					? p.memberUserId === credential.accountId &&
						Boolean(
							(p.sessions ?? []).find(
								(s) =>
									s.id === credential.sessionId &&
									s.expiresAt > this.now() &&
									equal(s.tokenHash, hash(credential.token)),
							),
						)
					: equal(p.tokenHash, hash(credential.token))),
			"unauthorized",
			"Invalid room credential",
			401,
		)
		return p
	}
	/**
	 * Interprets a pending idea in the background: queued behind this process's bounded search slots
	 * (INTERPRETATION_CONCURRENCY), it claims the idea's lease only when it starts, searches, and lands the answer
	 * as an ordinary committed revision (published, so phones update and the prepared deck is built again): its
	 * attributes and ranked titles, or no attributes when search failed for good (the app's "Mood matching is
	 * unavailable" note). Only the attempt holding the lease (same job) lands. GoodWatch search busy or rate
	 * limited keeps the idea pending: a later read or sweep retries it after its lease and the room's backoff.
	 * The search slot was spent when the idea command reserved it, whatever the outcome. A takeover queued behind
	 * the slots checks the room's backoff again when it starts. Only a committed landing clears the backoff, and only
	 * one recorded before this attempt started; an answer that can't land (superseded) leaves it alone, and a landing
	 * that failed backs off.
	 *
	 * `known`: the attempt a command or create just stored; without it, a takeover of a lease that ran out.
	 */
	private interpretInBackground(id: string, ideaId: string, known?: PendingIdea) {
		const key = `${id}:${ideaId}`
		const work = this.interpretationSlot(async () => {
			const started = ++this.attemptClock
			// Queued while another attempt in this room failed: wait for the backoff like any takeover.
			if (!known && this.retrying(id)) return
			// Recorded before the slot passes on, so the next queued attempt already sees this backoff.
			let landed: Awaited<ReturnType<typeof this.interpretation>>
			try {
				landed = await this.interpretation(id, ideaId, known)
			} catch {
				// The idea stays pending; a read or the sweep takes it over after its lease and this room's backoff.
				return this.backOff(id, started)
			}
			if (landed === "failed") this.backOff(id, started)
			if (landed !== "committed") return
			this.recovered(id, started)
			await this.notify(id)
		}).finally(() => {
			if (this.interpreting.get(key) === work) this.interpreting.delete(key)
		})
		this.interpreting.set(key, work)
	}
	/** One attempt: claims the idea's lease, searches and lands the answer. Null when it didn't claim the idea. */
	private async interpretation(id: string, ideaId: string, known?: PendingIdea) {
		const claimed = await this.claimInterpretation(id, ideaId, known)
		if (!claimed) return null
		const { room, pending } = claimed
		const author = room.participants.find(
			(p) => p.id === room.ideas?.find((i) => i.id === ideaId)?.authorId,
		)
		let result: Interpretation | null = null
		try {
			result = await this.interpret!(
				pending.text,
				room.screens[0]?.country ?? "US",
				room.screens[0]?.serviceIds ?? [],
				author?.memberUserId ? "member" : "guest",
			)
		} catch (error) {
			if (error instanceof SearchBusy) throw error
		}
		return this.landInterpretation(id, pending, result)
	}
	/** Runs `work` once one of this process's background search slots is free. */
	private async interpretationSlot<T>(work: () => Promise<T>): Promise<T> {
		if (this.searching >= this.concurrency) await new Promise<void>((r) => this.waiting.push(r))
		else this.searching++
		try {
			return await work()
		} finally {
			const next = this.waiting.shift()
			if (next) next() // hands its slot straight on
			else this.searching--
		}
	}
	/**
	 * The lease an attempt starting now searches under: the one its command stored if that is still held and fresh,
	 * else a new job and lease stored for it, when the idea is still that attempt's or its lease ran out. Null when
	 * the idea isn't pending any more or another attempt holds a running lease (an edit's, another process's).
	 */
	private async claimInterpretation(id: string, ideaId: string, known?: PendingIdea) {
		return this.write(id, async () => {
			for (let attempt = 0; attempt < 6; attempt++) {
				const old = await this.repository.read(id)
				const now = this.now()
				if (!old || old.room.flowVersion !== 3 || old.room.expiresAt <= now) return null
				const idea = old.room.ideas?.find((i) => i.id === ideaId)
				const held = heldBy(idea)
				if (!held) return null
				const ours = held === known?.job
				if (ours && now - known.lease < LEASE_START_GRACE_MS)
					return { room: old.room, pending: known }
				if (!ours && now - idea!.interpretedAt < INTERPRETATION_LEASE_MS) return null
				const room = structuredClone(old.room)
				const pending: PendingIdea = { ideaId, text: idea!.text, job: token(), lease: now }
				markPending(
					room.ideas!.find((i) => i.id === ideaId)!,
					pending,
				)
				room.revision++
				// An unknown write may have stored the lease or not: either way another reader takes over later.
				if (await this.repository.compareAndSwap(old, room, true)) {
					void this.notify(id).catch(() => {})
					return { room, pending }
				}
			}
			return null
		})
	}
	/**
	 * Stores a finished search on its idea when `pending` still holds it. `committed`: this answer is stored.
	 * `superseded`: it can't land any more (an edit, removal or takeover holds the idea, or the room ended).
	 * `failed`: it may still land later; the idea stays pending (compare-and-swaps lost every time). A write whose
	 * outcome is unknown is checked by reading the room again, never assumed stored.
	 */
	private async landInterpretation(
		id: string,
		pending: PendingIdea,
		result: Interpretation | null,
	): Promise<"committed" | "superseded" | "failed"> {
		return this.write(id, async () => {
			let unknown: Pick<StoredIdea, "attributes" | "rankedKeys" | "interpretedAt"> | null = null
			for (let attempt = 0; attempt < 6; attempt++) {
				const old = await this.repository.read(id)
				const readAt = this.now()
				const current = old?.room.ideas?.find((i) => i.id === pending.ideaId)
				if (unknown && current && heldBy(current) !== pending.job)
					return current.interpretedAt === unknown.interpretedAt &&
						JSON.stringify([current.attributes, current.rankedKeys]) ===
							JSON.stringify([unknown.attributes, unknown.rankedKeys])
						? "committed"
						: "superseded"
				if (!old || old.room.flowVersion !== 3 || old.room.expiresAt <= readAt) return "superseded"
				if (heldBy(current) !== pending.job) return "superseded"
				const room = structuredClone(old.room)
				const idea = room.ideas!.find((i) => i.id === pending.ideaId)!
				idea.attributes = result ? structuredClone(result.attributes) : []
				idea.rankedKeys = result ? [...result.rankedKeys] : []
				idea.interpretedAt = result ? result.interpretedAt : readAt
				if (result) attributeCandidates(room)
				room.revision++
				try {
					if (await this.repository.compareAndSwap(old, room, true)) return "committed"
				} catch (e) {
					if (!(e instanceof IndeterminateWrite)) throw e
					// Stored or not: the next read tells (still held by this job means not stored).
					unknown = {
						attributes: idea.attributes,
						rankedKeys: idea.rankedKeys,
						interpretedAt: idea.interpretedAt,
					}
				}
			}
			return "failed"
		})
	}
	/**
	 * Holds a room's background retries back, doubling per failed retry cycle. `started`: when the failed attempt
	 * started; a failure already recorded since then is the same cycle (concurrent attempts in one room) and counts once.
	 */
	private backOff(id: string, started = Infinity) {
		const previous = this.retries.get(id)
		if (previous && previous.recorded > started) return
		const failures = (previous?.failures ?? 0) + 1
		this.retries.delete(id)
		this.retries.set(id, {
			failures,
			at: this.now() + Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (failures - 1)),
			recorded: ++this.attemptClock,
		})
		if (this.retries.size > 4096) this.retries.delete(this.retries.keys().next().value!)
	}
	/** An attempt that started at `started` landed: clears the room's backoff unless a newer failure recorded it. */
	private recovered(id: string, started: number) {
		const previous = this.retries.get(id)
		if (previous && previous.recorded < started) this.retries.delete(id)
	}
	private retrying(id: string) {
		return (this.retries.get(id)?.at ?? 0) > this.now()
	}
	/**
	 * A pending idea whose lease ran out lost the attempt searching for it (crash, restart, deploy, overload). Any
	 * process that reads the room queues a takeover, unless the room is backing off after a failure here.
	 */
	/**
	 * While the release initializes (proposal-release-runtime.ts), only the live channel's routes are answered: a room
	 * they read must not start searches, writes or catalog refreshes yet. The once-a-minute sweep takes over afterwards.
	 */
	private interpretationsPaused = false
	pauseInterpretations(paused: boolean) {
		this.interpretationsPaused = paused
	}
	private resumeInterpretations(room: ProposalRoom) {
		if (!this.interpret || this.interpretationsPaused || this.retrying(room.id)) return
		for (const idea of room.ideas ?? [])
			if (
				ideaPending(idea) &&
				this.now() - idea.interpretedAt >= INTERPRETATION_LEASE_MS &&
				!this.interpreting.has(`${room.id}:${idea.id}`)
			)
				this.interpretInBackground(room.id, idea.id)
	}
	private sweeping = false
	/** Where the next sweep continues: the last room id the previous one visited ("" from the start). */
	private sweepCursor = ""
	/**
	 * Takes over pending ideas whose lease ran out in live rooms nobody reads (a crash with no phone connected),
	 * through the same path a read takes. Bounded: at most `limit` rooms per sweep, continuing after the last room
	 * the previous sweep visited and wrapping around, so rooms that keep failing never hold the others back; a room
	 * backing off is passed over. Searches are queued, not awaited. The API's once-a-minute loop runs it.
	 */
	async resumeStaleInterpretations(limit = 50) {
		const stale = this.repository.stalePendingIdeas?.bind(this.repository)
		if (!this.interpret || !stale || this.sweeping) return
		this.sweeping = true
		try {
			const now = this.now()
			const from = this.sweepCursor
			const ids = await stale(now - INTERPRETATION_LEASE_MS, now, limit, from)
			if (ids.length < limit && from)
				for (const id of await stale(now - INTERPRETATION_LEASE_MS, now, limit - ids.length, ""))
					if (id <= from && !ids.includes(id)) ids.push(id)
			this.sweepCursor = ids.length < limit ? "" : ids.at(-1)!
			for (const id of ids) {
				if (this.retrying(id)) continue
				await this.get(id).catch(() => this.backOff(id))
			}
		} finally {
			this.sweeping = false
		}
	}
	/** Resolves once this process runs no interpretation in the background. For tests. */
	async interpretationsIdle(): Promise<void> {
		while (this.interpreting.size) await Promise.allSettled([...this.interpreting.values()])
	}
	/** Private draft interpretation; only the durable search budget changes, never ideas or command sequence. */
	async preview(
		id: string,
		credential: ActorCredential,
		input: { prompt: string; country: string; serviceIds: number[] },
	) {
		const { room } = await this.get(id)
		const p = this.auth(room, credential)
		requireRoom(
			room.hostId === p.id,
			"forbidden",
			"Only the host can edit the room description",
			403,
		)
		requireRoom(room.phase === "setup", "conflict", "Return to setup to edit the room")
		const metadata = await this.catalog.metadata(input.country)
		requireRoom(
			metadata.countries.some((c) => c.code === input.country) &&
				input.serviceIds.every((id) => metadata.services.some((s) => s.id === id)),
			"invalid_request",
			"Choose a valid country and services",
			400,
		)
		requireRoom(this.interpret, "busy", "Room prompts are temporarily unavailable", 503)
		await this.guard?.command(id, p.id, hash(`preview:${random()}`))
		let reserved = false
		for (let attempt = 0; attempt < 6; attempt++) {
			const old = await this.get(id),
				person = this.auth(old.room, credential)
			requireRoom(
				old.room.hostId === person.id && old.room.phase === "setup",
				"conflict",
				"Room setup changed",
			)
			requireRoom(
				(old.room.interpretationCount ?? 0) < 24,
				"limit_reached",
				"Room interpretation budget reached",
			)
			const next = structuredClone(old.room)
			next.interpretationCount = (next.interpretationCount ?? 0) + 1
			next.revision++
			if (await this.repository.compareAndSwap(old, next, true)) {
				reserved = true
				break
			}
		}
		requireRoom(reserved, "busy", "Room busy; retry shortly", 503)
		const result = await this.interpret!(
			input.prompt,
			input.country,
			input.serviceIds,
			p.memberUserId ? "member" : "guest",
		)
		return { prompt: result.prompt, attributes: result.attributes }
	}
	private identity(id: string, request: GuestAdmissionRequest) {
		const key = JSON.stringify([id, request.commandId, request.admissionSecret])
		return {
			id: keyed(this.secret, "proposal-participant", key).slice(0, 32),
			token: keyed(this.secret, "proposal-token", key),
			digest: hash(JSON.stringify(request)),
		}
	}
	private legacyInvite(id: string) {
		return `${id}.${keyed(this.secret, "proposal-invite", id)}`
	}
	/**
	 * `exact`: the expiry is fixed (the guard's reservation, which the room's capacity proof carries): a code this
	 * room reserved earlier with another expiry (an attempt whose proof never landed, under another creator) is
	 * passed over like another room's, so the room's invite and capacity always agree.
	 */
	private async reserveInvite(id: string, expiresAt: number, exact = false) {
		if (!this.repository.rememberInvite || !this.repository.findInvite)
			return { code: this.legacyInvite(id), expiresAt }
		for (let attempt = 0; attempt < INVITE_ATTEMPTS; attempt++) {
			const code = shortInvite(this.secret, id, attempt)
			const reserved = await this.repository.rememberInvite(hash(code), id, expiresAt)
			if (reserved !== null && (!exact || reserved === expiresAt))
				return { code, expiresAt: reserved }
		}
		throw new RoomError("busy", "Room codes are busy. Retry the same request.", 503, true)
	}
	private async roomInvite(room: ProposalRoom) {
		const codes = [
			this.legacyInvite(room.id),
			previousInvite(this.secret, room.id),
			...Array.from({ length: INVITE_ATTEMPTS }, (_, i) => shortInvite(this.secret, room.id, i)),
		]
		const code = codes.find((code) => equal(hash(code), room.inviteHash))
		requireRoom(code, "not_found", "Invite unavailable", 404)
		if (normalizeShortInvite(code)) {
			const reserved = await this.repository.rememberInvite!(hash(code), room.id, room.expiresAt)
			if (reserved !== room.expiresAt)
				throw new RoomError("busy", "Invitation unavailable", 503, true)
		}
		return code
	}
	private async admission(
		room: ProposalRoom,
		request: GuestAdmissionRequest,
		account?: RoomAccount,
	): Promise<GuestAdmission> {
		if (account) {
			const p = room.participants.find((p) => p.memberUserId === account.userId)
			requireRoom(p, "unauthorized", "Room membership unavailable", 401)
			return this.recoverAdmission(room.id, this.accountCredential(room.id, p.id, account))
		}
		const p = this.identity(room.id, request)
		// Admission replay is capability recovery, not an authorization bypass.
		// The original bootstrap must still derive the active original credential;
		// revocation/epoch changes may never disclose a fresh private snapshot.
		const member = this.auth(room, { participantId: p.id, token: p.token })
		requireRoom(member.epoch === 1, "unauthorized", "Admission capability changed", 401)
		requireRoom(
			equal(actor(room, p.id).admissionHash, p.digest),
			"conflict",
			"Admission retry changed",
		)
		return this.guestAdmitted(room, request, await this.roomInvite(room))
	}
	/** A guest's admission to `room` under its invite `code`. */
	private guestAdmitted(
		room: ProposalRoom,
		request: GuestAdmissionRequest,
		code: string,
	): GuestAdmission {
		const p = this.identity(room.id, request)
		return {
			credential: {
				sessionKey: hash(p.token),
				roomId: room.id,
				participantId: p.id,
				token: p.token,
				expiresAt: room.expiresAt,
			},
			invite: {
				code,
				path: `/r/${code}`,
			},
			snapshot: proposalSnapshot(room, p.id),
		}
	}
	private member(roomId: string, request: GuestAdmissionRequest): ProposalParticipant {
		const p = this.identity(roomId, request)
		return {
			id: p.id,
			tokenHash: hash(p.token),
			admissionHash: p.digest,
			nickname: request.nickname,
			serviceIds: null,
			showSeen: false,
			epoch: 1,
			nextSequence: 1,
			screenId: null,
			ready: false,
			votes: {},
			pick: { candidateId: null, revision: 0 },
			approvedProposalVersion: null,
			agreementRevision: 0,
			member: { state: "guest", prefill: null },
			memberUserId: null,
			receipts: [],
		}
	}
	/**
	 * The first setup a create request carries (country, first idea), applied to the new room before it
	 * is first stored, as the host's configure and add_idea would. An unknown country is left out (the app's
	 * own commands set it afterwards). The idea is stored pending under this request's job and reserves one of
	 * the room's searches; create queues its search once the room is stored, never waits for it, and the
	 * interpretation lands later (interpretInBackground); search unavailable leaves it uninterpreted.
	 */
	private async withSetup(
		room: ProposalRoom,
		setup: RoomSetupRequest,
		interpretation: { pending?: PendingIdea },
	): Promise<ProposalRoom> {
		const host = actor(room, room.hostId)
		const step = (from: ProposalRoom, command: RoomCommand, commandId: string, reserved = true) =>
			proposalTransition(
				from,
				host.id,
				{ commandId, sequence: 0, command },
				this.now(),
				undefined,
				reserved,
			)
		let next = step(
			room,
			{ type: "configure", expectedContextVersion: room.contextVersion, country: setup.country },
			"setup-country",
		)
		// An unknown country is left out, and so is the idea: an unknown country never spends a search.
		const metadata = await this.catalog.metadata(setup.country).catch(() => null)
		if (!metadata?.countries.some((c) => c.code === setup.country)) return room
		if (setup.idea) {
			// The idea is kept also when search is unavailable (budget, outage, timeout, none configured): it opens
			// uninterpreted, the deck uses the normal ranking, and the app never has to send it again as a command.
			const ideaId = keyed(this.secret, "proposal-setup-idea", room.id).slice(0, 32)
			// The idea reserves one of the room's searches, as add_idea does; with no search configured, none.
			next = step(next, { type: "add_idea", text: setup.idea }, ideaId, !this.interpret)
			if (this.interpret) {
				// One job for every attempt of this create request, so a lost insert's retry stores the same one and
				// recognizes it as its own. A concurrent identical request draws another and never owns this room.
				interpretation.pending ??= { ideaId, text: setup.idea, job: token(), lease: this.now() }
				markPending(
					next.ideas!.find((i) => i.id === ideaId)!,
					interpretation.pending,
				)
			}
		}
		if (this.catalog.refresh) next.candidates = await this.catalog.refresh(activeRoom(next))
		retireIneligible(next, new Set((await this.catalog.excludedKeys?.(next)) ?? []))
		reconcile(next, room)
		return next
	}
	/**
	 * Creates the room, or answers for the one this request (same command and admission secret) already created.
	 *
	 * The store is asked as little as possible, one step after another only where an answer is needed: the
	 * existence read and the guard's own reads run together; the guard's writes start only once the read says
	 * there is no room yet (an exact retry charges nothing); then the invite reservation, the setup (catalog only,
	 * never for a refused create) with the room's records, the account's room list and the guard's last write (the
	 * room's capacity proof) run together; the head goes last, so nothing names the room before its invite,
	 * records and proof are stored. A room whose head insert was acknowledged is answered from what was stored,
	 * without reading it back. Crate has no transactions: a failure before the head leaves only
	 * rows nothing names (an invite mapping, records, a reservation), which an exact retry reuses and expiry
	 * removes; a lost acknowledgement of any write is resolved by the retry's existence read.
	 */
	async create(request: CreateRoomRequest, account?: RoomAccount, guestCreatorId?: string) {
		// The account check is a read: it runs alongside the others, and gates every write.
		const accountActive = account ? this.requireAccountActive(account.userId) : undefined
		accountActive?.catch(() => {}) // awaited below
		const interpretation: { pending?: PendingIdea } = {}
		// The idea's search starts only once this request owns the stored room: its insert succeeded, or a lost
		// insert's retry finds the room holding this request's job.
		let uncertain = false
		const id = keyed(
			this.secret,
			"proposal-room",
			JSON.stringify([request.commandId, request.admissionSecret]),
		).slice(0, 32)
		// A caller without any creator identity (HTTP always sends one) gets an allowance of its own, like a
		// browser without the creator cookie.
		const creatorDigest = keyed(
			this.secret,
			"room-creator",
			account
				? `account:${account.userId}`
				: guestCreatorId
					? `guest:${guestCreatorId}`
					: `room:${id}`,
		)
		for (let i = 0; i < 4; i++) {
			const existingRead = timed("read", this.repository.read(id))
			const absent = existingRead.then(
				(existing) => !existing,
				() => false,
			)
			const proceed = accountActive
				? Promise.all([absent, accountActive]).then(
						([go]) => go,
						() => false,
					)
				: absent
			let proof: Promise<void> | undefined
			const reserving = this.guard
				? timed(
						"guard",
						this.guard.create(id, hash(JSON.stringify(request)), creatorDigest, proceed, (p) => {
							proof = timed("proof", p)
							proof.catch(() => {}) // awaited below, before the head
						}),
					)
				: undefined
			reserving?.catch(() => {}) // awaited below, or settles on its own once `proceed` says no
			const existing = await existingRead
			await accountActive
			if (existing) {
				const pending = interpretation.pending
				if (uncertain && pending) {
					if (
						heldBy(existing.room.ideas?.find((idea) => idea.id === pending.ideaId)) === pending.job
					)
						this.interpretInBackground(id, pending.ideaId, pending)
				}
				continuousLive(existing.room, this.now())
				await this.guard?.active(existing.room)
				return this.admission(existing.room, request, account)
			}
			const reserved = await reserving
			const expiresAt = reserved ?? this.now() + L.roomMs
			// The invite, the room (set up, then its records stored) and the account's room list, together.
			const build = async (expiry: number) => {
				const room = await timed(
					"setup",
					this.newRoom(id, request, account, interpretation, expiry),
				)
				if (this.repository.storeRecords) await timed("records", this.repository.storeRecords(room))
				return room
			}
			const [invitation, built] = await Promise.all([
				timed("invite", this.reserveInvite(id, expiresAt, reserved != null)),
				build(expiresAt),
				account &&
					timed("account", this.accounts.remember(account.userId, { roomId: id, expiresAt })),
				proof,
			])
			// Without a guard, an invite reserved earlier for this room with another expiry (an uncertain earlier
			// attempt) fixes the room's expiry; with one, the reservation's expiry always wins (reserveInvite).
			const room = invitation.expiresAt === expiresAt ? built : await build(invitation.expiresAt)
			if (account && room.expiresAt !== expiresAt)
				await this.accounts.remember(account.userId, { roomId: id, expiresAt: room.expiresAt })
			room.inviteHash = hash(invitation.code)
			uncertain = false
			try {
				if (await timed("insert", this.repository.insert(room))) {
					this.decks.schedule(id)
					if (interpretation.pending)
						this.interpretInBackground(id, interpretation.pending.ideaId, interpretation.pending)
					this.remember(room)
					const p = actor(room, room.hostId)
					return account
						? this.admitted(room, this.accountCredential(id, p.id, account), invitation.code)
						: this.guestAdmitted(room, request, invitation.code)
				}
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				uncertain = true
			}
		}
		throw new RoomError("outcome_unknown", "Retain and retry same admission", 503, true)
	}
	/** A new room for this create request, expiring at `expiresAt`, its first setup applied; its invite is set before it is stored. */
	private async newRoom(
		id: string,
		request: CreateRoomRequest,
		account: RoomAccount | undefined,
		interpretation: { pending?: PendingIdea },
		expiresAt: number,
	): Promise<ProposalRoom> {
		const p = this.member(id, request)
		p.joinedAt = this.now()
		if (account) this.connectAccount(id, p, account, expiresAt)
		const blank: ProposalRoom = {
			format: 2,
			flowVersion: 3,
			ideas: [],
			disabledServiceIds: [],
			interpretationCount: 0,
			proposalVersion: 0,
			proposal: null,
			id,
			hostId: p.id,
			revision: 1,
			expiresAt,
			inviteHash: "",
			phase: "setup",
			rosterVersion: 1,
			contextVersion: 1,
			generation: 0,
			participants: [p],
			screens: [],
			constraints: {
				kinds: ["movie", "show_start"],
				maxMinutes: null,
				moods: [],
			},
			candidates: [],
			seenKeys: [],
			stream: { version: 0, state: "ready", reason: null },
			agreement: { version: 0, state: "none", error: null },
			decision: null,
			tickets: [],
		}
		return request.setup ? this.withSetup(blank, request.setup, interpretation) : blank
	}
	/** Notes a room's fixed expiry, as a read of it would (readChecked then checks capacity alongside the read). */
	private remember(room: ProposalRoom) {
		this.expiries.delete(room.id)
		this.expiries.set(room.id, room.expiresAt)
		if (this.expiries.size > 4096) this.expiries.delete(this.expiries.keys().next().value!)
	}
	async resolveInvite(code: string) {
		const room = await this.invitedRoom(code)
		return { roomId: room.id }
	}
	async invitePreview(code: string): Promise<InvitePreview> {
		const room = activeRoom(await this.invitedRoom(code))
		return {
			roomId: room.id,
			hostName: room.participants.find((p) => p.id === room.hostId)?.nickname || null,
			ideas: (room.ideas ?? []).filter((idea) => idea.on).map(({ text }) => ({ text })),
			kinds: [...room.constraints.kinds],
			phase: room.phase,
			people: room.participants.length,
		}
	}
	private async invitedRoom(code: string): Promise<ProposalRoom> {
		const short = normalizeShortInvite(code)
		const [legacyId, proof, extra] = code.split(".")
		const id = short ? await this.repository.findInvite?.(hash(short)) : legacyId
		if (short) code = short
		requireRoom(
			id && (short || (proof && !extra && /^[A-Za-z0-9_-]{32}$/.test(id))),
			"not_found",
			"Invite unavailable",
			404,
		)
		const { room } = await this.get(id)
		requireRoom(equal(room.inviteHash, hash(code)), "not_found", "Invite unavailable", 404)
		return room
	}
	async join(id: string, request: JoinRoomRequest, account?: RoomAccount) {
		return this.write(id, () => this.joinRoom(id, request, account))
	}
	private async joinRoom(id: string, request: JoinRoomRequest, account?: RoomAccount) {
		if (account) await this.requireAccountActive(account.userId)
		const resolved = await this.resolveInvite(request.inviteCode)
		requireRoom(resolved.roomId === id, "not_found", "Invite unavailable", 404)
		const { inviteCode: _invite, screenId, ...base } = request
		for (let i = 0; i < 6; i++) {
			const old = await this.get(id)
			const room = structuredClone(old.room)
			const existing = account && room.participants.find((p) => p.memberUserId === account.userId)
			if (existing) return this.resumeAccount(id, account!, true)
			const p = this.member(id, base)
			p.joinedAt = this.now()
			if (account) {
				this.connectAccount(id, p, account, room.expiresAt)
				await this.accounts.remember(account.userId, { roomId: id, expiresAt: room.expiresAt })
			}
			if (room.participants.some((m) => m.id === p.id)) return this.admission(room, base, account)
			requireRoom(
				room.phase !== "decided",
				"conflict",
				"This room has chosen; ask the host to restart",
			)
			requireRoom(room.participants.length < L.participants, "limit_reached", "Room is full")
			if (screenId) {
				requireRoom(room.screens.length === 1, "invalid_request", "Unknown screen", 400)
				p.screenId = screenId
			}
			await this.guard?.join(id, p.id, p.admissionHash)
			if (!activeRoom(room).participants.length) room.hostId = p.id
			room.participants.push(p)
			refreshServices(room)
			room.rosterVersion++
			room.revision++
			if (room.phase === "choosing" && this.catalog.refresh)
				room.candidates = await this.catalog.refresh(activeRoom(room))
			if (room.phase === "choosing") {
				retireIneligible(room, new Set((await this.catalog.excludedKeys?.(room)) ?? []))
				room.stream = {
					version: room.stream.version + 1,
					state: "ready",
					reason: null,
				}
			}
			reconcile(room, old.room)
			try {
				if (!(await this.repository.compareAndSwap(old, room, true))) continue
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				continue
			}
			await this.notify(id)
			if (!account)
				await roomVisit(
					id,
					p.id,
					p.joinedAt,
					room.participants.find((m) => m.id === room.hostId)?.memberUserId ?? undefined,
				)
			return this.admission((await this.get(id)).room, base, account)
		}
		throw new RoomError("outcome_unknown", "Retain and retry same admission", 503, true)
	}
	async resumeOrJoin(id: string, credential: ActorCredential, request: JoinRoomRequest) {
		const resolved = await this.resolveInvite(request.inviteCode)
		requireRoom(resolved.roomId === id, "not_found", "Invite unavailable", 404)
		for (let i = 0; i < 6; i++) {
			const old = await this.get(id)
			const p = this.auth(old.room, credential, true)
			if (p.leftAt == null) return this.recoverAdmission(id, credential)
			const room = structuredClone(old.room)
			if (!activeRoom(room).participants.length) room.hostId = p.id
			const returning = actor(room, p.id)
			returning.leftAt = null
			returning.epoch++
			refreshServices(room)
			room.rosterVersion++
			room.revision++
			if (room.phase === "choosing" && this.catalog.refresh)
				room.candidates = await this.catalog.refresh(activeRoom(room))
			if (room.phase !== "decided") reconcile(room, old.room)
			try {
				if (!(await this.repository.compareAndSwap(old, room, true))) continue
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				continue
			}
			await this.notify(id)
			return this.recoverAdmission(id, credential)
		}
		throw new RoomError("outcome_unknown", "Retry returning to your saved place", 503, true)
	}

	async recoverAdmission(id: string, credential: ActorCredential): Promise<GuestAdmission> {
		const { room } = await this.get(id)
		this.auth(room, credential)
		return this.admitted(room, credential, await this.roomInvite(room))
	}
	/** An admission recovered (or, for an account, made) with `credential`, under the room's invite `code`. */
	private admitted(room: ProposalRoom, credential: ActorCredential, code: string): GuestAdmission {
		const p = this.auth(room, credential)
		return {
			recovered: true,
			credential: {
				sessionKey: hash(credential.token),
				roomId: room.id,
				participantId: p.id,
				token: credential.token,
				expiresAt: room.expiresAt,
			},
			invite: { code, path: `/r/${code}` },
			snapshot: this.snapshot(room, credential),
		}
	}
	/** Same participant authorization as read(), without resuming interpretation jobs or preparing decks. */
	async posterPreview(id: string, credential: ActorCredential) {
		const { stored, early } = await this.readStored(id)
		requireRoom(
			stored && stored.room.format === 2 && stored.room.flowVersion === 3,
			"not_found",
			"Room unavailable",
			404,
		)
		const room = stored.room
		continuousLive(room, this.now())
		const result = early ? await early : { check: await this.guard?.active(room) }
		if ("error" in result) throw result.error
		const p = this.auth(room, credential)
		requireRoom(p.leftAt == null, "forbidden", "You have left this room", 403)
		return this.posterPreviews.read(room)
	}
	async read(id: string, credential: ActorCredential) {
		const { room } = await this.get(id)
		const p = this.auth(room, credential, true)
		requireRoom(p.memberUserId || p.leftAt == null, "forbidden", "You have left this room", 403)
		return this.snapshot(room, credential)
	}
	/**
	 * `credential` and `envelope` may still be on their way (the sign-in and its checks, the body): once the body is in,
	 * the room is read alongside the sign-in, and checked only once both are in hand. `allowed`: a check still running
	 * that this actor may act (a guest's deletion check), read alongside the room. Nothing is written or answered before
	 * they pass, and their refusals win, in that order (credential, envelope, allowed), over the command's own.
	 */
	async command(
		id: string,
		credential: ActorCredential | Promise<ActorCredential>,
		envelope: CommandEnvelope | Promise<CommandEnvelope>,
		allowed: Promise<unknown> = Promise.resolve(),
		/** The app asked for Matches (`matchesIn=1`): its seat confirms with Watch, never by a roster change. */
		options: { matchesIn?: boolean } = {},
	): Promise<CommandResult> {
		const actorCredential = settles(Promise.resolve(credential))
		const pendingEnvelope = settles(Promise.resolve(envelope))
		for (const p of [actorCredential, pendingEnvelope, allowed]) p.catch(() => {}) // awaited below
		// The room's lane is taken once the body is in: a client that never finishes sending one holds up only itself.
		// A refused sign-in answers without waiting for the body, as it did before the body was read.
		const bodyIn = pendingEnvelope.then(
			() => {},
			() => {},
		)
		await Promise.race([bodyIn, actorCredential.then(() => bodyIn)])
		// A refused body never takes a place in the lane: it answers once the sign-in did (whose refusal comes first).
		if (refused(pendingEnvelope)) {
			await actorCredential
			await pendingEnvelope
		}
		// A refill's page is built before the room's lane is taken: votes keep landing while the catalog is read
		// (about a second in production), instead of waiting behind it.
		const refill = await this.refillPage(id, actorCredential, pendingEnvelope, allowed)
		const written = this.write(id, () =>
			this.applyCommand(
				id,
				actorCredential,
				pendingEnvelope,
				allowed,
				refill,
				options.matchesIn === true,
			),
		).catch(async (e: unknown) => {
			await actorCredential
			await pendingEnvelope
			await allowed
			throw e
		})
		written.catch(() => {}) // awaited below
		// A sign-in refused while the command waits behind the room's other writes answers at once; the queued work
		// then stops at the same refusal before it reads anything.
		const { receipt, room } = await Promise.race([written, actorCredential.then(() => written)])
		await allowed
		credential = await actorCredential
		// The command answers with the room it committed: its read was checked (v3, live, capacity reserved) just
		// before the compare-and-swap, and a newer revision reaches this phone over the socket like any other change.
		// Its expiry and capacity reservation are checked again after the commit, as any read would.
		// notify (publish + acknowledge) then runs on its own, unless the answer has to wait for it: a decision moved
		// into the history is stored on the accounts first, and an agreement check settles before it answers.
		// Fresh availability checks must not block joins or withdrawals that invalidate them.
		if (
			room &&
			!(room.committed.phase === "choosing" && room.committed.agreement.state === "checking") &&
			room.published
		) {
			// The room as committed is acknowledged from memory: notify reads nothing.
			void this.notify(id, {
				yieldToQueued: true,
				committed: room.committed,
				published: room.published,
			})
			continuousLive(room.committed, this.now())
			// The capacity read is in flight while the answer's snapshot is built.
			const capacity = this.guard?.active(room.committed)
			capacity?.catch(() => {}) // awaited below
			const snapshot = timedSync("snapshot", () => this.snapshot(room.committed, credential))
			// The publish settles too (it never fails the command: notify publishes again), so its time is on the answer.
			await Promise.all([capacity && timed("capacity", capacity), room.published])
			return { receipt, snapshot }
		}
		let stored = await this.notify(id, { yieldToQueued: true })
		if (
			!stored ||
			(stored.room.phase === "choosing" && stored.room.agreement.state === "checking")
		) {
			await this.settle(id)
			stored = await this.repository.read(id)
		}
		const committed = (await this.live(stored)).room
		return {
			receipt,
			snapshot: this.snapshot(committed, credential),
		}
	}
	/**
	 * A refill's next page, built from the room as it is before the command takes the room's lane. Only for a refill
	 * the room would take: its sender is in the room, it is the sender's next command (not a replay), it passes the
	 * command's own checks, and the command budget charged it (the charge is per command, so the one in the lane is
	 * free). Undefined otherwise, or when the room wants no page; any failure is left to the command itself, which then
	 * builds in its lane as before. Applied only to a room whose refill inputs are still the ones it was built for and
	 * that holds no more cards than it did (refillInputs).
	 */
	private async refillPage(
		id: string,
		actorCredential: Promise<ActorCredential>,
		pendingEnvelope: Promise<CommandEnvelope>,
		allowed: Promise<unknown>,
	): Promise<RefillPage | undefined> {
		try {
			const envelope = await pendingEnvelope
			if (envelope.command.type !== "refill") return undefined
			const credential = await actorCredential
			await allowed
			const stored = await this.repository.read(id)
			if (!stored || stored.room.phase !== "choosing" || staleRefill(stored.room, envelope))
				return undefined
			const p = this.auth(stored.room, credential)
			if (p.leftAt != null || envelope.command.generation !== stored.room.generation)
				return undefined
			const digest = hash(JSON.stringify(envelope))
			const slot = this.sequenceSlot(p, credential, envelope, digest)
			if ("replayed" in slot || slot.sequence !== this.commandState(p, credential).nextSequence)
				return undefined
			preflight(stored.room, p.id, envelope, this.now())
			const room = structuredClone(activeRoom(stored.room))
			retire(room)
			if (!(room.candidates.length < L.active && room.seenKeys.length < L.seen)) return undefined
			// The same command sent again while its page is built (a resend) waits for that build: one build per command.
			const key = JSON.stringify([id, p.id, envelope.commandId, digest])
			let build = this.refills.get(key)
			if (!build) {
				build = (async () => {
					await this.guard?.command(id, p.id, digest)
					return {
						inputs: refillInputs(room, this.catalog.inputRevision?.(room)),
						cards: room.candidates.length,
						page: await timed("deck", this.decks.page(room)),
					}
				})()
				this.refills.set(key, build)
				const done = () => {
					if (this.refills.get(key) === build) this.refills.delete(key)
				}
				build.then(done, done)
			}
			return await build
		} catch {
			return undefined
		}
	}
	private async applyCommand(
		id: string,
		actorCredential: Promise<ActorCredential>,
		pendingEnvelope: Promise<CommandEnvelope>,
		allowed: Promise<unknown>,
		refill?: RefillPage,
		matchesIn = false,
	): Promise<{
		receipt: CommandResult["receipt"]
		room?: { committed: ProposalRoom; published: Promise<boolean> | null }
	}> {
		// The first read starts now, alongside the request's own checks; what it read is checked once they passed.
		if (refused(actorCredential)) await actorCredential
		const first = this.readStored(id)
		first.catch(() => {}) // awaited below
		const credential = await actorCredential
		const envelope = await pendingEnvelope
		const digest = hash(JSON.stringify(envelope))
		let uncertain = false
		// An idea command answers without waiting for search: the idea is stored pending, its search reserves one of
		// the room's searches in the same commit and starts once it is stored, and the interpretation lands later.
		// With no search configured nothing is reserved and the idea stays uninterpreted (normal ranking).
		const reserved = !this.interpret
		for (let i = 0; i < 6; i++) {
			let { stored: old, check } = await timed(
				"read",
				i ? this.readChecked(id) : first.then(({ stored, early }) => this.checked(stored, early)),
			)
			let p: ProposalParticipant
			try {
				p = this.auth(old.room, credential, envelope.command.type === "leave")
			} catch (e) {
				if (i || !(e instanceof RoomError)) throw e
				// The first read ran alongside the sign-in and may predate what it saw (a Log out turns the place into a
				// guest's before it ends the session): a refusal is decided on a read taken after it, as before.
				;({ stored: old, check } = await timed("read", this.readChecked(id)))
				p = this.auth(old.room, credential, envelope.command.type === "leave")
			}
			const slot = this.sequenceSlot(p, credential, envelope, digest)
			if ("replayed" in slot) return { receipt: slot }
			const sequence = slot.sequence
			requireRoom(
				sequence >= this.commandState(p, credential).nextSequence,
				"outcome_unknown",
				"Receipt no longer retained; reconcile current state",
				503,
			)
			requireRoom(
				sequence === this.commandState(p, credential).nextSequence,
				"conflict",
				"Commands must be sent in order",
			)
			requireRoom(
				p.leftAt == null || envelope.command.type === "leave",
				"forbidden",
				"You have left this room",
				403,
			)
			timedSync("preflight", () => {
				preflight(old.room, p.id, envelope, this.now())
				if (redesignCommands.has(envelope.command.type))
					proposalTransition(old.room, p.id, envelope, this.now(), undefined, reserved)
			})
			await timed("allowed", allowed)
			await (this.guard && timed("guard", this.guard.command(id, p.id, digest, check)))
			const command = envelope.command
			if (command.type === "configure" && command.country) {
				const metadata = await this.catalog.metadata(command.country)
				requireRoom(
					metadata.countries.some((v) => v.code === command.country),
					"invalid_request",
					"Choose a valid country",
					400,
				)
			}
			if (command.type === "set_services" || command.type === "set_service_enabled") {
				const country = old.room.screens[0]?.country ?? null
				// The app sets the room country right after creation; services are only valid within a country.
				requireRoom(Boolean(country), "needs_context", "Choose a country first", 409)
				const metadata = await this.catalog.metadata(country)
				const countries = new Set<string>()
				if (command.type === "set_services") {
					const prefillCountry = p.member.state === "linked" ? p.member.prefill?.country : null
					if (prefillCountry && prefillCountry !== country) countries.add(prefillCountry)
					// A friend in another country picks from their own catalog; the room's country stays.
					if (command.country && command.country !== country) {
						requireRoom(
							metadata.countries.some((v) => v.code === command.country),
							"invalid_request",
							"Choose a valid country",
							400,
						)
						countries.add(command.country)
					}
				}
				const catalogs = await Promise.all([...countries].map((c) => this.catalog.metadata(c)))
				const validIds = new Set(
					[metadata, ...catalogs].flatMap((m) => m.services.map((s) => s.id)),
				)
				requireRoom(
					command.serviceIds.every((id) => validIds.has(id)),
					"invalid_request",
					"Choose valid services",
					400,
				)
			}
			let page: Awaited<ReturnType<ProposalCatalog["page"]>> | undefined
			if (
				envelope.command.type === "start" ||
				(envelope.command.type === "refill" && !staleRefill(old.room, envelope))
			) {
				const room = structuredClone(activeRoom(old.room))
				if (envelope.command.type === "refill") retire(room)
				const wantsPage = room.candidates.length < L.active && room.seenKeys.length < L.seen
				// Members' seen titles are left out again at Start, from the copy read when they signed in and kept up
				// while the room was set up (a deck prepared before a member linked never had them). A member without a
				// recent copy is read fresh, alongside the deck rather than after it.
				const seenRead =
					wantsPage && envelope.command.type === "start" && this.catalog.excludedKeys
						? timed("seen", this.catalog.excludedKeys(room, { stored: true }))
						: null
				seenRead?.catch(() => {}) // Awaited below; a failed deck must not leave it unhandled.
				// Best effort (members time-box and log their own reads): a failed read starts without those exclusions.
				// Usually prepared during setup; a Start retried after losing its compare-and-swap reuses the same build.
				if (
					wantsPage &&
					envelope.command.type === "refill" &&
					refill &&
					refillInputs(room, this.catalog.inputRevision?.(room)) === refill.inputs &&
					room.candidates.length <= refill.cards
				)
					page = structuredClone(refill.page)
				else if (wantsPage) {
					await this.prepareProfiles(room)
					page = await timed(
						"deck",
						this.decks.page(room, {
							seenReadFresh:
								envelope.command.type === "start" && Boolean(this.catalog.excludedKeys),
						}),
					)
				}
				if (page && seenRead) {
					await seenRead.catch(() => [] as string[])
					// Taken again for each deck once it is in hand, from the copies alone (Start's own read above stored a
					// missing one): a deck build reads GoodWatch, and a grant GoodWatch refused meanwhile no longer counts.
					const unseen = async (p: NonNullable<typeof page>) => {
						const excluded = new Set(
							await this.catalog.excludedKeys!(room, { stored: true, readMissing: false }).catch(
								() => [] as string[],
							),
						)
						return excluded.size
							? { ...p, candidates: p.candidates.filter((c) => !excluded.has(titleKey(c))) }
							: p
					}
					page = await unseen(page)
					// The deck reused across a member's link may hold only titles they've seen; the member-aware deck
					// reaches past them. A short page still starts: the client refills at two unanswered cards.
					if (!page.candidates.length)
						page = await unseen(await timed("deck", this.decks.page(room)))
				}
			}
			if (envelope.command.type === "restart") await this.accounts.publish(old.room.history ?? [])
			const room = timedSync("transition", () =>
				proposalTransition(old.room, p.id, envelope, this.now(), page, reserved),
			)
			// A seat on an app with Matches confirms by itself (Watch): a roster change never confirms for it.
			const seat = room.participants.find((x) => x.id === p.id) as ProposalParticipant | undefined
			if (matchesIn && seat && seat.leftAt == null) seat.matchesCapable = true
			let pending: PendingIdea | undefined
			const rereads: PendingIdea[] = []
			if ((command.type === "add_idea" || command.type === "edit_idea") && this.interpret) {
				const idea = room.ideas!.find(
					(i) => i.id === (command.type === "add_idea" ? envelope.commandId : command.ideaId),
				)!
				pending = { ideaId: idea.id, text: idea.text, job: token(), lease: this.now() }
				markPending(idea, pending)
			}
			if (
				redesignCommands.has(command.type) ||
				(command.type === "leave" &&
					room.phase !== "decided" &&
					activeRoom(room).participants.length > 0)
			) {
				if (
					this.catalog.refresh &&
					(command.type === "set_services" ||
						command.type === "set_service_enabled" ||
						(command.type === "configure" &&
							command.country !== undefined &&
							command.country !== old.room.screens[0]?.country) ||
						command.type === "leave") &&
					watchScreensChanged(old.room, room)
				)
					room.candidates = await this.catalog.refresh(activeRoom(room))
				const excluded = new Set(
					(await timed("exclusions", this.catalog.excludedKeys?.(room) ?? Promise.resolve([]))) ??
						[],
				)
				timedSync("reconcile", () => {
					retireIneligible(room, excluded)
					reconcile(room, old.room)
				})
			}
			if (
				envelope.command.type === "assign_screen" &&
				room.phase === "choosing" &&
				this.catalog.refresh
			) {
				room.candidates = await this.catalog.refresh(activeRoom(room))
				reconcile(room, old.room)
			}
			if (command.type === "vote") {
				recordOutcome(room, undefined, this.now())
				this.catalog.reorderTail?.(room)
			}
			if (
				this.interpret &&
				["set_services", "set_service_enabled", "configure"].includes(command.type) &&
				watchScreensChanged(old.room, room)
			) {
				for (const idea of ideasForServiceReread(
					room,
					(keys) => this.catalog.ideaReadingSize?.(room, keys) ?? keys.length,
				)) {
					room.interpretationCount = (room.interpretationCount ?? 0) + 1
					const reread: PendingIdea = {
						ideaId: idea.id,
						text: idea.text,
						job: token(),
						lease: this.now(),
					}
					markPending(idea, reread)
					rereads.push(reread)
				}
			}
			const changed = actor(room, p.id)
			if (command.type === "leave") changed.leftLabel = this.label(old.room)
			const commandState = this.commandState(changed, credential)
			commandState.nextSequence++
			commandState.receipts.push({
				commandId: envelope.commandId,
				sequence,
				digest,
				revision: room.revision,
			})
			commandState.receipts = commandState.receipts.slice(-L.receipts)
			try {
				if (!(await timed("write", this.repository.compareAndSwap(old, room, true)))) continue
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				uncertain = true
				continue
			}
			if (pending) this.interpretInBackground(id, pending.ideaId, pending)
			if (command.type === "vote")
				void this.catalog
					.voteCommitted?.(room, p.id, command.candidateId, command.value, this.now())
					.catch(() => {})
			for (const reread of rereads) this.interpretInBackground(id, reread.ideaId, reread)
			return {
				receipt: {
					commandId: envelope.commandId,
					sequence,
					appliedRevision: room.revision,
					replayed: false,
				},
				room: { committed: room, published: this.hintCommitted(old.room, room) },
			}
		}
		throw new RoomError(
			uncertain ? "outcome_unknown" : "busy",
			"Retain and retry same command",
			503,
			true,
		)
	}
	/**
	 * A command already applied replays its receipt. A sequence another command already took on this session
	 * (a second tab of the same browser shares it) doesn't refuse this one: a command id never seen before is
	 * a new command, so it takes the next sequence. A reused command id with other content stays a conflict.
	 */
	private sequenceSlot(
		p: ProposalParticipant,
		credential: ActorCredential,
		envelope: CommandEnvelope,
		digest: string,
	): CommandResult["receipt"] | { sequence: number } {
		const state = this.commandState(p, credential)
		const own = state.receipts.find((r) => r.commandId === envelope.commandId)
		if (own) {
			requireRoom(own.digest === digest, "conflict", "Command ID/sequence reused")
			return {
				commandId: own.commandId,
				sequence: own.sequence,
				appliedRevision: own.revision,
				replayed: true,
			}
		}
		const taken = state.receipts.some((r) => r.sequence === envelope.sequence)
		return { sequence: taken ? state.nextSequence : envelope.sequence }
	}
	private commandState(p: ProposalParticipant, credential: ActorCredential) {
		return (p.sessions ?? []).find((s) => s.id === credential.sessionId) ?? p
	}
	private snapshot(room: ProposalRoom, credential: ActorCredential) {
		const snapshot = proposalSnapshot(room, credential.participantId)
		snapshot.own.nextSequence = this.commandState(
			actor(room, credential.participantId),
			credential,
		).nextSequence
		return snapshot
	}
	private label(room: ProposalRoom) {
		return (
			(room.ideas ?? [])
				.filter((i) => i.on)
				.map((i) => i.text)
				.join(" + ") || "Anything"
		)
	}
	private accountCredential(
		roomId: string,
		participantId: string,
		account: RoomAccount,
	): ActorCredential {
		return {
			participantId,
			accountId: account.userId,
			sessionId: account.sessionId,
			token: keyed(
				this.secret,
				"account-room-session",
				JSON.stringify([roomId, participantId, account.userId, account.sessionId]),
			),
		}
	}
	private connectAccount(
		roomId: string,
		p: ProposalParticipant,
		account: RoomAccount,
		roomExpiresAt: number,
	) {
		const credential = this.accountCredential(roomId, p.id, account)
		p.memberUserId = account.userId
		const sessions = (p.sessions ?? []).filter((s) => s.expiresAt > this.now())
		const existing = sessions.find((s) => s.id === account.sessionId)
		if (existing) existing.expiresAt = roomExpiresAt
		else {
			requireRoom(
				sessions.length < 12,
				"limit_reached",
				"Too many devices for this room; sign out on another device",
				409,
			)
			sessions.push({
				id: account.sessionId,
				tokenHash: hash(credential.token),
				expiresAt: roomExpiresAt,
				nextSequence: 1,
				receipts: [],
			})
		}
		p.sessions = sessions
		return credential
	}
	/** Opening an existing membership never changes the roster. Return after Leave is explicit. */
	async resumeAccount(
		id: string,
		account: RoomAccount,
		returnAfterLeave = false,
	): Promise<GuestAdmission> {
		await this.requireAccountActive(account.userId)
		for (let attempt = 0; attempt < 8; attempt++) {
			const old = await this.get(id)
			const p = old.room.participants.find((p) => p.memberUserId === account.userId)
			requireRoom(p && !p.revoked, "not_found", "You have no place in this room", 404)
			requireRoom(p.leftAt == null || returnAfterLeave, "forbidden", "You have left this room", 403)
			const credential = this.accountCredential(id, p.id, account)
			if (
				p.leftAt == null &&
				p.sessions?.some((s) => s.id === account.sessionId && s.expiresAt > this.now() + 30_000)
			)
				return this.recoverAdmission(id, credential)
			const room = structuredClone(old.room)
			const returning = actor(room, p.id)
			this.connectAccount(id, returning, account, room.expiresAt)
			if (p.leftAt != null) {
				if (!activeRoom(room).participants.length) room.hostId = p.id
				returning.leftAt = null
				returning.leftLabel = null
				returning.epoch++
				room.rosterVersion++
				refreshServices(room)
				if (room.phase === "choosing" && this.catalog.refresh)
					room.candidates = await this.catalog.refresh(activeRoom(room))
				if (room.phase !== "decided") reconcile(room, old.room)
			}
			room.revision++
			try {
				if (!(await this.repository.compareAndSwap(old, room, true))) continue
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				continue
			}
			await this.notify(id)
			return this.recoverAdmission(id, credential)
		}
		throw new RoomError("busy", "Your room could not be restored; retry shortly", 503, true)
	}
	/** A guest upgrades in place, or relinquishes the temporary place to their existing account place. */
	async linkAccount(
		id: string,
		credential: ActorCredential,
		account: RoomAccount,
	): Promise<GuestAdmission> {
		await this.requireAccountActive(account.userId)
		for (let attempt = 0; attempt < 8; attempt++) {
			const old = await this.get(id)
			let source: ProposalParticipant
			try {
				source = this.auth(old.room, credential)
			} catch (e) {
				if (
					e instanceof RoomError &&
					["unauthorized", "forbidden"].includes(e.code) &&
					old.room.participants.some((p) => p.memberUserId === account.userId && !p.revoked)
				)
					return this.resumeAccount(id, account)
				throw e
			}
			requireRoom(
				!source.memberUserId || source.memberUserId === account.userId,
				"conflict",
				"You joined this room with another GoodWatch account",
			)
			if (source.memberUserId === account.userId) return this.resumeAccount(id, account)
			await this.accounts.remember(account.userId, {
				roomId: id,
				expiresAt: old.room.expiresAt,
			})
			const room = structuredClone(old.room)
			const canonical = room.participants.find((p) => p.memberUserId === account.userId)
			const target = canonical ?? actor(room, source.id)
			requireRoom(
				target.leftAt == null,
				"conflict",
				"Return to your existing place from History before linking this guest",
			)
			if (canonical) {
				// The established account's answers win. Never combine two people's approval evidence.
				room.participants = room.participants.filter((p) => p.id !== source.id)
				for (const idea of room.ideas ?? [])
					if (idea.authorId === source.id) idea.authorId = target.id
				if (room.hostId === source.id) room.hostId = target.id
				if (room.phase !== "decided") {
					room.proposal = null
					room.proposalVersion++
					for (const p of room.participants) {
						p.approvedProposalVersion = null
						p.agreementRevision++
						p.insAgreementRevision = p.agreementRevision
					}
				} else if (room.proposal) {
					if (room.proposal.proposerId === source.id) room.proposal.proposerId = target.id
					room.proposal.baseParticipantIds = [
						...new Set(
							room.proposal.baseParticipantIds.map((id) => (id === source.id ? target.id : id)),
						),
					]
				}
				room.rosterVersion++
			}
			if (!canonical) {
				target.epoch++
				target.tokenHash = hash(random())
			}
			const next = this.connectAccount(id, target, account, room.expiresAt)
			room.tickets = room.tickets.filter((t) => t.participantId !== source.id)
			room.memberIntents = room.memberIntents?.filter((t) => t.participantId !== source.id)
			for (const d of room.history ?? [])
				if (d.participantIds.includes(source.id) && !d.accountIds.includes(account.userId))
					d.accountIds.push(account.userId)
			refreshServices(room)
			if (canonical && room.phase === "choosing") {
				room.contextVersion++
				if (this.catalog.refresh) room.candidates = await this.catalog.refresh(activeRoom(room))
				retireIneligible(room, new Set((await this.catalog.excludedKeys?.(room)) ?? []))
				room.stream = {
					version: room.stream.version + 1,
					state: "ready",
					reason: null,
				}
			}
			if (room.phase !== "decided") reconcile(room, old.room)
			room.revision++
			try {
				if (!(await this.repository.compareAndSwap(old, room, true))) continue
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				continue
			}
			await this.notify(id)
			await roomVisit(id, source.id, this.now(), undefined, account.userId)
			return {
				...(await this.recoverAdmission(id, next)),
				...(canonical ? { replacedGuest: true } : {}),
			}
		}
		throw new RoomError("busy", "Your account could not be linked; retry shortly", 503, true)
	}
	async accountHome(account: RoomAccount): Promise<AccountHome> {
		await this.requireAccountActive(account.userId)
		const rooms: AccountHome["rooms"] = []
		for (const entry of await this.accounts.rooms(account.userId)) {
			if (entry.expiresAt <= this.now()) continue
			const stored = await this.repository.read(entry.roomId)
			const p = stored?.room.participants.find(
				(p) => p.memberUserId === account.userId && !p.revoked,
			)
			if (!stored || stored.room.expiresAt <= this.now() || !p) continue
			await this.accounts.publish(stored.room.history ?? [])
			rooms.push({
				snapshot: proposalSnapshot(stored.room, p.id),
				joinedAt: p.joinedAt ?? 0,
				archivedAt: p.archivedAt ?? null,
				leftLabel: p.leftLabel ?? null,
			})
		}
		rooms.sort(
			(a, b) =>
				b.joinedAt - a.joinedAt || b.snapshot.shared.roomId.localeCompare(a.snapshot.shared.roomId),
		)
		return { rooms, decisions: await this.accounts.history(account.userId) }
	}
	async archiveAccountRoom(id: string, account: RoomAccount, archived: boolean) {
		for (let attempt = 0; attempt < 8; attempt++) {
			const old = await this.get(id)
			const room = structuredClone(old.room)
			const p = room.participants.find((p) => p.memberUserId === account.userId && !p.revoked)
			requireRoom(p, "not_found", "You have no place in this room", 404)
			p.archivedAt = archived ? this.now() : null
			room.revision++
			try {
				if (!(await this.repository.compareAndSwap(old, room, true))) continue
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				continue
			}
			await this.notify(id)
			return
		}
		throw new RoomError("busy", "Your room list could not be updated", 503, true)
	}
	/** Returns the rooms this device stays in as a guest. */
	async logoutAccount(account: RoomAccount) {
		const kept: { roomId: string; nickname: string; expiresAt: number }[] = []
		for (const entry of await this.accounts.rooms(account.userId)) {
			if (entry.expiresAt <= this.now()) continue
			for (let attempt = 0; attempt < 8; attempt++) {
				const old = await this.repository.read(entry.roomId)
				if (!old || old.room.expiresAt <= this.now()) break
				const room = structuredClone(old.room)
				const p = room.participants.find((p) => p.memberUserId === account.userId)
				const session = p?.sessions?.find((s) => s.id === account.sessionId)
				if (!p || !session) break
				p.sessions = p.sessions!.filter((s) => s.id !== account.sessionId)
				room.tickets = room.tickets.filter((t) => t.sessionId !== account.sessionId)
				const guest = p.leftAt == null && !p.sessions.some((s) => s.expiresAt > this.now())
				if (guest) this.keepDeviceAsGuest(p, session)
				room.revision++
				try {
					if (!(await this.repository.compareAndSwap(old, room, true))) continue
				} catch (e) {
					if (!(e instanceof IndeterminateWrite)) throw e
					continue
				}
				if (guest) kept.push({ roomId: room.id, nickname: p.nickname, expiresAt: room.expiresAt })
				await this.notify(entry.roomId)
				break
			}
		}
		// Revoked after the rooms are guest places: a room read racing Log out reads the guest place, never a
		// refusal. Once revoked, replaying the old sealed sign-in cannot resume or link anything.
		await this.accounts.revokeSession(account.sessionId, account.expiresAt)
		return kept
	}
	/**
	 * Log out on the account's last device in a room: that device keeps its seat (name, votes, host role)
	 * as a guest. Only the GoodWatch link goes: the grant, prefill and seen titles. The device's room
	 * credential becomes the guest credential, so it never acts as the signed-out account again.
	 */
	private keepDeviceAsGuest(
		p: ProposalParticipant,
		session: NonNullable<ProposalParticipant["sessions"]>[number],
	) {
		p.memberUserId = null
		delete p.memberGrant
		p.member = { state: "guest", prefill: null }
		p.showSeen = false
		p.sessions = []
		p.tokenHash = session.tokenHash
		p.nextSequence = session.nextSequence
		p.receipts = session.receipts
	}
	async requireAccountActive(userId: string) {
		await requireNotDeleting(this.deletions, { kind: "account", userId })
	}
	accountDeletionTag(userId: string) {
		return keyed(this.secret, "deletion-account-tag", userId)
	}
	/** The durable deletion marker fences new admissions before the recoverable room departures begin. */
	async deleteAccount(account: RoomAccount) {
		const state = await this.deletions.schedule(
			{ kind: "account", userId: account.userId },
			this.now(),
		)
		for (const entry of await this.accounts.rooms(account.userId)) {
			await this.departForDeletion(entry.roomId, (p) => p.memberUserId === account.userId)
		}
		// End this device's sealed YepWatch session. Restoring requires a fresh GoodWatch authentication.
		await this.accounts.revokeSession(account.sessionId, account.expiresAt)
		return state
	}
	async deleteGuest(id: string, credential: ActorCredential) {
		const stored = await this.get(id)
		const p = this.auth(stored.room, credential, true)
		requireRoom(
			!p.memberUserId,
			"forbidden",
			"Use account deletion for a signed-in participant",
			403,
		)
		const state = await this.deletions.schedule(
			{ kind: "guest", roomId: id, participantId: p.id },
			this.now(),
		)
		await this.departForDeletion(id, (person) => person.id === p.id)
		return state
	}
	async restoreGuest(id: string, credential: ActorCredential) {
		const stored = await this.get(id)
		const p = this.auth(stored.room, credential, true)
		requireRoom(
			!p.memberUserId,
			"forbidden",
			"Use account restoration for a signed-in participant",
			403,
		)
		await this.deletions.restore({ kind: "guest", roomId: id, participantId: p.id }, this.now())
		for (let i = 0; i < 8; i++) {
			const old = await this.get(id)
			const room = structuredClone(old.room)
			const person = this.auth(room, credential, true)
			person.leftAt = null
			person.epoch++
			room.rosterVersion++
			room.revision++
			refreshServices(room)
			if (room.phase !== "decided") reconcile(room, old.room)
			if (!(await this.repository.compareAndSwap(old, room, true))) continue
			await this.notify(id)
			return { restored: true }
		}
		throw new RoomError("busy", "Restoration will need another attempt.", 503, true)
	}
	private async departForDeletion(id: string, matches: (p: ProposalParticipant) => boolean) {
		for (let i = 0; i < 12; i++) {
			const stored = await this.repository.read(id)
			if (!stored || stored.room.expiresAt <= this.now()) return
			const room = structuredClone(stored.room)
			const departing = room.participants.filter(matches)
			if (!departing.length) return
			for (const p of departing) {
				p.leftAt ??= this.now()
				p.epoch++
				p.sessions = []
				delete p.memberGrant
				room.tickets = room.tickets.filter((t) => t.participantId !== p.id)
				room.memberIntents = room.memberIntents?.filter((t) => t.participantId !== p.id)
			}
			const remaining = activeRoom(room).participants
			if (departing.some((p) => p.id === room.hostId) && remaining.length)
				room.hostId = remaining[0].id
			refreshServices(room)
			room.rosterVersion++
			room.revision++
			if (room.phase !== "decided") reconcile(room, stored.room)
			try {
				if (!(await this.repository.compareAndSwap(stored, room, true))) continue
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				continue
			}
			await this.notify(id)
			return
		}
		throw new RoomError("busy", "Deletion is scheduled; retry to finish leaving rooms.", 503, true)
	}
	private recordDecision(room: ProposalRoom) {
		const d = room.decision!
		const candidate = room.candidates.find((c) => c.id === d.candidateId)!
		const participants = activeRoom(room).participants
		const record = {
			id: `${room.id}:${room.generation}:${d.decidedAt}`,
			roomId: room.id,
			roomLabel: this.label(room),
			title: candidate.title,
			year: candidate.year,
			posterUrl: candidate.posterUrl,
			decidedAt: d.decidedAt,
			people: participants.map((p) => p.nickname),
			participantIds: participants.map((p) => p.id),
			accountIds: participants.flatMap((p) => (p.memberUserId ? [p.memberUserId] : [])),
		}
		room.history = [...(room.history ?? []).filter((h) => h.id !== record.id), record].slice(-128)
	}

	/** Bounded automatic repair, including after process restart; public errors contain no catalog/actor/private inputs. */
	async settle(id: string) {
		for (let i = 0; i < 3; i++) {
			const old = await this.get(id)
			if (old.room.phase !== "choosing" || old.room.agreement.state !== "checking") return
			const candidate = agreementCandidate(old.room)
			const room = structuredClone(old.room)
			if (!candidate) {
				room.agreement = { version: room.agreement.version + 1, state: "none", error: null }
				room.revision++
				try {
					if (!(await this.repository.compareAndSwap(old, room, true))) continue
				} catch (e) {
					if (!(e instanceof IndeterminateWrite)) throw e
					continue
				}
				await this.notify(id)
				return
			}
			try {
				// The final offer check reads fresh (never the deck's kept offers); "recheck" on the answer's Server-Timing.
				const evidence = await timed(
					"recheck",
					this.catalog.recheck(activeRoom(old.room), candidate),
				)
				requireRoom(
					evidence.length > 0 && evidence.every((e) => e.state === "watchable"),
					"no_intersection",
					"Current offers do not cover every screen",
				)
				const screens = new Set(activeRoom(room).participants.map((p) => p.screenId))
				requireRoom(
					!screens.has(null) &&
						evidence.length === screens.size &&
						[...screens].every((id) => evidence.some((e) => e.screenId === id)),
					"needs_context",
					"Evidence must cover every occupied screen",
				)
				continuousLive(room, this.now())
				room.decision = {
					candidateId: candidate.id,
					agreementVersion: room.agreement.version,
					decidedAt: this.now(),
					availability: evidence,
				}
				room.outcomeEmittedAt = this.now()
				room.phase = "decided"
				this.recordDecision(room)
				room.agreement.state = "none"
			} catch (e) {
				if (!(e instanceof RoomError)) return // Unknown failure leaves durable checking for background repair.
				if (e.code === "expired") return
				initializeIns(room)
				for (const p of room.participants) setIn(room, p, candidate.id, false)
				reconcile(room, old.room)
				room.agreement = {
					version: room.agreement.version,
					state: "unavailable",
					error: { code: e.code, ...(e.details ? { details: e.details } : {}) },
				}
			}
			room.revision++
			try {
				if (!(await this.repository.compareAndSwap(old, room, true))) continue
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				continue
			}
			if (room.phase === "decided") {
				emitRoundOutcome(room, "decision")
				void this.catalog.roundEnded?.(room).catch(() => {})
			}
			await this.notify(id)
			return
		}
	}
	/**
	 * A one-use realtime ticket. It is kept in the ticket store, not the room: issuing one reads the room (to
	 * authenticate) and writes nothing to it, so it never waits in the room's write lane or makes a vote wait there.
	 */
	async ticket(id: string, credential: ActorCredential): Promise<RealtimeTicket> {
		const { room } = await timed("read", this.get(id))
		const p = this.auth(room, credential)
		const ticket = random()
		const now = this.now()
		const expiresAt = Math.min(now + 30_000, room.expiresAt)
		const issued = await timed(
			"ticket",
			this.tickets.issue(
				id,
				hash(ticket),
				{
					participantId: p.id,
					epoch: p.epoch,
					expiresAt,
					...(credential.sessionId ? { sessionId: credential.sessionId } : {}),
					...(p.memberUserId ? { member: true } : {}),
				},
				L.tickets,
				now,
			),
		)
		requireRoom(issued, "limit_reached", "Too many connection tickets")
		return {
			ticket,
			expiresAt,
			websocketPath: "/api/yepwatch/v1/proposal/realtime",
		}
	}
	private attachment(room: ProposalRoom, id: string, sessionId?: string): RealtimeAttachment {
		const p = actor(room, id)
		requireRoom(p.leftAt == null, "forbidden", "You have left this room", 403)
		if (p.memberUserId)
			requireRoom(
				(p.sessions ?? []).some((s) => s.id === sessionId && s.expiresAt > this.now()),
				"forbidden",
				"Session ended",
				403,
			)
		const expiresAt = Math.min(this.now() + 60_000, room.expiresAt)
		const lease: Lease = {
			format: 3,
			...(sessionId ? { sessionId } : {}),
			roomId: room.id,
			participantId: id,
			epoch: p.epoch,
			expiresAt,
			scope: "shared:read",
		}
		return {
			roomId: room.id,
			participantId: id,
			lease: sign(this.secret, lease),
			leaseExpiresAt: expiresAt,
			roomExpiresAt: room.expiresAt,
			capabilityEpoch: p.epoch,
			scope: "shared:read",
		}
	}
	/**
	 * Consumes a ticket on WebSocket attach, outside the room's write lane: the store hands it out once, then a
	 * fresh read of the room (after the consume, so a departure or revocation committed before it is seen) decides
	 * whether its participant may still attach: same capability epoch, still in the room, and for a member place
	 * the ticket's session still on it and still signed in. A ticket issued into the room itself (before tickets
	 * moved out of it) is consumed from the room as before.
	 */
	async attach(id: string, ticket: string) {
		const digest = hash(ticket)
		const t = await this.tickets.consume(id, digest, this.now())
		if (!t) {
			// A room that is gone or expired holds no ticket; any other failure is reported as it is (retryable).
			const legacy = await this.get(id).then(
				({ room }) => room.tickets.some((x) => equal(x.hash, digest)),
				(e: unknown) => {
					if (e instanceof RoomError && ["not_found", "expired"].includes(e.code)) return false
					throw e
				},
			)
			requireRoom(legacy, "unauthorized", "Ticket expired or consumed", 401)
			return this.write(id, () => this.consumeTicket(id, ticket))
		}
		// The sign-in check runs alongside the room read. Its early answer only holds while the room as read still
		// lists the session on the account place (Log out takes it off every room before revoking it); otherwise
		// it is asked again after the read, as leaseView does.
		let session = t.sessionId ? this.accounts.sessionActive(t.sessionId) : undefined
		session?.catch(() => {}) // Its failure is reported below, after the room's own checks.
		const { room } = await this.get(id)
		const p = actor(room, t.participantId)
		requireRoom(p.epoch === t.epoch, "forbidden", "Access revoked", 403)
		if (t.member)
			requireRoom(
				(p.sessions ?? []).some((s) => s.id === t.sessionId && s.expiresAt > this.now()),
				"forbidden",
				"Session ended",
				403,
			)
		if (t.sessionId && !p.memberUserId) session = this.accounts.sessionActive(t.sessionId)
		if (session) requireRoom(await session, "forbidden", "Session ended", 403)
		return this.attachment(room, t.participantId, t.sessionId)
	}
	/** A ticket stored in the room by an earlier release: removed from the room by compare-and-swap. */
	private async consumeTicket(id: string, ticket: string) {
		for (let i = 0; i < 6; i++) {
			const old = await this.get(id)
			const room = structuredClone(old.room)
			const t = room.tickets.find((t) => equal(t.hash, hash(ticket)))
			requireRoom(t && t.expiresAt > this.now(), "unauthorized", "Ticket expired or consumed", 401)
			requireRoom(
				actor(room, t.participantId).epoch === t.epoch,
				"forbidden",
				"Access revoked",
				403,
			)
			room.tickets = room.tickets.filter((x) => x !== t)
			try {
				if (!(await this.repository.compareAndSwap(old, room, false))) continue
				const committed = (await this.get(id)).room
				requireRoom(
					actor(committed, t.participantId).epoch === t.epoch,
					"forbidden",
					"Access revoked",
					403,
				)
				if (t.sessionId)
					requireRoom(
						await this.accounts.sessionActive(t.sessionId),
						"forbidden",
						"Session ended",
						403,
					)
				return this.attachment(committed, t.participantId, t.sessionId)
			} catch (e) {
				if (!(e instanceof IndeterminateWrite)) throw e
				throw new RoomError(
					"outcome_unknown",
					"Ticket consumption uncertain; request fresh ticket",
					503,
					true,
				)
			}
		}
		throw new RoomError("busy", "Room busy; reconnect", 503, true)
	}
	async view(id: string, token: string): Promise<RealtimeViewResponse> {
		const lease = this.lease(id, token)
		requireRoom(lease, "unauthorized", "Invalid lease", 401)
		const session = lease.sessionId ? this.accounts.sessionActive(lease.sessionId) : undefined
		session?.catch(() => {}) // Its failure is reported below, after the room's own checks.
		const { room } = await this.get(id)
		const result = await this.leaseView(room, lease, session)
		if (result instanceof RoomError) throw result
		return { ...result, snapshot: proposalSnapshot(room, lease.participantId).shared }
	}
	/**
	 * The gateway's refresh of every phone on a room after a change: one read of the room (and its capacity) for all
	 * of them instead of one each, and one snapshot, which is the same for every viewer. Each lease gets what `view`
	 * would answer for it; a room that can't be read refuses every lease the same way.
	 */
	async views(id: string, tokens: string[]): Promise<RealtimeViewsResponse> {
		const leases = tokens.map((token) => this.lease(id, token))
		const sessions = new Map<string, Promise<boolean>>()
		for (const lease of leases)
			if (lease?.sessionId && !sessions.has(lease.sessionId)) {
				const active = this.accounts.sessionActive(lease.sessionId)
				active.catch(() => {})
				sessions.set(lease.sessionId, active)
			}
		const refusal = (e: unknown) => {
			const error =
				e instanceof RoomError ? e : new RoomError("busy", "Service unavailable", 503, true)
			return { error: { code: error.code, status: error.status } }
		}
		const invalid = refusal(new RoomError("unauthorized", "Invalid lease", 401))
		if (!leases.some(Boolean)) return { snapshot: null, views: leases.map(() => invalid) }
		let room: ProposalRoom
		try {
			room = (await this.get(id)).room
		} catch (e) {
			return { snapshot: null, views: leases.map((lease) => (lease ? refusal(e) : invalid)) }
		}
		const views = await Promise.all(
			leases.map(async (lease) => {
				const result = lease
					? await this.leaseView(
							room,
							lease,
							lease.sessionId ? sessions.get(lease.sessionId) : undefined,
						).catch(() => new RoomError("busy", "Service unavailable", 503, true))
					: null
				return result === null ? invalid : result instanceof RoomError ? refusal(result) : result
			}),
		)
		const viewer = leases.find((lease, i) => lease && !("error" in views[i]))
		return { snapshot: viewer ? proposalSnapshot(room, viewer.participantId).shared : null, views }
	}
	/** A realtime lease this service signed for the room, unexpired; null otherwise. */
	private lease(id: string, token: string): Lease | null {
		const lease = verify<Lease>(this.secret, token)
		return lease &&
			lease.format === 3 &&
			lease.roomId === id &&
			lease.scope === "shared:read" &&
			Number.isFinite(lease.expiresAt) &&
			lease.expiresAt > this.now()
			? lease
			: null
	}
	/**
	 * A lease's renewed attachment on the room as read, or why it is refused. `session`: whether its sign-in is still
	 * active, checked alongside the room read. That early answer only holds while the room as read still lists the
	 * session on its account participant (attachment requires it): Log out takes the session off every room before
	 * it revokes it. A participant that is a guest now may have become one by that very Log out, after the early
	 * check, so its session is checked again after the read.
	 */
	private async leaseView(
		room: ProposalRoom,
		lease: Lease,
		session?: Promise<boolean>,
	): Promise<RealtimeAttachment | RoomError> {
		try {
			if (
				lease.sessionId &&
				!room.participants.find((p) => p.id === lease.participantId)?.memberUserId
			)
				session = this.accounts.sessionActive(lease.sessionId)
			if (session) requireRoom(await session, "forbidden", "Session ended", 403)
			requireRoom(
				actor(room, lease.participantId).epoch === lease.epoch,
				"forbidden",
				"Access revoked",
				403,
			)
			return this.attachment(room, lease.participantId, lease.sessionId)
		} catch (e) {
			if (e instanceof RoomError) return e
			throw e
		}
	}
	/**
	 * Tells the gateway about a revision as soon as its compare-and-swap succeeds, with the room as committed (its
	 * shared snapshot and viewers), so the other phones get it without anything reading the room back. Not when the
	 * history changed: notify stores it on the accounts before anyone hears of it; null then (the command's answer
	 * waits for notify too). Resolves whether the gateway was told (notify publishes again if not; repair retries).
	 */
	private hintCommitted(old: ProposalRoom, room: ProposalRoom): Promise<boolean> | null {
		if (
			old.startedAt != null &&
			old.phase !== "decided" &&
			(room.phase === "decided" || room.generation !== old.generation)
		) {
			const ended = room.phase === "decided" ? room : old
			emitRoundOutcome(ended, room.phase === "decided" ? "decision" : "restart")
			void this.catalog.roundEnded?.(ended).catch(() => {})
		}
		if (JSON.stringify(room.history ?? []) !== JSON.stringify(old.history ?? [])) return null
		if (room.expiresAt <= this.now()) return Promise.resolve(true)
		return timed(
			"publish",
			this.announce(timedSync("publish", () => this.committedEvent(room))),
		).then(
			() => true,
			() => false,
		)
	}
	/**
	 * Publishes a revision hint; a committed room is followed by its plain hint, once the committed one was sent, for
	 * a gateway that only knows plain hints (rolling deploy). A gateway that took the committed room ignores it.
	 */
	private async announce(event: RoomInvalidation | RoomCommitted) {
		await this.publish(event)
		if ("snapshot" in event) await this.publish({ roomId: event.roomId, revision: event.revision })
	}
	/**
	 * The revision hint for a committed room: its shared snapshot (the same for every viewer) and who may view it, a
	 * participant at their capability epoch that a realtime view would serve (not departed; a member place with a
	 * live session; that session itself is checked by the gateway's next read). A plain hint when nobody may view it
	 * or the message would be too large.
	 */
	private committedEvent(room: ProposalRoom): RoomInvalidation | RoomCommitted {
		const now = this.now()
		const viewers = room.participants.filter(
			(p) =>
				p.leftAt == null &&
				!p.revoked &&
				(!p.memberUserId || (p.sessions ?? []).some((s) => s.expiresAt > now)),
		)
		const hint = { roomId: room.id, revision: room.revision }
		if (!viewers.length) return hint
		const event: RoomCommitted = {
			...hint,
			snapshot: proposalSnapshot(room, viewers[0].id).shared,
			viewers: viewers.map((p) => ({ participantId: p.id, capabilityEpoch: p.epoch })),
		}
		return Buffer.byteLength(revisionMessage(event)) <= REVISION_MESSAGE_MAX ? event : hint
	}
	/**
	 * Publishes a committed revision once. Returns the room it read, or null when it was handed the committed room
	 * or the read failed.
	 *
	 * `yieldToQueued` (a command's notify, which runs after it left the room's lane): when another write already waits
	 * in the lane, the revision is published but not acknowledged. Clearing pending_revision is a write too, and moves
	 * the row's sequence number: landing between the queued write's read and its compare-and-swap, it made that write
	 * (a Start right behind a friend's service pick, the next vote) fail and start over. The queued write keeps the
	 * revision pending in its own commit and its own notify acknowledges both; if it commits nothing, repair publishes
	 * the revision once more, which the gateway ignores.
	 */
	async notify(
		id: string,
		options: {
			yieldToQueued?: boolean
			committed?: ProposalRoom
			published?: Promise<boolean>
		} = {},
	): Promise<ProposalStored | null> {
		let stored: ProposalStored | null = null
		try {
			// `committed`: the room a command just stored, its revision pending by that compare-and-swap; nothing is read.
			// The acknowledgement still checks the stored pending revision (a later write may have taken it over).
			const room = options.committed ?? (stored = await this.repository.read(id))?.room
			if (room?.phase === "setup") {
				this.decks.schedule(id)
				if (this.catalog.refreshExcludedKeys) {
					this.catalog.refreshExcludedKeys(room)
					this.exclusionKeepAlive.touch(id)
				}
			}
			if (!room || (!options.committed && !stored?.pendingRevision)) return stored
			await this.accounts.publish(room.history ?? [])
			if (room.expiresAt > this.now() && !(await options.published))
				await this.announce(this.committedEvent(room))
			// After the announcement: phones never wait for the profile store to hear a decision.
			if (room.decision) await publishDecision(room)
			await this.profiles?.recordDecision(room).catch(() => {})
			if (options.yieldToQueued && this.writes.has(id)) return stored
			await this.repository.acknowledge(id, room.revision)
		} catch {
			/* commit remains durable; repair retries */
		}
		return stored
	}
	/**
	 * Server-only: a new room takes its creator's GoodWatch `country` as the host's configure would, but only while
	 * the room is still in setup, still has the country it was created with and its context is the one `expected`
	 * names (nothing chose a country or setting since). Checked on the room each compare-and-swap writes over, so a
	 * country the host picked meanwhile, or a Start, always wins; otherwise nothing is written. Takes no command
	 * sequence. True when it changed the room.
	 */
	async adoptMemberCountry(
		id: string,
		credential: ActorCredential,
		expected: { country: string; contextVersion: number },
		country: string,
	): Promise<boolean> {
		if (country === expected.country) return false
		const metadata = await this.catalog.metadata(country).catch(() => null)
		if (!metadata?.countries.some((c) => c.code === country)) return false
		const changed = await this.write(id, async () => {
			for (let i = 0; i < 6; i++) {
				const old = await this.get(id)
				const p = this.auth(old.room, credential)
				if (
					old.room.phase !== "setup" ||
					old.room.hostId !== p.id ||
					old.room.screens[0]?.country !== expected.country ||
					old.room.contextVersion !== expected.contextVersion
				)
					return false
				const command: RoomCommand = {
					type: "configure",
					expectedContextVersion: old.room.contextVersion,
					country,
				}
				const room = proposalTransition(
					old.room,
					p.id,
					{ commandId: "member-country", sequence: 0, command },
					this.now(),
				)
				if (this.catalog.refresh && watchScreensChanged(old.room, room))
					room.candidates = await this.catalog.refresh(activeRoom(room))
				retireIneligible(room, new Set((await this.catalog.excludedKeys?.(room)) ?? []))
				reconcile(room, old.room)
				try {
					if (await this.repository.compareAndSwap(old, room, true)) return true
				} catch (e) {
					// Unknown outcome: the next read shows the context moved (applied) or not (retry).
					if (!(e instanceof IndeterminateWrite)) throw e
				}
			}
			return false
		})
		if (changed) await this.notify(id)
		return changed
	}
	/** Server/operator-only revocation, never a gateway/public command. Required roster is retained. */
	async revokeParticipant(id: string, participantId: string) {
		return this.write(id, () => this.revoke(id, participantId))
	}
	private async revoke(id: string, participantId: string) {
		for (let i = 0; i < 6; i++) {
			const old = await this.get(id)
			const room = structuredClone(old.room)
			const p = actor(room, participantId)
			p.epoch++
			p.revoked = true
			p.tokenHash = hash(random())
			p.pick = { candidateId: null, revision: p.pick.revision + 1 }
			p.approvedProposalVersion = null
			p.agreementRevision++
			room.tickets = room.tickets.filter((t) => t.participantId !== p.id)
			reconcile(room, old.room)
			room.revision++
			if (await this.repository.compareAndSwap(old, room, true)) {
				await this.notify(id)
				return
			}
		}
		throw new RoomError("busy", "Revocation not committed; retry", 503, true)
	}
	async repair() {
		for (const id of await this.repository.pending(100)) {
			await this.settle(id).catch(() => {})
			await this.notify(id)
		}
	}
}

/**
 * Whether the screens the room watches on (country, services, who is on which) differ: a refresh reads nothing else.
 * A friend picking services the room already has leaves them as they were, and checking every card's offers again
 * (~1 s in production) would only hold up the command and the Start queued behind it.
 */
function watchScreensChanged(old: ProposalRoom, next: ProposalRoom) {
	const screens = (room: ProposalRoom) => {
		const active = activeRoom(room)
		return JSON.stringify([
			active.screens,
			[...new Set(active.participants.map((p) => p.screenId))].sort(),
		])
	}
	return screens(old) !== screens(next)
}
