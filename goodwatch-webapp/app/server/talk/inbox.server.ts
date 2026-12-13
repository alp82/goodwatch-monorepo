// Talk's lines in the Inbox (Inbox spec, section 1; Talk spec, section 7). Talk's store emits what happened
// (events.server.ts); `toInbox` turns that into the Inbox's own `addLine` / `removeActor`, with object keys Talk
// chooses so lines gather per post or list and day:
//   replies:<target>  replies under your review or comment (target = review:… or post:…)
//   <target>          reactions on your review, comment or reply
//   list:<listId>     comments on your share list
// `viewTalkObjects` resolves those keys at read time for one reader: the post's address, what and where it is, the
// first line of the newest reply or comment the reader may read, or the cover when it's covered for them. A key it
// doesn't return (deleted, hidden, held, blocked, a private list) drops the line.
import type { StoredKind } from "../../domain/inbox.ts"
import {
	type Audience,
	type MediaType,
	covered,
	parseTarget,
	postTarget,
	replyAllowed,
	talkAnchor,
} from "../../domain/talk.ts"
import type { TalkActivity } from "./events.server.ts"

export interface InboxWriter {
	addLine: (
		userId: string,
		line: { kind: StoredKind; object: string; actorId: string; reaction?: string },
	) => Promise<unknown>
	removeActor: (
		userId: string,
		kind: StoredKind,
		object: string,
		actorId: string,
	) => Promise<unknown>
}

export const repliesKey = (target: string) => `replies:${target}`
export const listKey = (listId: string) => `list:${listId}`

/** One Talk event to the Inbox. A reaction is one per member, so a switch takes the old emoji out first. */
export async function toInbox(event: TalkActivity, inbox: InboxWriter) {
	if (event.userId === event.actorId) return
	switch (event.kind) {
		case "reply":
			return inbox.addLine(event.userId, {
				kind: "reply",
				object: repliesKey(event.target),
				actorId: event.actorId,
			})
		case "reply-removed":
			return inbox.removeActor(event.userId, "reply", repliesKey(event.target), event.actorId)
		case "reaction":
			await inbox.removeActor(event.userId, "reaction", event.target, event.actorId)
			return inbox.addLine(event.userId, {
				kind: "reaction",
				object: event.target,
				actorId: event.actorId,
				reaction: event.reaction,
			})
		case "reaction-removed":
			return inbox.removeActor(event.userId, "reaction", event.target, event.actorId)
		case "list-comment":
			return inbox.addLine(event.userId, {
				kind: "list-comment",
				object: listKey(event.listId),
				actorId: event.actorId,
			})
		case "list-comment-removed":
			return inbox.removeActor(event.userId, "list-comment", listKey(event.listId), event.actorId)
	}
}

// ---------- Read time ----------

export interface ObjectView {
	href: string
	about: string
	title?: { name: string; poster: string | null }
	detail?: string
	quote?: string
	covered?: string
}

/** A post as the resolver needs it. */
export interface ViewPost {
	id: string
	userId: string
	body: string
	spoiler: "none" | "author" | "check" | "staff"
	live: boolean
	parent: string | null
	listId: string | null
	mediaType: MediaType | null
	tmdbId: number | null
	episodeTmdbId: number | null
	season: number | null
	episode: number | null
	at: number
}

export interface ViewDeps {
	hiddenFrom: (viewer: string) => Promise<Set<string>>
	post: (id: string) => Promise<ViewPost | null>
	review: (
		userId: string,
		mediaType: MediaType,
		tmdbId: number,
	) => Promise<{ live: boolean; spoiler: ViewPost["spoiler"] } | null>
	/** Live replies under a target, newest first. */
	replies: (target: string) => Promise<ViewPost[]>
	/** Live top-level comments on a list, newest first. */
	listComments: (listId: string) => Promise<ViewPost[]>
	list: (
		listId: string,
	) => Promise<{ userId: string; title: string; path: string; private: boolean } | null>
	title: (
		mediaType: MediaType,
		tmdbId: number,
	) => Promise<{ name: string; poster: string | null; path: string } | null>
	watched: (
		viewer: string,
		place: { mediaType: MediaType; tmdbId: number; episodeTmdbId?: number | null },
	) => Promise<boolean>
	/** The reader's Who can reply to your reviews and comments (T13). */
	replyAudience: (viewer: string) => Promise<Audience>
	/** Who the reader follows, for People I follow. */
	following: (viewer: string) => Promise<Set<string>>
}

const anchor = (target: string) => "#" + talkAnchor(target)
const firstLine = (text: string) => {
	const line = text.split("\n").find((l) => l.trim()) ?? ""
	return line.length > 140 ? `${line.slice(0, 139).trimEnd()}…` : line
}
const episodeWords = (p: { season: number | null; episode: number | null }) =>
	p.season != null && p.episode != null ? `S${p.season} E${p.episode}` : null

