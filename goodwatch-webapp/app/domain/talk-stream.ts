// One Talk stream as a reader sees it (spec, sections 3, 4 and 7): which posts show, which are covered, the replies
// under them, the reaction pills and the order. Pure: the server loads the rows, this decides.
import {
	type Audience,
	type FirstChip,
	type MediaType,
	type PostKind,
	type PostState,
	PREVIEW_SIZE,
	REPLIES_SHOWN,
	type ReviewState,
	type Sort,
	type Spoiler,
	covered,
	postTarget,
	replyAllowed,
	reviewTarget,
	seenBy,
	sortPosts,
	tooLongToPublish,
} from "./talk.ts"

export interface RawPost {
	target: string
	kind: PostKind
	userId: string
	body: string
	spoiler: Spoiler
	state: PostState | ReviewState
	deleted: boolean
	/** The target a reply answers; null for comments and reviews. */
	parent: string | null
	/** published_at for reviews, created_at for comments. */
	at: number
	edited: boolean
	score: number | null
	listId: string | null
	episodeTmdbId: number | null
	hiddenBy: string | null
	source: string
	writtenAt: number | null
	/** The check's last words for the author (refused imports). */
	why: string | null
	/** Reviews: First review and New here (firstReviewChips). */
	chips?: FirstChip[]
}

export interface Author {
	handle: string
	avatar: { url: string | null; color: string } | null
}

export interface Pill {
	emoji: string
	count: number
	/** "you" first, then @handles. */
	names: string[]
	mine: boolean
}

export type Note =
	| "held-check"
	| "held-spam"
	| "held-shout"
	| "hidden"
	| "pending"
	| "private"
	| "refused"
	| null

export interface Card {
	target: string
	kind: PostKind
	author: {
		handle: string
		avatar: Author["avatar"]
		you: boolean
		following: boolean
		friend: boolean
	}
	at: number
	edited: boolean
	score: number | null
	/** Null while covered or deleted: covered text never leaves the server (`/api/talk/reveal` fetches it). */
	text: string | null
	/** The cover's reason, while covered. */
	cover: string | null
	/** Shown, but a spoiler: keeps a small tag. */
	spoiler: boolean
	/** The check covered it, and this is its author: offer "It isn't a spoiler". */
	checkCover: boolean
	note: Note
	deleted: boolean
	source: string
	writtenAt: number | null
	why: string | null
	/** First review, New here: on a review that shows, never on a deleted one. Absent on guest copies cached before. */
	chips?: FirstChip[]
	reactions: Pill[]
	replies: Card[]
	replyCount: number
	canReply: boolean
}

export interface StreamInput {
	posts: RawPost[]
	reactions: { target: string; userId: string; reaction: string }[]
	reader: {
		id: string | null
		hiddenFrom: Set<string>
		hiddenForMe: Set<string>
		following: Set<string>
		followers: Set<string>
	}
	authors: Map<string, Author>
	/** Each author's Who can reply. */
	audiences: Map<string, Audience>
	/** For authors with "People I follow": the members each follows. */
	authorFollows: Map<string, Set<string>>
	watchedTitle: boolean
	/** "Covered until you've seen Severance" and the like. */
	coverReason: string
	sort: Sort
	offset: number
	limit: number
	/** All replies under a post, not the first two (one post's "N more replies"). */
	allReplies?: boolean
	/** A share list's Who can comment: Off hides its comments, People I follow keeps only those the maker follows. */
	list?: { makerId: string; audience: Audience; makerFollows: Set<string> }
}

export interface Stream {
	cards: Card[]
	/** Visible reviews and comments in the whole stream. */
	total: number
	/** How many of them are by people the reader follows (the Following sort's count). */
	followingCount: number
	nextOffset: number | null
}

