// The conversation badges (#827, catalogue: Words and reviews, Community, Milestones): what replies and reactions
// in Talk earn. Each counts a set (members, titles, reviews, conversations), so nothing is credited twice. Only
// replies and reactions from the launch of this tracking (`since`) count, from members not blocked either way, on
// posts and reviews still live. Pure: history.server.ts loads the rows.
import { isHelpful } from "../../domain/talk.ts"
import type { Counts } from "./rules.ts"

export interface TalkPost {
	/** review:<user>:<type>:<id> or post:<id>, as reactions and replies point at it. */
	target: string
	author: string
	kind: "comment" | "reply" | "review"
	/** The target a reply answers. */
	parent: string | null
	/** published_at for reviews, created_at for posts. */
	at: number
	place: "title" | "episode" | "list"
	/** movie:603 or show:1399 (an episode's show); null on a share list. */
	title: string | null
	/** The show of an episode's discussion. */
	show: number | null
	/** Live and not deleted: what counts. */
	live: boolean
}

export interface TalkReaction {
	target: string
	reactor: string
	emoji: string
	at: number
}

export interface TalkFacts {
	me: string
	activity?: { reactor: string; apart: boolean }[]
	/** When this tracking launched: replies and reactions before it never count. */
	since: number
	/** The member's own reviews and posts, the replies under them, and the threads they replied in. */
	posts: TalkPost[]
	/** Reactions on those posts and reviews. */
	reactions: TalkReaction[]
	/** Blocked either way. */
	hidden: ReadonlySet<string>
	/** The member's reviews holding a title's First review claim (#826). */
	firstOnTitle: ReadonlySet<string>
	/** The member's reviews of lesser-known titles they love (scored 8+, under 10,000 votes on every source). */
	gems: ReadonlySet<string>
	/** The member's episode comments that were their episode's first conversation. */
	episodeFirsts: ReadonlySet<string>
	/** Each other member's first public words: their first comment, or their New here review. */
	firstWords: ReadonlyMap<string, string>
	/** "user|movie:603" -> score, for the member and the people who reacted to them. */
	scores: ReadonlyMap<string, number>
	/** Follows between the member and others, either way. */
	follows: { follower: string; followee: string; at: number }[]
}

const titleOfTarget = (target: string) => target.split(":").slice(2).join(":")

