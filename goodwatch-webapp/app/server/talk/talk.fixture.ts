// Test support: the real Talk store over an in-memory copy of its repo, a scripted Jev and recorded side effects.
import { build } from "esbuild"
import type { Answers } from "../../domain/talk.ts"
import type { PostRow, ReactionRow, ReviewRow, TalkRepo } from "./repo.server.ts"
import type { TalkDeps, createTalkStore } from "./store.server.ts"

export type World = {
	posts: Map<string, PostRow>
	reviews: Map<string, ReviewRow>
	scores: Map<string, { score: number | null; review: string | null; updated_at?: number | null }>
	reactions: Map<string, ReactionRow>
	hidden: Set<string>
	settings: Map<string, string>
	lists: Map<
		string,
		{ id: string; user_id: string; title: string; visibility: string; comments: string | null }
	>
	follows: Set<string>
	blocks: Set<string>
	gateFails: Set<string>
	answers: Answers | "down"
	reads: string[]
	events: unknown[]
	captured: [string, string, unknown][]
	limits: string[]
	limited: boolean
	timers: (() => void)[]
	clock: number
}

const key = (...parts: (string | number)[]) => parts.join("|")

export function memoryRepo(w: World): TalkRepo {
	return {
		getPost: async (id) => structuredClone(w.posts.get(id) ?? null),
		insertPost: async (row) => void w.posts.set(row.id, structuredClone(row)),
		updatePost: async (id, fields) =>
			void w.posts.set(id, { ...w.posts.get(id)!, ...structuredClone(fields) }),
		replyCounts: async (targets) => {
			const counts = new Map<string, number>()
			for (const p of w.posts.values())
				if (p.parent && targets.includes(p.parent) && !p.deleted_at && p.state === "live")
					counts.set(p.parent, (counts.get(p.parent) ?? 0) + 1)
			return counts
		},
		getReview: async (userId, mediaType, tmdbId) => {
			const r = w.reviews.get(key(userId, mediaType, tmdbId))
			if (!r) return null
			const s = w.scores.get(key(userId, mediaType, tmdbId))
			return structuredClone({ ...r, review: s?.review ?? null, score: s?.score ?? null })
		},
		getScore: async (userId, mediaType, tmdbId) =>
			structuredClone(w.scores.get(key(userId, mediaType, tmdbId)) ?? null),
		putReview: async (row) => {
			const {
				review: _r,
				score: _s,
				...rest
			} = row as ReviewRow & { review?: unknown; score?: unknown }
			const k = key(row.user_id, row.media_type, row.tmdb_id)
			const prev = w.reviews.get(k)
			w.reviews.set(
				k,
				structuredClone({ ...rest, created_at: prev?.created_at ?? rest.created_at }),
			)
		},
		writeReviewText: async (userId, mediaType, tmdbId, text) => {
			const k = key(userId, mediaType, tmdbId)
			w.scores.set(k, { ...(w.scores.get(k) ?? { score: null }), review: text })
		},
		recentTexts: async (userId, since) => [
			...[...w.posts.values()]
				.filter((p) => p.user_id === userId && p.created_at >= since && !p.deleted_at)
				.map((p) => ({ key: `post:${p.id}`, body: p.body })),
			...[...w.reviews.values()]
				.filter(
					(r) =>
						r.user_id === userId &&
						!r.deleted_at &&
						(r.edited_at ?? r.published_at ?? r.created_at) >= since,
				)
				.map((r) => ({
					key: `review:${userId}:${r.media_type}:${r.tmdb_id}`,
					body: w.scores.get(key(userId, r.media_type, r.tmdb_id))?.review ?? "",
				}))
				.filter((r) => r.body),
		],
		getReaction: async (target, userId) =>
			structuredClone(w.reactions.get(key(target, userId)) ?? null),
		putReaction: async (row) =>
			void w.reactions.set(key(row.target, row.user_id), structuredClone(row)),
		deleteReaction: async (target, userId) => void w.reactions.delete(key(target, userId)),
		reactionsOn: async (targets) =>
			[...w.reactions.values()].filter((r) => targets.includes(r.target)),
		setHidden: async (userId, target, on) =>
			void (on ? w.hidden.add(key(userId, target)) : w.hidden.delete(key(userId, target))),
		hiddenFor: async (userId) =>
			new Set(
				[...w.hidden]
					.filter((h) => h.startsWith(userId + "|"))
					.map((h) => h.slice(userId.length + 1)),
			),
		setting: async (userId, k) => w.settings.get(key(userId, k)) ?? null,
		settings: async (userIds, k) =>
			new Map(
				userIds
					.filter((u) => w.settings.has(key(u, k)))
					.map((u) => [u, w.settings.get(key(u, k))!]),
			),
		setSetting: async (userId, k, value) =>
			void (value === null
				? w.settings.delete(key(userId, k))
				: w.settings.set(key(userId, k), value)),
		getList: async (id) => structuredClone((w.lists.get(id) as never) ?? null),
		follows: async (a, b) => w.follows.has(key(a, b)),
		setListComments: async (id, value) => void (w.lists.get(id)!.comments = value),
		titleName: async (mediaType, tmdbId) => `${mediaType} ${tmdbId}`,
		held: async () => ({
			posts: [...w.posts.values()].filter(
				(p) =>
					p.state === "held" && ["check", "shout"].includes(p.hidden_by ?? "") && !p.deleted_at,
			),
			reviews: [...w.reviews.values()]
				.filter((r) => r.state === "held" && r.hidden_by === "check" && !r.deleted_at)
				.map((r) => ({ ...r, ...w.scores.get(key(r.user_id, r.media_type, r.tmdb_id))! })) as never,
		}),
		reviewsWithoutRow: async (userId?: string) =>
			[...w.scores.entries()]
				.filter(
					([k, s]) => s.review && !w.reviews.has(k) && (!userId || k.startsWith(userId + "|")),
				)
				.map(([k, s]) => {
					const [user_id, media_type, tmdb_id] = k.split("|")
					return {
						user_id,
						media_type: media_type as "movie",
						tmdb_id: Number(tmdb_id),
						review: s.review!,
						updated_at: s.updated_at ?? null,
					}
				}),
		pendingReviews: async (userId) =>
			[...w.reviews.values()].filter(
				(r) => r.user_id === userId && r.state === "pending" && !r.deleted_at,
			) as never,
		deleteMember: async (userId) => {
			for (const [k, r] of w.reactions) if (r.user_id === userId) w.reactions.delete(k)
			for (const p of w.posts.values())
				if (p.user_id === userId)
					Object.assign(p, { body: "", deleted_at: p.deleted_at ?? w.clock })
		},
	} as unknown as TalkRepo
}

