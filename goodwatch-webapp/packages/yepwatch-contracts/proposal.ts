/** Hybrid shared-proposal protocol3. Continuous contract2 stays unchanged. */
import type {
	Candidate as BaseCandidate,
	CandidateHighlights,
	CandidateKind,
	CatalogMetadata,
	CommandReceipt,
	EpisodeIdentity,
	ErrorCode,
	FailureDetails,
	GuestCredential,
	RoomConstraints,
	ScreenAvailability,
	ScreenContext,
} from "./index.ts"
export type {
	CandidateHighlights,
	CatalogMetadata,
	CommandReceipt,
	EpisodeIdentity,
	ErrorCode,
	FailureDetails,
	GuestCredential,
	RoomConstraints,
	ScreenAvailability,
	ScreenContext,
}
export const CONTRACT_VERSION = 3 as const
export const API_PREFIX = "/api/yepwatch/v1/proposal" as const
export const REVISION_CHANNEL = "yepwatch:v3:revision" as const
export const ACTIVITY_CHANNEL = "yepwatch:v3:activity" as const
export type RoomPhase = "setup" | "choosing" | "decided" | "expired"
export type VoteValue = "watch" | "pass"
export const REASON_CODES = [
	"fits_everyone",
	"close_to_your_taste",
	"fits_idea",
	"want_to_see",
	"on_service_for_everyone",
	"short_episodes",
	"well_liked",
	"popular_now",
] as const
export type ReasonCode = (typeof REASON_CODES)[number]
export interface Candidate extends BaseCandidate {
	reason?: { code: ReasonCode; text: string } | null
	/** Actual movie or canonical episode runtime only; show-average runtime is insufficient. */
	viewingDuration: { minutes: number; scope: "movie" | "episode" } | null
	/** Only real catalog values. Null/absent means unknown, never a seed or invented score. */
	backdropUrl?: string | null
	trailerUrl?: string | null
	goodwatchScore?: number | null
	genres?: string[]
	tagline?: string | null
	certification?: string | null // age rating in the room's country, e.g. "FSK 16", "PG-13"
	scores?: {
		// all 0-100 integers, like the GoodWatch MCP/website normalize them
		imdb?: number | null // 78 means IMDb 7.8
		rtCritics?: number | null // Rotten Tomatoes critics %
		rtAudience?: number | null // Rotten Tomatoes audience %
		metacritic?: number | null // Metascore
	} | null
	highlights?: { key: string; label: string }[] | null // up to 3 fingerprint highlights, `key` usable with getFingerprintMeta from @goodwatch/yepwatch-contracts/fingerprint for the website colors
	people?: { directors: string[]; cast: string[] } | null // directors or show creators (max 2), top-billed cast (max 3)
	/** GoodWatch title analysis essence tags, as on the title page Summary (max 6). */
	essence?: string[] | null
	/** GoodWatch's effect lines ("Warms you up."), strongest first (max 5). `strength` 0-10 sets the size; `color` is the print family color of the effect's lead ingredient (#rrggbb). */
	effects?: { line: string; strength: number; color: string }[] | null
	/** GoodWatch's "Not for …" line, or null when nothing a viewer might expect is weak. */
	notFor?: string | null
}
/** Read-only setup poster suggestions; never dealt or recorded as seen. */
export interface RoomPosterPreview {
	candidates: Candidate[]
}
export interface Match {
	candidateId: string
	/** Mean client-reported active exposure of every current participant’s explicit Yep; otherwise null. */
	averageYepMs: number | null
}
export interface Decision {
	candidateId: string
	proposalVersion: number
	decidedAt: number
	availability: ScreenAvailability[]
}
export interface StreamState {
	version: number
	state: "ready" | "exhausted" | "unavailable" | "capacity"
	/** No per-person cursor/completed/answer counts. Bounds are not a full-catalog guarantee. */
	reason: "catalog_end" | "catalog_incomplete" | "room_capacity" | "awaiting_answers" | null
}
export interface RoomDescription {
	prompt: string
	attributes: {
		text: string
		kind: "attribute" | "excluded" | "want" | "avoid" | "phrase"
		key?: string
	}[]
}
export interface RoomIdea {
	id: string
	text: string
	authorId: string
	on: boolean
	attributes: RoomDescription["attributes"]
}
/**
 * The one attribute of an idea whose search is still running: create, add_idea and edit_idea answer before
 * GoodWatch has interpreted the idea. Installed apps read an idea without attributes as "mood matching is
 * unavailable", so a pending idea never looks empty; the attributes arrive (or the list empties if search
 * failed) with a later revision. It fits every strict idea schema already shipped.
 */