export function talkCounts(f: TalkFacts): Counts {
	const other = (id: string) => id !== f.me && !f.hidden.has(id)
	const fresh = (at: number) => at >= f.since
	const byTarget = new Map(f.posts.map((p) => [p.target, p]))
	const live = (p: TalkPost | undefined) => !!p?.live
	const mine = f.posts.filter((p) => p.author === f.me && p.live)
	const received = f.reactions.filter(
		(r) => other(r.reactor) && fresh(r.at) && byTarget.get(r.target)?.author === f.me,
	)
	const reactorsOn = (target: string, helpful = false) =>
		new Set(
			received
				.filter((r) => r.target === target && (!helpful || isHelpful(r.emoji)))
				.map((r) => r.reactor),
		)
	const replies = (parent: string) =>
		f.posts.filter((p) => p.parent === parent && p.live && fresh(p.at))

	const counts: Counts = {}
	const put = (id: string, have: number, titles: string[] = []) => {
		counts[id] = { have, titles: titles.slice(-5).reverse() }
	}
	const reviews = mine.filter((p) => p.kind === "review").sort((a, b) => a.at - b.at)
	const helped = reviews.filter((p) => reactorsOn(p.target, true).size > 0)
	const keys = (items: TalkPost[]) => items.map((p) => p.title ?? titleOfTarget(p.target))
	put("words-helpful-words", helped.length, keys(helped))
	const gems = helped.filter((p) => f.gems.has(p.target))
	put("words-worth-discovering", gems.length, keys(gems))
	const firsts = helped.filter((p) => f.firstOnTitle.has(p.target))
	put("words-first-impressions", firsts.length, keys(firsts))
	put("milestone-widely-appreciated", Math.max(0, ...reviews.map((p) => reactorsOn(p.target).size)))

	const liveMine = new Set(mine.map((p) => p.target))
	const activity = f.activity?.filter((r) => other(r.reactor)) ?? []
	const heard = new Set(received.filter((r) => liveMine.has(r.target)).map((r) => r.reactor))
	for (const r of activity) heard.add(r.reactor)
	put("community-good-to-hear", heard.size)
	const talkReplies = new Set(
		mine.filter((p) => p.kind === "reply" && p.place !== "list").map((p) => p.target),
	)
	put(
		"community-helpful-reply",
		new Set(received.filter((r) => talkReplies.has(r.target)).map((r) => r.reactor)).size,
	)

	const apart = new Set(activity.filter((r) => r.apart).map((r) => r.reactor))
	for (const r of received) {
		const post = byTarget.get(r.target)
		if (!post?.live || !post.title) continue
		const own = f.scores.get(f.me + "|" + post.title)
		const theirs = f.scores.get(r.reactor + "|" + post.title)
		if (own != null && theirs != null && Math.abs(own - theirs) >= 4) apart.add(r.reactor)
	}
	put("community-new-perspective", apart.size)

	// Started a conversation: one of your comments that others replied to.
	const repliers = (p: TalkPost) =>
		new Set(
			replies(p.target)
				.map((r) => r.author)
				.filter(other),
		)
	const comments = mine.filter((p) => p.kind === "comment")
	const shows = new Set(
		comments
			.filter((p) => p.place === "episode" && f.episodeFirsts.has(p.target) && repliers(p).size)
			.map((p) => p.show),
	)
	put("community-first-thoughts", shows.size)
	const started = new Set(
		comments.filter((p) => p.place === "title" && repliers(p).size >= 2).map((p) => p.title),
	)
	put("community-conversation-starter", started.size, [...started] as string[])

	// Threads: a post or review and the replies under it.
	const threads = new Map<string, TalkPost[]>()
	for (const p of f.posts)
		if (p.parent && p.live && fresh(p.at))
			threads.set(p.parent, [...(threads.get(p.parent) ?? []), p])
	const reactedBySomeoneElse = (posts: TalkPost[]) =>
		posts.some((p) =>
			f.reactions.some(
				(r) =>
					r.target === p.target &&
					r.reactor !== p.author &&
					!f.hidden.has(r.reactor) &&
					fresh(r.at),
			),
		)
	let conversations = 0
	const welcomed = new Set<string>()
	const met = new Map<string, number>()
	const meet = (id: string, at: number) => met.set(id, Math.min(met.get(id) ?? at, at))
	for (const [root, posts] of threads) {
		const own = posts.filter((p) => p.author === f.me)
		const byAuthor = new Map<string, TalkPost[]>()
		for (const p of posts) byAuthor.set(p.author, [...(byAuthor.get(p.author) ?? []), p])
		if (
			own.length >= 2 &&
			reactedBySomeoneElse(own) &&
			[...byAuthor].some(
				([id, theirs]) => other(id) && theirs.length >= 2 && reactedBySomeoneElse(theirs),
			)
		)
			conversations++
		const head = byTarget.get(root)
		const author = head?.author ?? (root.startsWith("review:") ? root.split(":")[1] : null)
		if (!author || !own.length) continue
		const firstReply = Math.min(...own.map((p) => p.at))
		if (
			other(author) &&
			f.firstWords.get(author) === root &&
			(posts.some((p) => p.author === author && p.at > firstReply) ||
				f.reactions.some(
					(r) => r.reactor === author && fresh(r.at) && own.some((p) => p.target === r.target),
				))
		)
			welcomed.add(author)
		// Met in title or episode talk: your reply under their words, or theirs under yours.
		if (head?.place !== "list" && other(author)) meet(author, firstReply)
	}
	for (const p of f.posts)
		if (p.parent && p.live && fresh(p.at) && p.place !== "list" && other(p.author)) {
			const head = byTarget.get(p.parent)
			if (head?.author === f.me && live(head)) meet(p.author, p.at)
		}
	put("community-back-and-forth", conversations)
	put("community-warm-welcome", welcomed.size)

	let friends = 0
	for (const [id, at] of met) {
		const between = f.follows.filter(
			(x) =>
				(x.follower === f.me && x.followee === id) || (x.follower === id && x.followee === f.me),
		)
		const both = between.some((x) => x.follower === f.me) && between.some((x) => x.follower === id)
		if (both && at < Math.min(...between.map((x) => x.at))) friends++
	}
	put("community-made-a-friend", friends)
	return counts
}
