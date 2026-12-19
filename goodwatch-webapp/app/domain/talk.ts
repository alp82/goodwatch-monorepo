// Talk: reviews and comments in one stream per title (docs/implementation/community-talk/README.md). The rules here
// are pure: lengths, the code steps of the write-time check, how Jev's answers become an outcome, reactions, who sees
// what, and the sorts. The server modules in server/talk read and write; they decide nothing these don't.

export type PostKind = "comment" | "reply" | "review"
export type MediaType = "movie" | "show"
export type Spoiler = "none" | "author" | "check" | "staff"
/** Pending and private are imported comments (Q96): waiting for their member's Publish, or kept to themselves. */
export type PostState = "pending" | "private" | "live" | "held" | "hidden"
export type ReviewState = "pending" | "private" | "live" | "held" | "hidden"
export type Sort = "best" | "newest" | "following"
export type Audience = "everyone" | "following" | "off"

// Keep Talk on the show as a whole while the season and episode picker is off.
export const SHOW_TALK_EPISODE_PICKER = false

// ---------- Lengths and limits (spec, Defaults and Spam limits) ----------

export const MIN_WORDS = 5
export const MAX_CHARS: Record<PostKind, number> = { comment: 1000, reply: 500, review: 2000 }
export const PREVIEW_SIZE = 5
export const PAGE_SIZE = 20
export const REPLIES_SHOWN = 2
export const POSTING_BLOCK_DAYS = 7

export const LIMITS = {
	comment: [
		{ limit: 10, seconds: 3600 },
		{ limit: 30, seconds: 86400 },
	],
	reply: [
		{ limit: 30, seconds: 3600 },
		{ limit: 100, seconds: 86400 },
	],
	review: [{ limit: 20, seconds: 86400 }],
	reaction: [{ limit: 120, seconds: 3600 }],
	report: [{ limit: 20, seconds: 86400 }],
	hide: [{ limit: 200, seconds: 86400 }],
	/** Publish answers to imported reviews and comments, one batch each: up to 10 000 items a day. */
	publish: [{ limit: 400, seconds: 86400 }],
} as const

/**
 * Imported reviews and comments one Publish request takes: each runs the check (Jev, up to 1.5 s), so a batch ends
 * well inside the proxy's timeout. The browser sends a long Publish all as batches in turn.
 */
export const PUBLISH_BATCH = 25

// ---------- Target keys ----------

export type Target =
	| { kind: "review"; userId: string; mediaType: MediaType; tmdbId: number }
	| { kind: "post"; id: string }

export const reviewTarget = (userId: string, mediaType: MediaType, tmdbId: number) =>
	`review:${userId}:${mediaType}:${tmdbId}`
export const postTarget = (id: string) => `post:${id}`

export function parseTarget(key: unknown): Target | null {
	if (typeof key !== "string" || key.length > 200) return null
	const post = /^post:([0-9A-HJKMNP-TV-Z]{26})$/.exec(key)
	if (post) return { kind: "post", id: post[1] }
	const review = /^review:([\w-]{1,64}):(movie|show):(\d{1,10})$/.exec(key)
	if (review)
		return {
			kind: "review",
			userId: review[1],
			mediaType: review[2] as MediaType,
			tmdbId: Number(review[3]),
		}
	return null
}

// ---------- ULIDs: ids that sort by time ----------

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
export function ulid(now = Date.now(), random: (n: number) => Uint8Array = randomBytes) {
	let time = ""
	for (let n = now, i = 0; i < 10; i++, n = Math.floor(n / 32)) time = CROCKFORD[n % 32] + time
	return time + [...random(16)].map((b) => CROCKFORD[b % 32]).join("")
}
function randomBytes(n: number) {
	return crypto.getRandomValues(new Uint8Array(n))
}

// ---------- Words ----------

// Intl.Segmenter is newer than the compile target's lib; every runtime that loads the site has it.
type Segments = Iterable<{ segment: string; isWordLike?: boolean }>
const Segmenter = (
	globalThis.Intl as unknown as {
		Segmenter?: new (
			locale?: string,
			options?: { granularity: "word" | "grapheme" },
		) => { segment(text: string): Segments }
	}
).Segmenter
const words = Segmenter ? new Segmenter(undefined, { granularity: "word" }) : null

/** Words in any language: Intl's word breaks, so Japanese or Chinese count words too, not characters. */
export function countWords(text: string) {
	if (!words) return text.trim().split(/\s+/).filter(Boolean).length
	let n = 0
	for (const part of words.segment(text)) if (part.isWordLike) n++
	return n
}

