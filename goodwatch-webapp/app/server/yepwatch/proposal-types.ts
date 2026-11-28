import type { ContinuousRoom, ContinuousParticipant } from "./continuous-types.ts"
import type { Candidate, RoomDescription } from "../../../packages/yepwatch-contracts/proposal.ts"
import type { RoomRepository, StoredRoom } from "./types.ts"
import type { AccountDecision } from "../../../packages/yepwatch-contracts/proposal.ts"
export interface ParticipantSession {
	id: string
	tokenHash: string
	expiresAt: number
	nextSequence: number
	receipts: ContinuousParticipant["receipts"]
}
/** Identity supplied only by the server after opening a verified GoodWatch session. */
export interface RoomAccount {
	userId: string
	sessionId: string
	expiresAt: number
}
export interface HistoricalDecision extends AccountDecision {
	accountIds: string[]
	participantIds: string[]
}
export interface AccountRoomIndex {
	roomId: string
	expiresAt: number
}
export interface AccountRoomsStore {
	remember(userId: string, entry: AccountRoomIndex): Promise<void>
	revokeSession(id: string, expiresAt: number): Promise<void>
	sessionActive(id: string): Promise<boolean>
	rooms(userId: string): Promise<AccountRoomIndex[]>
	/** Called only with snapshots read from a committed room head. */
	publish(decisions: HistoricalDecision[]): Promise<void>
	history(userId: string): Promise<AccountDecision[]>
}
/** Storage envelope2 is reused for existing member-read compatibility; flowVersion/table/routes distinguish protocol3. */
export interface ProposalParticipant extends ContinuousParticipant {
	/** This seat has used the explicit Matches confirmation flow. Private. */
	matchesCapable?: boolean
	/** Titles this seat is in on. A match puts every seat in on it, except the ones in `stepOuts`. */
	ins?: string[]
	/** Matches this seat stepped out of (set_in false): a later reconciliation never puts it back in. Absent when empty. */
	stepOuts?: string[]
	inRevision?: number
	insAgreementRevision?: number
	inOrder?: Record<string, number>
	favorite?: { tiebreakVersion: number; candidateId: string | null } | null
	/** Server-only device profile identity; never part of a room projection. */
	profileId?: string | null
	tasteRevision?: number