export const PENDING_IDEA_ATTRIBUTE = {
	text: "Matching the mood",
	kind: "phrase",
	key: "yepwatch:pending",
} as const
export const ideaPending = (idea: Pick<RoomIdea, "attributes">) =>
	idea.attributes.length === 1 && idea.attributes[0].key === PENDING_IDEA_ATTRIBUTE.key
export interface MatchesTiebreak {
	version: number
	candidateIds: string[]
	/** Installed apps' favorites round; always zero since the dice settles the tiebreak as it opens. */
	favorites: { candidateId: string; count: number }[]
	/** Revealed with the outcome. */
	seed?: string
	outcome: { candidateId: string; spun: boolean; among: string[] } | null
}
export interface SharedRoomSnapshot {
	/** Capability matchesIn: every current match in match order, including zero counts. */
	ins?: { candidateId: string; count: number }[]
	inVersion?: number
	tiebreak?: MatchesTiebreak | null
	ideas: RoomIdea[]
	disabledServiceIds: number[]
	contractVersion: 3
	roomId: string
	revision: number
	phase: RoomPhase
	expiresAt: number
	hostParticipantId: string
	rosterVersion: number
	contextVersion: number
	generation: number
	participants: {
		participantId: string
		nickname: string
		serviceIds: number[] | null
		screenId: string | null
		ready: boolean
		/** Opt-in count of non-null votes on current shared candidates; no answer identities. */
		answered?: number
		dropped?: boolean
	}[]
	screens: ScreenContext[]
	constraints: RoomConstraints
	candidates: Candidate[]
	stream: StreamState
	/** Every current required participant counts, including away/disconnected. */
	matches: Match[]
	/** Monotonic even when a proposal is invalidated/cleared. */
	proposalVersion: number
	proposal: {
		candidateId: string
		version: number
		previousCandidateId: string | null
		agreeCount: number
		requiredCount: number
		averageYepMs: number | null
	} | null
	agreement: {
		version: number
		state: "none" | "checking" | "unavailable"
		error: { code: ErrorCode; details?: FailureDetails } | null
	}
	decision: Decision | null
}
export interface OwnPrivateSnapshot {
	ins?: { candidateIds: string[]; revision: number }
	favorite?: { tiebreakVersion: number; candidateId: string | null } | null
	showSeen: boolean
	left?: boolean
	participantId: string
	nextSequence: number
	canHost: boolean
	/** Retained candidates ordered by this actor's last successful vote mutation,
	 * oldest first. Null (undo) entries retain their mutation position. Exact
	 * command replay does not reorder; retirement removes entries; generation
	 * reset clears them. For immediate Undo, take the last non-null entry still
	 * present in shared.candidates from this same authoritative snapshot. */
	votes: {
		candidateId: string
		value: VoteValue | null
		revision: number
		activeExposureMs: number | null
		timingSource: "active_exposure" | "implied" | "unavailable"
	}[]
	agreement: {
		proposalVersion: number
		agreed: boolean
		revision: number
		isProposer: boolean
	}
	/** First unanswered retained candidate, not a public activity field. UI retains exact focus while inspecting matches. */
	nextCandidateId: string | null
	member: {
		state: "guest" | "linked" | "unavailable"
		prefill: MemberPrefill | null
	}
}
export interface RoomSnapshot {
	shared: SharedRoomSnapshot
	own: OwnPrivateSnapshot
}
/** The room read's answer to `?known=<shared revision>` while the room is still at that revision: the own part only. */
export interface OwnRead {
	own: OwnPrivateSnapshot
	sharedRevision: number
}
export interface MemberPrefill {
	country: string | null
	serviceIds: number[]
	savedProgressAvailable: boolean
}
export interface GuestAdmissionRequest {
	contractVersion: 3
	commandId: string
	admissionSecret: string
	nickname: string
}
/**
 * The first setup a new room starts with, carried by the create request so the room page needs one
 * round trip. The server applies what it can before the room is first stored and leaves the rest
 * unapplied (the client's configure/add_idea commands repair it). Servers before this field refuse
 * the request with 400 invalid_request; clients then send it again without `setup`.
 */