export function pills(
	target: string,
	input: {
		reactions: StreamInput["reactions"]
		reader: Pick<StreamInput["reader"], "id" | "hiddenFrom">
		authors: ReadonlyMap<string, Pick<Author, "handle">>
	},
): Pill[] {
	const byEmoji = new Map<string, string[]>()
	for (const r of input.reactions) {
		if (r.target !== target) continue
		if (input.reader.id && input.reader.hiddenFrom.has(r.userId)) continue
		const list = byEmoji.get(r.reaction) ?? []
		list.push(r.userId)
		byEmoji.set(r.reaction, list)
	}
	return [...byEmoji.entries()]
		.map(([emoji, ids]) => {
			const mine = input.reader.id !== null && ids.includes(input.reader.id)
			const names = ids
				.filter((id) => id !== input.reader.id)
				.map((id) => input.authors.get(id)?.handle)
				.filter((h): h is string => Boolean(h))
				.map((h) => "@" + h)
			return { emoji, count: ids.length, names: mine ? ["you", ...names] : names, mine }
		})
		.sort((a, b) => b.count - a.count || (a.mine ? -1 : b.mine ? 1 : 0))
}

/** Distinct members who reacted, not the reader, not hidden from them: Best's second key. */
function reactors(target: string, input: StreamInput) {
	const ids = new Set<string>()
	for (const r of input.reactions)
		if (
			r.target === target &&
			r.userId !== input.reader.id &&
			!input.reader.hiddenFrom.has(r.userId)
		)
			ids.add(r.userId)
	return ids.size
}

function noteOf(post: RawPost): Note {
	if (post.state === "hidden") return "hidden"
	if (post.state === "held")
		return post.hiddenBy === "spam"
			? "held-spam"
			: post.hiddenBy === "shout"
				? "held-shout"
				: post.hiddenBy === "refused"
					? "refused"
					: "held-check"
	if (post.state === "pending") return "pending"
	if (post.state === "private") return "private"
	return null
}

export function buildStream(input: StreamInput): Stream {
	const { reader } = input
	const replyCounts = new Map<string, number>()
	for (const p of input.posts)
		if (p.parent && !p.deleted && p.state === "live")
			replyCounts.set(p.parent, (replyCounts.get(p.parent) ?? 0) + 1)

	const allowedReply = (reply: RawPost, parentAuthor: string) =>
		replyAllowed(
			input.audiences.get(parentAuthor) ?? "everyone",
			input.authorFollows.get(parentAuthor)?.has(reply.userId) ?? false,
			reply.userId === parentAuthor,
		)

	const card = (post: RawPost, replies: Card[], replyCount: number): Card | null => {
		const author = input.authors.get(post.userId)
		if (!author && !post.deleted) return null
		const seen = seenBy(post, reader, replyCount > 0)
		if (seen === "drop") return null
		const you = reader.id !== null && reader.id === post.userId
		const isCovered =
			seen === "show" &&
			covered(
				{ userId: post.userId, spoiler: post.spoiler, listId: post.listId },
				reader.id,
				input.watchedTitle,
			)
		const audience = input.audiences.get(post.userId) ?? "everyone"
		return {
			target: post.target,
			kind: post.kind,
			author: {
				handle: seen === "deleted" ? "" : (author?.handle ?? ""),
				avatar: seen === "deleted" ? null : (author?.avatar ?? null),
				you,
				following: reader.following.has(post.userId),
				friend: reader.following.has(post.userId) && reader.followers.has(post.userId),
			},
			at: post.at,
			edited: post.edited,
			score: seen === "deleted" ? null : post.score,
			text: seen === "deleted" || isCovered ? null : post.body,
			cover: isCovered
				? post.listId
					? "Covered because it gives something away"
					: input.coverReason
				: null,
			spoiler: !isCovered && post.spoiler !== "none",
			checkCover: you && post.spoiler === "check",
			note: you ? noteOf(post) : null,
			deleted: seen === "deleted",
			source: post.source,
			writtenAt: post.writtenAt,
			why: you ? post.why : null,
			chips: seen === "show" ? (post.chips ?? []) : [],
			reactions: seen === "deleted" || post.state !== "live" ? [] : pills(post.target, input),
			replies,
			replyCount,
			canReply:
				post.kind !== "reply" &&
				seen === "show" &&
				post.state === "live" &&
				reader.id !== null &&
				replyAllowed(audience, input.authorFollows.get(post.userId)?.has(reader.id) ?? false, you),
		}
	}

	// A list's maker blocked either way with the reader: the list itself is a 404 for them (guardList), so its comments
	// are gone too, whoever wrote them.
	const listBlocked = Boolean(input.list && reader.id && reader.hiddenFrom.has(input.list.makerId))
	const listAllows = (p: RawPost) =>
		!input.list ||
		(!listBlocked &&
			input.list.audience !== "off" &&
			replyAllowed(
				input.list.audience,
				input.list.makerFollows.has(p.userId),
				p.userId === input.list.makerId,
			))
	const top = input.posts.filter((p) => !p.parent && listAllows(p))
	const repliesOf = (target: string, parentAuthor: string) =>
		input.posts
			.filter((p) => p.parent === target && allowedReply(p, parentAuthor))
			.sort((a, b) => a.at - b.at)
			.map((p) => card(p, [], 0))
			.filter((c): c is Card => c !== null)

	const cards = top
		.map((p) => {
			const replies = repliesOf(p.target, p.userId)
			const c = card(p, replies, replies.length)
			return (
				c && {
					c,
					p,
					sortable: {
						userId: p.userId,
						kind: p.kind,
						at: p.at,
						reactors: reactors(p.target, input),
					},
				}
			)
		})
		.filter((x): x is NonNullable<typeof x> => x !== null)

	const ordered = sortPosts(
		cards.map((x) => ({ ...x.sortable, x })),
		input.sort,
		reader.id,
		reader.following,
	).map((s) => s.x.c)
	const page = ordered.slice(input.offset, input.offset + input.limit).map((c) => ({
		...c,
		replies: input.allReplies ? c.replies : c.replies.slice(0, REPLIES_SHOWN),
	}))
	const visible = cards.filter((x) => !x.c.deleted)
	return {
		cards: page,
		total: visible.length,
		followingCount: visible.filter((x) => reader.following.has(x.p.userId)).length,
		nextOffset: input.offset + input.limit < ordered.length ? input.offset + input.limit : null,
	}
}