	sessions?: ParticipantSession[]
	joinedAt?: number
	archivedAt?: number | null
	leftLabel?: string | null
	serviceIds?: number[] | null
	showSeen?: boolean
	leftAt?: number | null
	votes: Record<
		string,
		{
			value: "watch" | "pass" | null
			revision: number
			activeExposureMs?: number | null
			timingSource?: "active_exposure" | "implied" | "unavailable"
		}
	>
	approvedProposalVersion: number | null
	agreementRevision: number
}
export interface ProposalRoom extends ContinuousRoom {
	confirmedIns?: string[] | null
	inVersion?: number
	tiebreak?:
		| (Omit<
				import("../../../packages/yepwatch-contracts/proposal.ts").MatchesTiebreak,
				"favorites" | "seed"
		  > & { seed: string })
		| null
	startedAt?: number | null
	firstMatchAt?: number | null
	outcomeEmittedAt?: number | null
	/** Stable dealt positions even when setup changes retire untouched cards and release seenKeys. Private. */
	dealtKeys?: string[]
	outcome?: import("./proposal-outcome.ts").CardOutcome[]
	rankerVersion?: string | null
	tasteSources?: { member: number; profile: number; none: number } | null
	history?: HistoricalDecision[]
	intent?: (RoomDescription & { rankedKeys: number[]; interpretedAt: number }) | null
	ideas?: (import("../../../packages/yepwatch-contracts/proposal.ts").RoomIdea & {
		rankedKeys: number[]
		interpretedAt: number
	})[]
	disabledServiceIds?: number[]
	interpretationCount?: number
	flowVersion: 3
	participants: ProposalParticipant[]
	candidates: (Candidate & { ideaIds?: string[] })[]
	proposalVersion: number
	proposal: {
		candidateId: string
		version: number
		previousCandidateId: string | null
		proposerId: string
		baseParticipantIds: string[]
	} | null
}
export type ProposalRepository = RoomRepository<ProposalRoom> & {
	deletionStore?: import("./proposal-deletion.ts").DeletionStore
	accountStore?: AccountRoomsStore
	/** Optional for historical encrypted demo repositories; production uses typed PK lookup. */
	rememberInvite?(hash: string, roomId: string, expiresAt: number): Promise<number | null>
	findInvite?(hash: string): Promise<string | null>
	/**
	 * Stores a prepared deck's cards ahead of Start (as records no head names yet), so Start's write is small. Best
	 * effort; Start stores whatever is missing.
	 */
	prestore?(room: ProposalRoom, candidates: ProposalRoom["candidates"]): Promise<void>
	/**
	 * Stores the records a new room's head will name, ahead of its insert (which then writes only the head), so a
	 * create can write them alongside its other writes. Rows no head names are removed with the room's other records
	 * by their expiry, as for prestore.
	 */
	storeRecords?(room: ProposalRoom): Promise<void>
	/**
	 * Ids of live rooms (expiring after `now`) whose current ideas include one still pending with a lease from
	 * before `leaseBefore`, at most `limit`, ordered by room id and after `after` (a keyset cursor; "" from the
	 * start). A search, not a typed read: callers read each room.
	 */
	stalePendingIdeas?(
		leaseBefore: number,
		now: number,
		limit: number,
		after?: string,
	): Promise<string[]>
}
export type ProposalStored = StoredRoom<ProposalRoom>
export interface ExcludedKeysOptions {
	/**
	 * Start: each member's stored seen copy (ContinuousMembers.seenStored) instead of a GoodWatch read, falling back to
	 * a fresh read when a member has no recent copy.
	 */
	stored?: boolean
	/** With `stored`: false leaves a member without a copy out instead of reading GoodWatch. */
	readMissing?: boolean
}
export interface ProposalCatalog {
	/** Private build metadata, persisted on the room's aggregate outcome, never on Candidate/wire. */
	inputRevision?(room: ProposalRoom): string
	/**
	 * Registers who hears that a room's private deck inputs (inputRevision) changed without a room write: a member's
	 * taste read landed, a profile's taste was built. The service rebuilds the room's prepared deck then.
	 */
	onInputsChanged?(listener: (roomId: string) => void): void
	ideaReadingSize?(room: ProposalRoom, keys: readonly number[]): number
	reorderTail?(room: ProposalRoom): void
	roundEnded?(room: ProposalRoom): Promise<void>
	voteCommitted?(
		room: ProposalRoom,
		participantId: string,
		candidateId: string,
		value: "watch" | "pass" | null,
		at: number,
	): Promise<void>
	metadata: import("./continuous-types.ts").ContinuousCatalog["metadata"]
	page(
		room: ProposalRoom,
		options?: { limit?: number; preview?: boolean },
	): Promise<{
		candidates: Candidate[]
		exhausted: boolean
		inputRevision?: string
		ranking?: Record<string, import("./proposal-ranker.ts").Ranked>
		tasteSources?: { member: number; profile: number; none: number }
		diagnostics?: import("./proposal-outcome.ts").DeckDiagnostics
	}>
	/** Title keys the room's linked members have seen (and don't want shown). */
	excludedKeys?(room: ProposalRoom, options?: ExcludedKeysOptions): Promise<string[]>
	/** A room in setup changed: read members' seen lists again in the background, so Start finds recent copies. */
	refreshExcludedKeys?(room: ProposalRoom): void
	refresh?(room: ProposalRoom): Promise<Candidate[]>
	recheck(room: ProposalRoom, candidate: Candidate): Promise<Candidate["availability"]>
}
