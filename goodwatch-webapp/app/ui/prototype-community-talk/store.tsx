// PROTOTYPE - throwaway. In-memory state for the community talk prototype: nothing here is saved anywhere.
import { type ReactNode, createContext, useContext, useMemo, useState } from "react"
import { type Crowd, type Post, type ReactionKey, YOU, talkFor } from "./data"

export type Place = "title" | "episode" | "list"
export type Audience = "everyone" | "following" | "off"
export interface MyReview {
	score: number
	text: string
	spoiler: boolean
}

/** What the write-time check decided. Nothing waits for a person: it posts, posts covered, holds briefly, or refuses. */
export type Verdict =
	| { kind: "short"; words: number }
	| { kind: "link" }
	| { kind: "abuse" }
	| { kind: "spoiler" }
	| { kind: "hold" }
	| { kind: "ok" }

export const MIN_WORDS = 5
const SPOILER =
	/\b(dies|died|killed|kills|turns out|the ending|ending|finale|reveal|revealed|twist|is actually|was actually|plan the whole time|chooses|choosing)\b/i
const LINK = /(https?:\/\/|www\.|\.(com|net|io|ru|xyz)\b|promo code|discount|free trial|follow me)/i
const ABUSE = /\b(idiot|idiots|stupid people|moron|morons|shut up|loser|losers|pathetic)\b/i

export function check(text: string): Verdict {
	const words = text.trim().split(/\s+/).filter(Boolean).length
	if (words < MIN_WORDS) return { kind: "short", words }
	if (LINK.test(text)) return { kind: "link" }
	if (ABUSE.test(text)) return { kind: "abuse" }
	const letters = text.replace(/[^a-z]/gi, "")
	const caps = letters.replace(/[^A-Z]/g, "").length
	if ((letters.length > 12 && caps / letters.length > 0.6) || /!{3,}|(.)\1{5,}/.test(text))
		return { kind: "hold" }
	if (SPOILER.test(text)) return { kind: "spoiler" }
	return { kind: "ok" }
}