/** The same words twice, ignoring case, spacing and punctuation: the repeats rule (check step 3). */
export function sameText(text: string) {
	return text
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[\p{P}\p{S}\s]+/gu, " ")
		.trim()
}

// ---------- The check: steps in code (spec, section 5) ----------

export type Refusal = "short" | "long" | "link" | "repeat" | "dig"

const LINK =
	/(?:https?:\/\/|www\.)\S|\b[a-z0-9][a-z0-9-]{0,62}\.(?:com|net|org|io|co|tv|ly|me|app|gg|xyz|info|biz|link|site|online|shop|store|club|top|live|stream|watch|to|cc|ru|de|uk|us|be|fm|vip)\b(?:\/\S*)?|\bpromo\s*codes?\b|\bdiscount\s*codes?\b|\bfollow\s+me\b|\bcheck\s+out\s+my\b|\bsubscribe\s+to\s+my\b|\bdm\s+me\b|\bt\.me\//i

export function hasLink(text: string) {
	return LINK.test(text)
}

/** Over 60% capitals among cased letters, "!!!", or one character six times in a row. Scripts without case skip it. */
export function isShouting(text: string) {
	if (/!{3,}/.test(text) || /(.)\1{5,}/u.test(text)) return true
	let upper = 0
	let cased = 0
	for (const ch of text) {
		const lower = ch.toLowerCase()
		const up = ch.toUpperCase()
		if (lower === up) continue
		cased++
		if (ch === up) upper++
	}
	return cased >= 8 && upper / cased > 0.6
}

export type CodeStep =
	| { ok: false; reason: Refusal; more?: number }
	| { ok: true; shouting: boolean; words: number }

/** Steps 1, 2 and 6 of the check: length, links, shouting. Repeats need the store, the rest need Jev. */
export function codeSteps(
	text: string,
	kind: PostKind,
	mode: "save" | "publish" = "save",
): CodeStep {
	const trimmed = text.trim()
	const n = countWords(trimmed)
	const minimum = kind === "review" && mode === "save" ? 1 : MIN_WORDS
	if (!trimmed || (kind !== "reply" && n < minimum))
		return { ok: false, reason: "short", more: kind === "reply" ? 1 : minimum - n }
	if ([...trimmed].length > MAX_CHARS[kind]) return { ok: false, reason: "long" }
	if (hasLink(trimmed)) return { ok: false, reason: "link" }
	return { ok: true, shouting: isShouting(trimmed), words: n }
}

// ---------- The check: Jev's answers to an outcome ----------

/** Noul thresholds. Above reads as yes; shouting uses the stricter dig threshold (the second check). */
export const THRESHOLDS = {
	dig: 0.7,
	digWhenShouting: 0.45,
	spam: 0.7,
	spoiler: 0.6,
} as const

export type Answers = { dig: number; spoiler: number; spam: number }

export type Outcome =
	| { kind: "refused"; reason: Refusal }
	| { kind: "held"; why: "spam" | "shouting" | "check" }
	| { kind: "live"; spoiler: boolean }

/** The truth table of section 5. A review is never held for shouting. `null` answers mean the check didn't answer. */
export function decide(answers: Answers | null, shouting: boolean, kind: PostKind): Outcome {
	if (!answers) return { kind: "held", why: "check" }
	const loud = shouting && kind !== "review"
	if (answers.dig > (loud ? THRESHOLDS.digWhenShouting : THRESHOLDS.dig))
		return { kind: "refused", reason: "dig" }
	if (answers.spam > THRESHOLDS.spam) return { kind: "held", why: "spam" }
	if (loud) return { kind: "held", why: "shouting" }
	return { kind: "live", spoiler: answers.spoiler > THRESHOLDS.spoiler }
}

/** How long a shouting post stays with its author before it goes live. */
export const SHOUT_HOLD_MS = 5000

