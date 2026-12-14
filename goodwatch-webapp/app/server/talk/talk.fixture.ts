// Test support: the real Talk store over an in-memory copy of its repo, a scripted Jev and recorded side effects.
import { build } from "esbuild"
import type { Answers } from "../../domain/talk.ts"
import type { FirstRow, PostRow, ReactionRow, ReviewRow, TalkRepo } from "./repo.server.ts"
import { type Sql, createTalkReports } from "./reports.server.ts"
import type { TalkDeps, createTalkStore } from "./store.server.ts"

/** A feedback_report row as the fake Crate holds it. */
export type FeedbackRow = {
	id: string
	kind: string
	message: string
	metadata: Record<string, unknown>
	member_id: string | null
	status: string
	created_at: number
	dedupe_key: string | null
	duplicate_count: number
	updated_at: number | null
	handled_by: string | null
	discord_message_id: string | null
	discord_thread_id: string | null
	correction_id: string | null
	_version: number
}

/** One message sent to the staff forum: a new thread, or a reply in one (`duplicate`). */
export type StaffMessage = {
	report: { id: string; kind: string; message: string; metadata: Record<string, unknown> }
	duplicate?: { count: number; threadId: string | null }
	memberHandle?: string | null
}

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
	reports: Map<string, FeedbackRow>
	staff: StaffMessage[]
	/** Discord is down: every staff message fails. */
	discordDown: boolean
	joined: Map<string, number>
	/** Members with a review row in an import journal (user_import_item kind review). */
	reviewImporters: Set<string>
	/** Places whose cached guest copy the store cleared. */
	invalidated: unknown[]
	/** talk_first_review by "scope|subject". */
	firsts: Map<string, FirstRow>
	/** Members whose badges the store asked to count. */
	credited: string[]
	reactionClaims: string[][]
	claimError?: Error
	publications: string[]
	/** talk_first_review can't be read or written (not created yet, or a Crate hiccup). */
	firstsDown?: boolean
}

const key = (...parts: (string | number)[]) => parts.join("|")
const firstsUp = (w: World) => {
	if (w.firstsDown) throw new Error("TableUnknownException: doc.talk_first_review")
	return true
}

/**
 * The statements the feedback store and createTalkReports send, against an in-memory feedback_report, so the real
 * dedupe (one row per post, duplicate_count, retries) and the decision writes run in tests.
 */