/** The guest preview: the top live, uncovered reviews and comments by Best, with no reader. */
export function previewCards(
	input: Omit<StreamInput, "reader" | "sort" | "offset" | "watchedTitle" | "coverReason">,
) {
	const stream = buildStream({
		...input,
		reader: {
			id: null,
			hiddenFrom: new Set(),
			hiddenForMe: new Set(),
			following: new Set(),
			followers: new Set(),
		},
		sort: "best",
		offset: 0,
		watchedTitle: false,
		coverReason: "",
		posts: input.posts.filter((p) => p.spoiler === "none" && p.state === "live" && !p.deleted),
	})
	return stream
}

/** One imported review or comment the reader can publish here (Q96): the card above the composer asks about it. */
export interface PendingImport {
	kind: "review" | "comment"
	target: string
	score: number | null
	text: string
	source: string
	writtenAt: number | null
	/** The check's last words, after a Publish it refused. */
	why: string | null
	/** A comment on an episode: which one, for "S1 E4". */
	episode: { season: number; number: number } | null
	/** Over Talk's limit: it can't publish until shortened (section 12). */
	tooLong: boolean
}

/**
 * What the publish prompt asks about in one discussion: on a title, its pending review and title-level comments; in
 * an episode's discussion, the comments on that episode. Reviews first, then comments oldest first.
 */