export const REFUSAL_COPY: Record<Refusal, (kind: PostKind, more?: number) => string> = {
	short: (kind, more = 1) =>
		kind === "reply" ? "Write a reply first." : `${more} more ${more === 1 ? "word" : "words"}`,
	long: (kind) =>
		`${kind === "review" ? "Not saved" : "Not posted"}: ${kind === "review" ? "reviews" : kind === "reply" ? "replies" : "comments"} can be up to ${MAX_CHARS[kind].toLocaleString("en-US")} characters.`,
	link: (kind) =>
		kind === "review"
			? "Not saved: links and ads can't go in reviews. Take the link out and save again."
			: "Not posted: links and ads can't go in comments. Take the link out and post again.",
	repeat: () => "You've already posted this.",
	dig: (kind) =>
		`${kind === "review" ? "Not saved" : "Not posted"}: this reads like a dig at a person. Say what you think of the ${kind === "review" ? "title" : "show"} instead.`,
}

export const HELD_COPY = {
	spam: "Posted, but only you see it while a second check looks at it.",
	shouting: "Posted, but only you see it for a few seconds while a second check looks at it.",
	check: "Only you can see this until a check finishes.",
} as const
export const COVERED_BY_CHECK = "Posted under a spoiler cover: it seems to tell what happens."

/** Imported words over Talk's limit stay whole with their member and can't publish until shortened (section 12). */
export const tooLongToPublish = (text: string, kind: "review" | "comment") =>
	[...text.trim()].length > MAX_CHARS[kind]
export const TOO_LONG_COPY = (kind: "review" | "comment") =>
	`This ${kind} is longer than Talk's ${MAX_CHARS[kind].toLocaleString("en-US")} characters. It stays private until you shorten it.`

// ---------- Reactions ----------

// The `v` flag is newer than the compile target; every runtime that loads the site has it.
const ONE_EMOJI = new RegExp("^\\p{RGI_Emoji}$", "v")
const graphemes = Segmenter ? new Segmenter(undefined, { granularity: "grapheme" }) : null
const TONE = /[\u{1F3FB}-\u{1F3FF}]/gu

/** Exactly one RGI emoji grapheme, skin tone kept. */
export function isOneEmoji(value: unknown): value is string {
	if (typeof value !== "string" || !value || value.length > 32 || !graphemes) return false
	const parts = [...graphemes.segment(value)]
	return parts.length === 1 && ONE_EMOJI.test(value)
}

const bare = (emoji: string) => emoji.replace(TONE, "").replace(/️/g, "")

/** Refused like a dig in text (spec, Defaults: Refused reactions). */
export const REFUSED_REACTIONS = ["🖕"]
export const isRefusedReaction = (emoji: string) =>
	REFUSED_REACTIONS.some((r) => bare(r) === bare(emoji))

/** Which reactions count as Helpful for the board and the conversation badges (#827). Never shown to members. */
export const HELPFUL_REACTIONS = ["👍", "❤️"]
export const isHelpful = (emoji: string) => HELPFUL_REACTIONS.some((h) => bare(h) === bare(emoji))

// ---------- First review chips (badges spec, First review chip; #826) ----------

/** "first": the title's first review. "new": the member's own first review, which invites a Warm welcome. */
export type FirstChip = "first" | "new"

/** A talk_first_review row: claimed once, when a review first went live, and never moved. */
export interface FirstClaim {
	scope: "title" | "member"
	subject: string
	user_id: string
	media_type: MediaType
	tmdb_id: number
	published_at: number
	ended_at: number | null
}

export const firstSubject = (mediaType: MediaType, tmdbId: number) => `${mediaType}:${tmdbId}`

/**
 * The chips a review carries: a claim that names this member, this title and this very publication, and hasn't
 * ended. A deleted review ends its claim, so a later review (even the same member's) never picks the chip up.
 */
export function firstReviewChips(
	review: { userId: string; mediaType: MediaType; tmdbId: number; publishedAt: number | null },
	claims: FirstClaim[],
): FirstChip[] {
	const holds = (scope: FirstClaim["scope"]) =>
		claims.some(
			(c) =>
				c.scope === scope &&
				c.ended_at == null &&
				c.user_id === review.userId &&
				c.media_type === review.mediaType &&
				c.tmdb_id === review.tmdbId &&
				review.publishedAt != null &&
				Number(c.published_at) === Number(review.publishedAt),
		)
	return [
		...(holds("title") ? ["first" as const] : []),
		...(holds("member") ? ["new" as const] : []),
	]
}

/** The starting Recently used row before a member has picked anything. */
export const STARTING_REACTIONS = ["👍", "❤️", "😂", "🤔"]

// ---------- Who sees what (section 3) ----------

export interface Viewable {
	userId: string
	state: PostState | ReviewState
	deleted: boolean
	hiddenByStaff?: boolean
}