export function feedbackSql(w: World): Sql {
	return async (sql, params) => {
		const rows = w.reports
		if (sql.startsWith("REFRESH")) return { rowcount: 0 }
		if (sql.startsWith("SELECT id FROM doc.feedback_report WHERE id = ?")) {
			const row = rows.get(params[0] as string)
			return { rowcount: row ? 1 : 0, json: row ? [{ id: row.id }] : [] }
		}
		if (sql.startsWith("SELECT id, kind, status")) {
			const row = rows.get(params[0] as string)
			return { rowcount: row ? 1 : 0, json: row ? [structuredClone(row)] : [] }
		}
		if (/WHERE dedupe_key = \?/.test(sql)) {
			const list = [...rows.values()]
				.filter((r) => r.dedupe_key === params[0])
				.sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id))
			return { rowcount: list.length, json: structuredClone(list) }
		}
		if (sql.startsWith("UPDATE doc.feedback_report SET duplicate_count")) {
			const [updatedAt, metadata, id, version] = params as [
				number,
				Record<string, unknown>,
				string,
				number,
			]
			const row = rows.get(id)
			if (!row || row._version !== version) return { rowcount: 0 }
			Object.assign(row, {
				duplicate_count: row.duplicate_count + 1,
				updated_at: updatedAt,
				metadata: structuredClone(metadata),
				_version: row._version + 1,
			})
			return { rowcount: 1 }
		}
		if (sql.startsWith("UPDATE doc.feedback_report SET status")) {
			const [status, handledBy, updatedAt, metadata, id, version] = params as [
				string,
				string,
				number,
				Record<string, unknown>,
				string,
				number,
			]
			const row = rows.get(id)
			if (!row || row._version !== version) return { rowcount: 0 }
			Object.assign(row, {
				status,
				handled_by: handledBy,
				updated_at: updatedAt,
				metadata: structuredClone(metadata),
				_version: row._version + 1,
			})
			return { rowcount: 1 }
		}
		if (sql.startsWith("INSERT INTO doc.feedback_report")) {
			const [
				id,
				kind,
				message,
				,
				metadata,
				memberId,
				status,
				,
				createdAt,
				dedupeKey,
				count,
				updatedAt,
				handledBy,
			] = params as [
				string,
				string,
				string,
				unknown,
				Record<string, unknown>,
				string | null,
				string,
				unknown,
				number,
				string | null,
				number,
				number | null,
				string | null,
			]
			if (rows.has(id)) return { rowcount: 0 }
			rows.set(id, {
				id,
				kind,
				message,
				metadata: structuredClone(metadata),
				member_id: memberId,
				status,
				created_at: createdAt,
				dedupe_key: dedupeKey,
				duplicate_count: count,
				updated_at: updatedAt,
				handled_by: handledBy,
				discord_message_id: null,
				discord_thread_id: null,
				correction_id: null,
				_version: 1,
			})
			return { rowcount: 1 }
		}
		if (sql.startsWith("UPDATE doc.feedback_report SET discord_message_id")) {
			const [messageId, threadId, id] = params as [string, string | null, string]
			const row = rows.get(id)
			if (row)
				Object.assign(row, {
					discord_message_id: messageId,
					discord_thread_id: threadId,
					_version: row._version + 1,
				})
			return { rowcount: row ? 1 : 0 }
		}
		throw new Error(`Unexpected SQL in the fake: ${sql.slice(0, 60)}`)
	}
}