export function pendingHere(
	place: { mediaType: MediaType; tmdbId: number; episodeTmdbId?: number | null },
	reviews: {
		userId: string
		mediaType: MediaType
		tmdbId: number
		score: number | null
		text: string | null
		source: string
		writtenAt: number | null
		why: string | null
	}[],
	comments: {
		id: string
		mediaType: MediaType | null
		tmdbId: number | null
		episode: { tmdbId: number; season: number; number: number } | null
		text: string
		source: string
		writtenAt: number | null
		why: string | null
	}[],
): PendingImport[] {
	const episode = place.episodeTmdbId ?? null
	const here = (mediaType: MediaType | null, tmdbId: number | null) =>
		mediaType === place.mediaType && tmdbId === place.tmdbId
	return [
		...(episode
			? []
			: reviews
					.filter((r) => here(r.mediaType, r.tmdbId) && r.text)
					.map((r): PendingImport => ({
						kind: "review",
						target: reviewTarget(r.userId, r.mediaType, r.tmdbId),
						score: r.score,
						text: r.text!,
						source: r.source,
						writtenAt: r.writtenAt,
						why: r.why,
						episode: null,
						tooLong: tooLongToPublish(r.text!, "review"),
					}))),
		...comments
			.filter((c) => here(c.mediaType, c.tmdbId) && (c.episode?.tmdbId ?? null) === episode)
			.sort((a, b) => (a.writtenAt ?? 0) - (b.writtenAt ?? 0))
			.map((c): PendingImport => ({
				kind: "comment",
				target: postTarget(c.id),
				score: null,
				text: c.text,
				source: c.source,
				writtenAt: c.writtenAt,
				why: c.why,
				episode: c.episode ? { season: c.episode.season, number: c.episode.number } : null,
				tooLong: tooLongToPublish(c.text, "comment"),
			})),
	]
}

/** The pills after the reader picks `emoji` (null takes theirs back). */
export function afterPick(pills: Pill[], emoji: string | null): Pill[] {
	const current = pills.find((p) => p.mine)?.emoji ?? null
	const next = emoji === current ? null : emoji
	let out = pills
		.map((p) =>
			p.mine
				? { ...p, mine: false, count: p.count - 1, names: p.names.filter((n) => n !== "you") }
				: p,
		)
		.filter((p) => p.count > 0)
	if (next) {
		const found = out.find((p) => p.emoji === next)
		out = found
			? out.map((p) =>
					p.emoji === next
						? { ...p, mine: true, count: p.count + 1, names: ["you", ...p.names] }
						: p,
				)
			: [...out, { emoji: next, count: 1, names: ["you"], mine: true }]
	}
	return [...out].sort((a, b) => b.count - a.count)
}

/** What a guest's /api/talk request asks for: nothing in it depends on who reads. */
export interface GuestStreamRequest {
	place:
		| { mediaType: MediaType; tmdbId: number; episodeTmdbId?: number | null }
		| { listId: string }
	sort: "best" | "newest" | "following"
	offset: number
	anyway: boolean
	coverReason: string
	thread?: string | null
	season?: number | null
	keep?: string[]
}

/**
 * The shared cache entry a guest's request reads (show pages fetch the stream for their episode chips, crawlers that
 * run scripts included), or null for a request outside the pages' own shapes, which is read fresh. `keep` is a
 * member's own hides and never part of it.
 */
export function guestStreamParams(request: GuestStreamRequest) {
	if (request.offset % PREVIEW_SIZE !== 0 || request.offset > 1000) return null
	if (request.coverReason.length > 80) return null
	const { keep: _keep, ...rest } = request
	return {
		...rest,
		thread: request.thread ?? null,
		season: request.season ?? null,
	}
}

/** At most this many placeholder cards stand in for a covered episode's talk. */
export const GATE_PLACEHOLDERS = 3

/**
 * A covered episode's gate (section 4): how many members talk there, and how many placeholder cards show it. Shapes
 * only: the gate carries counts, never a post's words, so nothing of the episode reaches the browser until the reader
 * uncovers it. Null when the discussion isn't covered for this reader or holds no talk they could see.
 */
export function episodeGate(input: {
	stream: { total: number }
	posts: RawPost[]
	hidden: Set<string>
	covered: boolean
}): { count: number; placeholders: number } | null {
	if (!input.covered || input.stream.total === 0) return null
	const count = new Set(
		input.posts
			.filter((p) => !p.parent && p.state === "live" && !p.deleted && !input.hidden.has(p.userId))
			.map((p) => p.userId),
	).size
	return { count, placeholders: Math.min(GATE_PLACEHOLDERS, input.stream.total) }
}