export type Seen = "show" | "deleted" | "drop"

export interface Reader {
	id: string | null
	hiddenFrom: Set<string>
	hiddenForMe: Set<string>
}

/** Visibility before spoiler covers are applied. */
export function seenBy(
	post: Viewable & { target: string },
	reader: Reader,
	hasLiveReplies = false,
): Seen {
	const own = reader.id !== null && reader.id === post.userId
	if (post.deleted) return hasLiveReplies ? "deleted" : "drop"
	if (reader.id && reader.hiddenFrom.has(post.userId)) return "drop"
	if (post.state === "hidden") return own ? "show" : "drop"
	if (post.state === "held" || post.state === "pending" || post.state === "private")
		return own ? "show" : "drop"
	if (reader.hiddenForMe.has(post.target)) return "drop"
	return "show"
}

/** Only a share list has a comment audience. */
export function listCommentAllowed(
	audience: Audience,
	authorFollowsReplier: boolean,
	own: boolean,
) {
	if (own) return true
	if (audience === "off") return false
	if (audience === "following") return authorFollowsReplier
	return true
}

export const parseAudience = (value: unknown): Audience =>
	value === "following" || value === "off" ? value : "everyone"

// ---------- Covers (section 4) ----------

export type Watched = { title: boolean; episodes: Set<number> }

/** Whether a post's words are covered for this reader. Episode discussions are gated as a whole, separately. */
export function covered(
	post: { userId: string; spoiler: Spoiler; listId?: string | null },
	readerId: string | null,
	watchedTitle: boolean,
) {
	if (post.spoiler === "none") return false
	if (readerId && readerId === post.userId) return false
	if (post.listId) return true
	return !watchedTitle
}

// ---------- Sorts (section 7) ----------

export interface Sortable {
	userId: string
	kind: PostKind
	at: number
	reactors: number
}

export function sortPosts<T extends Sortable>(
	posts: T[],
	sort: Sort,
	me: string | null,
	following: Set<string>,
): T[] {
	const kept =
		sort === "following" ? posts.filter((p) => following.has(p.userId) || p.userId === me) : posts
	const rank = (p: T) => (p.userId === me ? 0 : 1)
	return [...kept].sort((a, b) => {
		if (rank(a) !== rank(b)) return rank(a) - rank(b)
		if (sort === "best") {
			const fa = following.has(a.userId) ? 0 : 1
			const fb = following.has(b.userId) ? 0 : 1
			if (fa !== fb) return fa - fb
			if (a.reactors !== b.reactors) return b.reactors - a.reactors
			const ra = a.kind === "review" ? 0 : 1
			const rb = b.kind === "review" ? 0 : 1
			if (ra !== rb) return ra - rb
		}
		return b.at - a.at
	})
}

// ---------- Reports and staff decisions (section 6) ----------

/** What a member can say is wrong with a post, in the prototype's words. "other" takes an optional line. */
export const REPORT_REASONS = {
	spoiler: "Spoiler without a cover",
	spam: "Spam or ads",
	mean: "Mean to someone",
	other: "Something else",
} as const
export type ReportReason = keyof typeof REPORT_REASONS
export const REPORT_NOTE_MAX = 300
export const REPORTED_COPY = "Thanks. You reported this and it's hidden for you."

/** One staff thread per post: repeats raise duplicate_count on it (feedback_report.dedupe_key). */
export const reportKey = (target: string) => `talk:${target}`

/**
 * What staff can press in a post's thread. Reported posts get Keep, Cover, Hide and Block; posts the check held as
 * spam get Release and Hide. Nothing hides a post for everyone without one of these (Q98).
 */
export type StaffAction = "keep" | "cover" | "hide" | "block" | "release"
export const STAFF_LABELS: Record<StaffAction, string> = {
	keep: "Keep",
	cover: "Cover",
	hide: "Hide",
	block: "Hide and block posting for 7 days",
	release: "Release",
}
export const REPORTED_ACTIONS: StaffAction[] = ["keep", "cover", "hide", "block"]
export const HELD_ACTIONS: StaffAction[] = ["release", "hide"]

/** The page anchor of a post or review (#post-<id>, #review-<user>-<type>-<id>): what Inbox lines link to. */
export const talkAnchor = (target: string) => target.replace(/:/g, "-")

// ---------- Copy ----------

export const GATE_COPY = (scored: number) =>
	`Talk opens after 10 scored titles. You've scored ${scored}.`