function useTalkState(crowd: Crowd, seen: boolean) {
	const base = useMemo(() => talkFor(crowd), [crowd])
	const [mine, setMine] = useState<Record<Place, Post[]>>({ title: [], episode: [], list: [] })
	const [myReplies, setMyReplies] = useState<Record<string, Post[]>>({})
	const [myReview, setMyReview] = useState<MyReview | null>(null)
	const [myReactions, setMyReactions] = useState<Record<string, ReactionKey | undefined>>({})
	const [hidden, setHidden] = useState<Record<string, "reported" | "hidden" | "deleted">>({})
	const [revealed, setRevealed] = useState<Record<string, true>>({})
	const [episodeWatched, setEpisodeWatched] = useState(false)
	const [episodeOpen, setEpisodeOpen] = useState(false)
	const [audience, setAudience] = useState<Audience>("everyone")
	const [sheet, setSheet] = useState<{
		place: Place
		tab: "reviews" | "comments"
		episode?: number
	} | null>(null)

	let counter = 0
	const add = (place: Place, text: string, spoiler: boolean, held: boolean) => {
		const post: Post = {
			id: `mine-${place}-${Date.now()}-${counter++}`,
			author: YOU,
			text,
			when: "just now",
			spoiler,
			reactions: {},
			held,
		}
		setMine((m) => ({ ...m, [place]: [post, ...m[place]] }))
		if (held) window.setTimeout(() => release(post.id), 4000)
		return post.id
	}
	const release = (id: string) => {
		setMine((m) => {
			const next = { ...m }
			for (const k of Object.keys(next) as Place[])
				next[k] = next[k].map((p) => (p.id === id ? { ...p, held: false } : p))
			return next
		})
		setMyReplies((r) =>
			Object.fromEntries(
				Object.entries(r).map(([k, list]) => [
					k,
					list.map((p) => (p.id === id ? { ...p, held: false } : p)),
				]),
			),
		)
	}
	const reply = (parentId: string, text: string, spoiler: boolean, held: boolean) => {
		const post: Post = {
			id: `mine-reply-${Date.now()}-${counter++}`,
			author: YOU,
			text,
			when: "just now",
			spoiler,
			reactions: {},
			held,
		}
		setMyReplies((r) => ({ ...r, [parentId]: [...(r[parentId] ?? []), post] }))
		if (held) window.setTimeout(() => release(post.id), 4000)
	}
	const react = (id: string, key: ReactionKey) =>
		setMyReactions((r) => ({ ...r, [id]: r[id] === key ? undefined : key }))
	const hide = (id: string, how: "reported" | "hidden" | "deleted") =>
		setHidden((h) => ({ ...h, [id]: how }))
	const unhide = (id: string) =>
		setHidden((h) => {
			const next = { ...h }
			delete next[id]
			return next
		})
	const reveal = (id: string) => setRevealed((r) => ({ ...r, [id]: true }))
	const uncover = (id: string) => {
		setMine((m) => {
			const next = { ...m }
			for (const k of Object.keys(next) as Place[])
				next[k] = next[k].map((p) => (p.id === id ? { ...p, spoiler: false } : p))
			return next
		})
		setMyReplies((r) =>
			Object.fromEntries(
				Object.entries(r).map(([k, list]) => [
					k,
					list.map((p) => (p.id === id ? { ...p, spoiler: false } : p)),
				]),
			),
		)
	}

	const reviewPost: Post | null = myReview?.text
		? {
				id: "my-review",
				author: YOU,
				text: myReview.text,
				score: myReview.score,
				spoiler: myReview.spoiler,
				when: "just now",
				reactions: {},
			}
		: null

	return {
		crowd,
		seen,
		base,
		mine,
		myReplies,
		myReview,
		reviewPost,
		setMyReview,
		myReactions,
		hidden,
		revealed,
		episodeWatched: episodeWatched || seen,
		setEpisodeWatched,
		episodeOpen,
		setEpisodeOpen,
		audience,
		setAudience,
		sheet,
		setSheet,
		add,
		reply,
		react,
		hide,
		unhide,
		reveal,
		uncover,
	}
}

export type Talk = ReturnType<typeof useTalkState>
const TalkContext = createContext<Talk | null>(null)

export function TalkProvider({
	crowd,
	seen,
	children,
}: {
	crowd: Crowd
	seen: boolean
	children: ReactNode
}) {
	const talk = useTalkState(crowd, seen)
	return <TalkContext.Provider value={talk}>{children}</TalkContext.Provider>
}

export function useTalk(): Talk {
	const talk = useContext(TalkContext)
	if (!talk) throw new Error("useTalk outside TalkProvider")
	return talk
}

/** Reviews in page order: yours, then people you follow, then the most liked. */
export function orderedReviews(talk: Talk): Post[] {
	const likes = (p: Post) =>
		Object.values(p.reactions).reduce((n, list) => n + (list?.length ?? 0), 0)
	const rest = [...talk.base.reviews].sort(
		(a, b) => Number(!!b.author.following) - Number(!!a.author.following) || likes(b) - likes(a),
	)
	return talk.reviewPost ? [talk.reviewPost, ...rest] : rest
}

/** Comments for a place, newest of yours first, then the written ones. */
export function commentsFor(talk: Talk, place: Place): Post[] {
	const base =
		place === "title"
			? talk.base.comments
			: place === "episode"
				? talk.base.episode
				: talk.base.list
	return [...talk.mine[place], ...base]
}

export const countOf = (talk: Talk, place: Place) =>
	talk.mine[place].length +
	(place === "title"
		? talk.base.totals.comments
		: place === "episode"
			? talk.base.totals.episode
			: talk.base.totals.list)
export const reviewCount = (talk: Talk) => talk.base.totals.reviews + (talk.reviewPost ? 1 : 0)