export function memoryRepo(w: World): TalkRepo {
	const fake = {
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
				.filter(
					(p) =>
						p.user_id === userId &&
						p.created_at >= since &&
						!p.deleted_at &&
						p.state !== "pending" &&
						p.state !== "private",
				)
				.map((p) => ({ key: `post:${p.id}`, body: p.body })),
			...[...w.reviews.values()]
				.filter(
					(r) =>
						r.user_id === userId &&
						!r.deleted_at &&
						r.state !== "pending" &&
						r.state !== "private" &&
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
		hiddenFor: async (userId, among) =>
			new Set(
				[...w.hidden]
					.filter((h) => h.startsWith(userId + "|"))
					.map((h) => h.slice(userId.length + 1))
					.filter((target) => !among || among.includes(target)),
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
		reviewImporters: async (userIds: string[]) =>
			new Set(userIds.filter((id) => w.reviewImporters.has(id))),
		pendingReviews: async (userId) =>
			[...w.reviews.values()].filter(
				(r) => r.user_id === userId && r.state === "pending" && !r.deleted_at,
			) as never,
		pendingPosts: async (userId) =>
			structuredClone(
				[...w.posts.values()].filter(
					(p) => p.user_id === userId && p.state === "pending" && !p.deleted_at,
				),
			),
		importedPostExists: async (row) =>
			[...w.posts.values()].some(
				(p) =>
					p.user_id === row.user_id &&
					p.source === row.source &&
					p.media_type === row.media_type &&
					p.tmdb_id === row.tmdb_id &&
					p.episode_tmdb_id === row.episode_tmdb_id &&
					!p.parent &&
					p.body === row.body,
			),
		memberPlaces: async (userId) => {
			const seen = new Map<string, unknown>()
			for (const p of w.posts.values())
				if (p.user_id === userId && p.state === "live" && !p.deleted_at) {
					const place = p.list_id
						? { listId: p.list_id }
						: { mediaType: p.media_type!, tmdbId: p.tmdb_id! }
					seen.set(JSON.stringify(place), place)
				}
			for (const r of w.reviews.values())
				if (r.user_id === userId && r.state === "live" && !r.deleted_at) {
					const place = { mediaType: r.media_type, tmdbId: r.tmdb_id }
					seen.set(JSON.stringify(place), place)
				}
			return [...seen.values()] as never
		},
		publishedBefore: async (mediaType, tmdbId, at, except) =>
			firstsUp(w) &&
			[...w.reviews.values()].some(
				(r) =>
					r.media_type === mediaType &&
					r.tmdb_id === tmdbId &&
					r.user_id !== except &&
					r.published_at != null &&
					r.published_at < at,
			),
		memberPublishedBefore: async (userId, at, mediaType, tmdbId) =>
			firstsUp(w) &&
			[...w.reviews.values()].some(
				(r) =>
					r.user_id === userId &&
					!(r.media_type === mediaType && r.tmdb_id === tmdbId) &&
					r.published_at != null &&
					r.published_at < at,
			),
		claimFirst: async (row) => {
			firstsUp(w)
			const k = key(row.scope, row.subject)
			if (w.firsts.has(k)) return false
			w.firsts.set(k, structuredClone(row))
			return true
		},
		endFirsts: async (userId, mediaType, tmdbId, at) => {
			firstsUp(w)
			for (const row of w.firsts.values())
				if (
					row.user_id === userId &&
					row.media_type === mediaType &&
					row.tmdb_id === tmdbId &&
					row.ended_at == null
				)
					row.ended_at = at
		},
		deleteMember: async (userId) => {
			for (const [k, row] of w.firsts)
				if (row.scope === "member" && row.subject === userId) w.firsts.delete(k)
				else if (row.user_id === userId)
					Object.assign(row, { user_id: "", ended_at: row.ended_at ?? w.clock })
			for (const [k, r] of w.reactions) if (r.user_id === userId) w.reactions.delete(k)
			for (const p of w.posts.values())
				if (p.user_id === userId)
					Object.assign(p, { body: "", deleted_at: p.deleted_at ?? w.clock })
		},
	} satisfies Partial<TalkRepo>
	// Only what the store calls; the rest of the live repo stays out of the fixture.
	return fake as unknown as TalkRepo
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
		reports: new Map(),
		staff: [],
		discordDown: false,
		joined: new Map(),
		reviewImporters: new Set(),
		invalidated: [],
		firsts: new Map(),
		credited: [],
		reactionClaims: [],
		publications: [],
		...over,
	}
}

/** Remix's node package doesn't bundle as ESM; tests answer with the platform's own Response.json. */
export const REMIX_STUB = {
	name: "remix-json-stub",
	setup(builder: { onResolve: Function; onLoad: Function }) {
		builder.onResolve({ filter: /^@remix-run\/node$/ }, () => ({
			path: "remix-node",
			namespace: "stub",
		}))
		builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
			contents: "export const json = (data, init) => Response.json(data, init)",
		}))
	},
}

let bundled: Promise<{ createTalkStore: typeof createTalkStore }> | undefined
async function load() {
	bundled ??= build({
		entryPoints: ["./app/server/talk/store.server.ts"],
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
		plugins: [REMIX_STUB],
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
		activityOwner: async (_, target) => (target === "activity:ana:rated:movie:10" ? "ana" : null),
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
		reports: createTalkReports(feedbackSql(w)),
		staff: async (report, duplicate, extra) => {
			if (w.discordDown) throw new Error("Discord answered 503")
			w.staff.push(structuredClone({ report, duplicate, memberHandle: extra?.memberHandle }))
			const n = w.staff.length
			return {
				id: `90000000000000000${n}`,
				channel_id: duplicate?.threadId ?? `80000000000000000${n}`,
			}
		},
		invalidate: async (place) => void w.invalidated.push(place),
		credit: (userId) => void w.credited.push(userId),
		claimActivity: async (owner, actor, target) => {
			if (w.claimError) throw w.claimError
			w.reactionClaims.push([owner, actor, target])
		},
		published: (r) => void w.publications.push([r.user_id, r.media_type, r.tmdb_id].join(":")),
		member: async (userId) => ({
			handle: userId === "nohandle" ? null : userId,
			joinedAt: w.joined.get(userId) ?? null,
		}),
	}
	return createTalkStore(deps)
}

export const status = (n: number) => (e: unknown) => e instanceof Response && e.status === n