export interface RoomSetupRequest {
	/** The room country when the creator's GoodWatch sign-in has none: the device's region, else US. */
	country: string
	/** The first idea (mood), 2-200 characters after trimming. */
	idea?: string
}
export interface CreateRoomRequest extends GuestAdmissionRequest {
	setup?: RoomSetupRequest
}
export interface JoinRoomRequest extends GuestAdmissionRequest {
	inviteCode: string
	screenId?: string
}
export interface GuestAdmission {
	replacedGuest?: boolean
	recovered?: boolean
	credential: GuestCredential
	invite: { code: string; path: string }
	snapshot: RoomSnapshot
}
export interface CommandEnvelope<T extends RoomCommand = RoomCommand> {
	commandId: string
	sequence: number
	command: T
}
export type RoomCommand =
	| {
			type: "set_in"
			generation: number
			candidateId: string
			in: boolean
			expectedOwnInRevision: number
	  }
	| { type: "confirm_in"; generation: number; inVersion: number }
	| {
			type: "pick_favorite"
			generation: number
			tiebreakVersion: number
			candidateId: string | null
	  }
	| { type: "leave" }
	| {
			type: "configure"
			expectedContextVersion: number
			country?: string
			constraints?: RoomConstraints
	  }
	/** One idea per author; a second one is refused with limit_reached ("One idea each. Edit yours to change it."). */
	| { type: "add_idea"; text: string }
	/** Replaces your idea in place and switches it on; consumes one of the room's 24 interpretations. */
	| { type: "edit_idea"; ideaId: string; text: string }
	| { type: "remove_idea"; ideaId: string }
	| { type: "set_idea"; ideaId: string; on: boolean }
	/** `country`: the catalog the services came from, when it isn't the room's (a friend in another country). The room's country stays. */
	| { type: "set_services"; serviceIds: number[]; country?: string }
	| { type: "set_service_enabled"; serviceIds: number[]; enabled: boolean }
	| { type: "rename"; nickname: string }
	| { type: "set_show_seen"; show: boolean }
	| {
			type: "setup"
			expectedContextVersion: number
			screens: ScreenContext[]
			constraints: RoomConstraints
			screenId: string | null
	  }
	| { type: "assign_screen"; expectedContextVersion: number; screenId: string }
	| { type: "ready"; expectedContextVersion: number; ready: boolean }
	| {
			type: "start"
			/** The round (shared.generation) the host saw. With it, friends' unrelated changes (roster,
			 * settings) never fail Start; without it (installed bundles) the version fences stay strict. */
			expectedGeneration?: number
			expectedRosterVersion: number
			expectedContextVersion: number
			hostReady?: boolean
	  }
	| {
			type: "vote"
			generation: number
			candidateId: string
			expectedVoteRevision: number
			value: VoteValue | null
			/** Explicit vote only: integer0..1200000ms foreground voting-card exposure. Missing/overflow stays unavailable. */
			activeExposureMs?: number | null
	  }
	| {
			type: "propose"
			generation: number
			expectedRosterVersion: number
			expectedProposalVersion: number
			candidateId: string
	  }
	| {
			type: "agree"
			generation: number
			expectedRosterVersion: number
			expectedProposalVersion: number
			candidateId: string
			expectedOwnAgreementRevision: number
			agreed: boolean
	  }
	| { type: "refill"; generation: number; expectedStreamVersion: number }
	| {
			type: "retry_agreement"
			generation: number
			expectedAgreementVersion: number
			expectedProposalVersion: number
	  }
	/** `expectedGeneration`: the round the host saw. With it, only a changed round fails Start again (a delayed
	 * second press never clears the next round); without it (installed bundles) the revision fence stays strict. */
	| { type: "restart"; expectedRevision: number; expectedGeneration?: number }
	| { type: "resume_voting"; expectedRevision: number }
export interface CommandResult {
	receipt: CommandReceipt
	snapshot: RoomSnapshot
}
export interface ApiError {
	error: {
		code: ErrorCode
		message: string
		retryable: boolean
		details?: FailureDetails
	}
	snapshot?: RoomSnapshot
}
export interface RealtimeTicket {
	ticket: string
	expiresAt: number
	websocketPath: string
}
export interface RealtimeAttachRequest {
	ticket: string
	roomId: string
}
export interface RealtimeAttachment {
	roomId: string
	participantId: string
	lease: string
	leaseExpiresAt: number
	roomExpiresAt: number
	capabilityEpoch: number
	scope: "shared:read"
}
export interface RealtimeViewRequest {
	roomId: string
	lease: string
}
export interface RealtimeViewResponse extends RealtimeAttachment {
	snapshot: SharedRoomSnapshot
}
/** Every lease the gateway holds on one room, answered from one read of it (at most REALTIME_VIEWS_MAX leases). */
export interface RealtimeViewsRequest {
	roomId: string
	leases: string[]
}
/** Per lease, in request order: its renewed attachment, or why it was refused (the status `realtimeView` answers with). */
export type RealtimeLeaseView = RealtimeAttachment | { error: { code: string; status: number } }
/** The shared snapshot is the same for every viewer; null when no lease was granted. */
export interface RealtimeViewsResponse {
	snapshot: SharedRoomSnapshot | null
	views: RealtimeLeaseView[]
}
export const REALTIME_VIEWS_MAX = 24
export type ActivityView = "voting" | "matches" | "trailer" | "away"
export type ActivityGesture = "reach" | "handle" | "release"
export type MatchInspection =
	| { kind: "poster"; candidateId: string }
	| { kind: "lens" }
	| { kind: "dice" }