/** Where a review or post lives, and what the reader sees of it. Null when it's gone or not theirs to see. */
async function placeOf(target: string, viewer: string, hidden: Set<string>, deps: ViewDeps) {
	const parsed = parseTarget(target)
	if (!parsed) return null
	if (parsed.kind === "review") {
		if (hidden.has(parsed.userId)) return null
		const review = await deps.review(parsed.userId, parsed.mediaType, parsed.tmdbId)
		if (!review?.live) return null
		const title = await deps.title(parsed.mediaType, parsed.tmdbId)
		if (!title) return null
		return {
			kind: "review" as const,
			title,
			place: { mediaType: parsed.mediaType, tmdbId: parsed.tmdbId },
			episode: null,
			list: null,
		}
	}
	const post = await deps.post(parsed.id)
	if (!post?.live || hidden.has(post.userId)) return null
	if (post.listId) {
		const list = await deps.list(post.listId)
		if (!list || list.private || hidden.has(list.userId)) return null
		return {
			kind: post.parent ? ("reply" as const) : ("comment" as const),
			title: null,
			place: null,
			episode: null,
			list,
			post,
		}
	}
	if (!post.mediaType || !post.tmdbId) return null
	const title = await deps.title(post.mediaType, post.tmdbId)
	if (!title) return null
	return {
		kind: post.parent ? ("reply" as const) : ("comment" as const),
		title,
		place: { mediaType: post.mediaType, tmdbId: post.tmdbId, episodeTmdbId: post.episodeTmdbId },
		episode: episodeWords(post),
		list: null,
		post,
	}
}

export async function viewTalkObjects(viewer: string, keys: readonly string[], deps: ViewDeps) {
	const out = new Map<string, ObjectView>()
	const hidden = await deps.hiddenFrom(viewer)
	for (const key of keys) {
		try {
			const view = await viewOne(viewer, key, hidden, deps)
			if (view) out.set(key, view)
		} catch (error) {
			console.warn(
				"[talk] inbox object not resolved",
				error instanceof Error ? error.message : error,
			)
		}
	}
	return out
}

async function viewOne(
	viewer: string,
	key: string,
	hidden: Set<string>,
	deps: ViewDeps,
): Promise<ObjectView | null> {
	if (key.startsWith("list:")) {
		const listId = key.slice(5)
		const list = await deps.list(listId)
		if (!list || list.private || list.userId !== viewer) return null
		const latest = (await deps.listComments(listId)).find((c) => !hidden.has(c.userId))
		if (!latest) return null
		const base = {
			href: `${list.path}${anchor(postTarget(latest.id))}`,
			about: "your share list",
			detail: list.title,
		}
		return latest.spoiler !== "none"
			? { ...base, covered: "Covered because it gives something away" }
			: { ...base, quote: firstLine(latest.body) }
	}
	const replies = key.startsWith("replies:")
	const target = replies ? key.slice(8) : key
	const where = await placeOf(target, viewer, hidden, deps)
	if (!where) return null
	// Lines are about the reader's own posts.
	const owner = where.kind === "review" ? parseTarget(target) : null
	if (owner?.kind === "review" ? owner.userId !== viewer : where.post?.userId !== viewer)
		return null
	const about =
		where.kind === "review"
			? "your review of"
			: where.kind === "reply"
				? "your reply on"
				: "your comment on"
	const pageHref = where.list ? where.list.path : where.title!.path
	const base: ObjectView = {
		href: `${pageHref}${anchor(target)}`,
		about,
		...(where.title ? { title: { name: where.title.name, poster: where.title.poster } } : {}),
		...(where.list
			? { detail: where.list.title }
			: where.episode
				? { detail: ` · ${where.episode}` }
				: {}),
	}
	if (!replies) return base
	// Replies the reader's own setting hides from their posts are hidden here too (stream rule 6), never deleted.
	const audience = await deps.replyAudience(viewer)
	if (audience === "off") return null
	const follows = audience === "following" ? await deps.following(viewer) : new Set<string>()
	const reply = (await deps.replies(target)).find(
		(r) =>
			!hidden.has(r.userId) && replyAllowed(audience, follows.has(r.userId), r.userId === viewer),
	)
	if (!reply) return null
	const withReply = { ...base, href: `${pageHref}${anchor(postTarget(reply.id))}` }
	if (where.list)
		return reply.spoiler !== "none"
			? { ...withReply, covered: "Covered because it gives something away" }
			: { ...withReply, quote: firstLine(reply.body) }
	const place = where.place!
	const watched = await deps.watched(viewer, place)
	if (place.episodeTmdbId && !watched)
		return {
			...withReply,
			covered: `Covered until you've watched ${where.episode ?? "the episode"}`,
		}
	if (covered({ userId: reply.userId, spoiler: reply.spoiler }, viewer, watched))
		return { ...withReply, covered: `Covered until you've seen ${where.title!.name}` }
	return { ...withReply, quote: firstLine(reply.body) }
}