export function world(over: Partial<World> = {}): World {
	return {
		posts: new Map(),
		reviews: new Map(),
		scores: new Map(),
		reactions: new Map(),
		hidden: new Set(),
		settings: new Map(),
		lists: new Map(),
		follows: new Set(),
		blocks: new Set(),
		gateFails: new Set(),
		answers: { dig: 0.05, spoiler: 0.05, spam: 0.02 },
		reads: [],
		events: [],
		captured: [],
		limits: [],
		limited: false,
		timers: [],
		clock: Date.parse("2026-12-14T12:00:00Z"),
		...over,
	}
}

let bundled: Promise<{ createTalkStore: typeof createTalkStore }> | undefined
async function load() {
	bundled ??= build({
		entryPoints: ["./app/server/talk/store.server.ts"],
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
	}).then(
		(result) =>
			import(
				`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
			) as Promise<{
				createTalkStore: typeof createTalkStore
			}>,
	)
	return bundled
}

export async function store(w: World) {
	const { createTalkStore } = await load()
	const deps: TalkDeps = {
		repo: memoryRepo(w),
		gate: async (me) =>
			w.gateFails.has(me.id) ? { ok: false, missing: ["scores"], scored: 6 } : { ok: true },
		blockedEitherWay: async (a, b) => w.blocks.has(key(a, b)) || w.blocks.has(key(b, a)),
		enforce: async (name) => {
			w.limits.push(name)
			if (w.limited) throw Response.json({ error: "slow down" }, { status: 429 })
		},
		read: async (state) => {
			w.reads.push(state.comment)
			if (w.answers === "down") throw new Error("timeout")
			return { answers: w.answers, model: "jev-test", tokens: 42 }
		},
		emit: async (event) => {
			if (
				(event as { userId: string; actorId: string }).userId !==
				(event as { actorId: string }).actorId
			)
				w.events.push(event)
		},
		capture: (userId, event, properties) => void w.captured.push([userId, event, properties]),
		now: () => w.clock,
		later: (fn) => void w.timers.push(fn),
	}
	return createTalkStore(deps)
}

export const status = (n: number) => (e: unknown) => e instanceof Response && e.status === n