export interface ActivityPointer {
	x: number
	y: number
	pressed: boolean
	kind: "mouse" | "touch"
}
/** Public celebration of the confirmed decision; ephemeral, never a vote or agreement. */
export interface DecisionCheer {
	kind: "tap" | "hold" | "release"
	generation: number
	/** One random composition seed per press/hold; renewals retain it. */
	seed: number
}
export interface ClientActivity {
	type: "activity"
	sessionId: string
	sequence: number
	view: ActivityView
	gesture?: ActivityGesture
	beat?: "answer"
	/** Matches view only; poster must name an actual current shared match. Inspection never changes proposal/agreement. */
	inspection?: MatchInspection
	/** Normalized poster surface, no card/title/answer. Null removes the pointer. Never heartbeat-replayed. */
	pointer?: ActivityPointer | null
	/** Matches view only, current decided generation. Hold evidence expires with pulseTtlMs. */
	cheer?: DecisionCheer
}
export interface ServerActivity extends ClientActivity {
	roomId: string
	participantId: string
	serverTime: number
	expiresAt: number
}
/** Ephemeral only: view expires at6s; gestures/beats at serverTime+1500ms. Reject unknown fields. */
export const ACTIVITY_LIMITS = {
	viewTtlMs: 6000,
	pulseTtlMs: 1500,
	renewalMs: 3000,
	framesPerSecond: 4,
	burst: 8,
} as const
export type ClientRealtimeFrame =
	| {
			type: "authenticate"
			ticket: string
			roomId: string
			lastRevision: number | null
			pointers?: true
			roomDetails?: true
			candidateReasons?: true
			matchesIn?: true
			answeredCounts?: true
			cheers?: true
	  }
	| { type: "ping" }
	| ClientActivity
export type ServerRealtimeFrame =
	| { type: "room.snapshot" | "room.updated"; snapshot: SharedRoomSnapshot }
	| {
			type: "activity.session"
			roomId: string
			sessionId: string
			serverTime: number
	  }
	| ServerActivity
	| { type: "resync_required"; roomId: string }
	| { type: "restarting" | "degraded"; retryAfterMs: number }
	| { type: "error"; code: ErrorCode }
	| { type: "pong" }
export interface RoomInvalidation {
	roomId: string
	revision: number
}
/**
 * A revision hint on REVISION_CHANNEL that also carries the room as committed: the shared snapshot (the same for
 * every viewer) and who may view it, by participant and capability epoch (not departed; a member place with a
 * live session). The gateway hands it straight to those phones instead of reading the room back through
 * realtimeViews; any other phone (a participant missing here, a newly attached or degraded phone, a lease close to
 * expiry) is refreshed through realtimeViews as for a plain hint. A room whose message would exceed
 * REVISION_MESSAGE_MAX bytes publishes a plain hint.
 */
export interface RoomCommitted extends RoomInvalidation {
	snapshot: SharedRoomSnapshot
	viewers: { participantId: string; capabilityEpoch: number }[]
}
export const REVISION_MESSAGE_MAX = 512 * 1024
export interface MemberStartRequest {
	roomId: string
	returnTo: string
	client: "browser" | "native"
	codeChallenge?: string
}
export interface MemberStartResponse {
	authorizeUrl: string
	expiresAt: number
	state: string
}
export interface MemberExchangeRequest {
	roomId: string
	state: string
	code: string
	codeVerifier: string
}
export interface MemberProgressResponse {
	source: "goodwatch"
	shows: { showId: number; nextEpisode: EpisodeIdentity | null }[]
	limitReached: boolean
}
export interface MemberStatusResponse {
	state: "guest" | "linked" | "unavailable"
	prefill: MemberPrefill | null
}
/** GoodWatch sign-in for this device, not bound to a room. Rooms you open, create or join link to it. */
export interface AccountStartRequest {
	/** Browser: an exact page of the approved app origin to come back to. Native: the app's fixed return link. */
	returnTo: string
	client: "browser" | "native"
	/** Native only: S256 challenge of the app's verifier. */
	codeChallenge?: string
}
export interface AccountExchangeRequest {
	state: string
	code: string
	codeVerifier: string
}
export interface AccountStatus {
	state: "member" | "guest"
	displayName: string | null
	/** Still signed in, but GoodWatch could not renew the session just now (busy or unreachable); it is kept and tried again. */
	unavailable?: boolean
	/** Native only: the sealed device session, returned when it was created or renewed. */
	session?: string
}
export interface AccountDecision {
	id: string
	roomId: string
	roomLabel: string
	title: string
	year: number | null
	posterUrl: string | null
	decidedAt: number
	people: string[]
}
export interface AccountHome {
	rooms: {
		snapshot: RoomSnapshot
		joinedAt: number
		archivedAt: number | null
		leftLabel: string | null
	}[]
	decisions: AccountDecision[]
}
/** Native apps send their sealed device session in this header; browsers use an HttpOnly cookie. */
export const MEMBER_SESSION_HEADER = "x-yepwatch-member"

const room = (id: string) => `${API_PREFIX}/rooms/${encodeURIComponent(id)}`
export interface InvitePreview {
	roomId: string
	hostName: string | null
	ideas: { text: string }[]
	kinds: CandidateKind[]
	phase: "setup" | "choosing" | "decided"
	people: number
}
export interface RoomPromptPreview {
	prompt: string
	attributes: RoomDescription["attributes"]
}
export const paths = {
	profile: `${API_PREFIX}/profile`,
	profileAnswers: `${API_PREFIX}/profile/answers`,
	profileTasteDeck: `${API_PREFIX}/profile/taste-deck`,
	rooms: `${API_PREFIX}/rooms`,
	metadata: `${API_PREFIX}/catalog/metadata`,
	resolveInvite: `${API_PREFIX}/guest/resolve-invite`,
	invitePreview: `${API_PREFIX}/invites/preview`,
	memberStart: `${API_PREFIX}/member/start`,
	memberCallback: `${API_PREFIX}/member/callback`,
	memberExchange: `${API_PREFIX}/member/exchange`,
	account: `${API_PREFIX}/account`,
	accountStart: `${API_PREFIX}/account/start`,
	accountExchange: `${API_PREFIX}/account/exchange`,
	accountLogout: `${API_PREFIX}/account/logout`,
	accountHome: `${API_PREFIX}/account/home`,
	resume: (id: string) => `${room(id)}/resume`,
	archive: (id: string) => `${room(id)}/archive`,
	realtime: `${API_PREFIX}/realtime`,
	realtimeAttach: `${API_PREFIX}/realtime/internal/attach`,
	realtimeView: `${API_PREFIX}/realtime/internal/view`,
	realtimeViews: `${API_PREFIX}/realtime/internal/views`,
	snapshot: (id: string) => room(id),
	join: (id: string) => `${room(id)}/join`,
	/** GET: poster preview. POST on the same path retains draft interpretation. */
	roomPreview: (id: string) => `${room(id)}/preview`,
	preview: (id: string) => `${room(id)}/preview`,
	commands: (id: string) => `${room(id)}/commands`,
	realtimeTicket: (id: string) => `${room(id)}/realtime-ticket`,
	memberStatus: (id: string) => `${room(id)}/member`,
	memberProgress: (id: string) => `${room(id)}/member/progress`,
	memberLink: (id: string) => `${room(id)}/member/link`,
} as const

/** Per-candidate accumulated foreground exposure; client measurement is self-reported, not verified human deliberation. */
export const EXPOSURE_LIMITS = { maxActiveMs: 1200000 } as const

/** Device secret: 32 random bytes encoded as unpadded base64url, sent only over HTTPS. */
export const PROFILE_HEADER = "x-yepwatch-profile"
export type TasteAnswer = "loved" | "not_for_me" | "unseen"
export interface ProfileAnswerItem {
	key: number
	answer: TasteAnswer | "did_not_watch" | null
	/** Client event time in milliseconds. Preserve it on retries. */
	at: number
	source?: "taste" | "followup"
	/** Required for followup, identifies the specific decision (also on undo). */
	decidedAt?: number
}
export interface ProfileAnswersRequest {
	revision: number
	items: ProfileAnswerItem[]
}
export interface TasteCard {
	key: number
	title: string
	year: number | null
	posterUrl: string | null
	mediaType: "movie" | "tv"
	overview: string | null
	runtimeMinutes: number | null
}
export interface ProfileSummary {
	answered: number
	loved: number
	notForMe: number
	unseen: number
	revision: number
	followups: (TasteCard & { decidedAt: number })[]
}
export interface ProfileAnswersResponse {
	revision: number
	answered: number
}
export interface TasteDeckResponse {
	cards: TasteCard[]
}
