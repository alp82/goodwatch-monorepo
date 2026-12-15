// Talk for members (spec, section 7): GET is the reader's own stream (private, no-store, after paint); POST writes
// (post, edit, delete, react, hide, report, spoiler, review, imported). Covered words come only from /api/talk/reveal.
import { json } from "@remix-run/node"
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node"
import { z } from "zod"
import { REPORT_NOTE_MAX, REPORT_REASONS, type ReportReason, type Sort } from "~/domain/talk"
import { fromThisSite, readJsonLimited } from "~/server/profile/request.server"
import { talk } from "~/server/talk/index.server"
import { guestStreamParams } from "~/domain/talk-stream"
import { type MemberStream, memberStream } from "~/server/talk/stream.server"
import { cached } from "~/utils/cache"
import { getUserFromRequest, getUserIdFromRequest } from "~/utils/auth"

const PRIVATE = { "Cache-Control": "private, no-store" }

const placeSchema = z.union([
	z.object({
		mediaType: z.enum(["movie", "show"]),
		tmdbId: z.number().int().positive(),
		episode: z
			.object({
				tmdbId: z.number().int().positive(),
				season: z.number().int().min(0),
				number: z.number().int().min(0),
			})
			.nullish(),
	}),
	z.object({ listId: z.string().min(1).max(64) }),
])
const target = z.string().min(1).max(200)
const text = z.string().max(4000)

const body = z.discriminatedUnion("action", [
	z.object({
		action: z.literal("post"),
		place: placeSchema.optional(),
		parent: target.optional(),
		text,
		spoiler: z.boolean().optional(),
	}),
	z.object({
		action: z.literal("edit"),
		id: z.string().min(1).max(40),
		text,
		spoiler: z.boolean().optional(),
	}),
	z.object({ action: z.literal("delete"), target }),
	z.object({
		action: z.literal("react"),
		target,
		emoji: z.string().max(32).nullable(),
		proof: z.string().max(64).optional(),
	}),
	z.object({ action: z.literal("hide"), target, on: z.boolean() }),
	z.object({
		action: z.literal("report"),
		target,
		reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
		note: z.string().max(REPORT_NOTE_MAX).optional(),
	}),
	z.object({ action: z.literal("spoiler"), target, on: z.boolean() }),
	z.object({
		action: z.literal("review"),
		mediaType: z.enum(["movie", "show"]),
		tmdbId: z.number().int().positive(),
		text,
		spoiler: z.boolean().optional(),
	}),
	z.object({
		action: z.literal("imported"),
		items: z
			.array(
				z.union([
					z.object({ mediaType: z.enum(["movie", "show"]), tmdbId: z.number().int().positive() }),
					z.object({ post: z.string().min(1).max(40) }),
				]),
			)
			.max(5000),
		answer: z.enum(["publish", "private"]),
		where: z.enum(["import", "talk", "scores"]),
	}),
	z.object({
		action: z.literal("list-comments"),
		listId: z.string().min(1).max(64),
		value: z.enum(["everyone", "following", "off"]),
	}),
])

const SORTS = new Set(["best", "newest", "following"])

export async function loader({ request }: LoaderFunctionArgs) {
	const url = new URL(request.url)
	const params = url.searchParams
	const readerId = (await getUserIdFromRequest({ request })) ?? null
	const list = params.get("list")
	const type = params.get("type")
	const id = Number(params.get("id"))
	const episode = Number(params.get("episode")) || null
	if (!list && (!(type === "movie" || type === "show") || !Number.isSafeInteger(id) || id <= 0))
		return json({ error: "Invalid request" }, { status: 400, headers: PRIVATE })
	const sort = (SORTS.has(params.get("sort") ?? "") ? params.get("sort") : "best") as Sort
	const asked = {
		place: list
			? { listId: list }
			: { mediaType: type as "movie" | "show", tmdbId: id, episodeTmdbId: episode },
		sort,
		offset: Math.max(0, Math.min(100_000, Number(params.get("offset")) || 0)),
		anyway: params.get("anyway") === "1",
		coverReason: (params.get("cover") ?? "Covered until you've seen it").slice(0, 160),
		thread: params.get("thread"),
		season: Number(params.get("season")) || null,
		// Posts the reader hid in this visit, still listed so their "Hidden for you · Undo" line stays where they were.
		keep: (params.get("keep") ?? "").split(",").filter(Boolean).slice(0, 50),
	}
	// Guests read show pages' streams too (the episode chips): one shared entry per request shape, read for a minute.
	const guest = readerId ? null : guestStreamParams(asked)
	const stream = guest
		? ((await cached({
				name: "talk-guest-stream-v1",
				// Plain JSON (it goes out through json() as it is); the cache's type wants an index signature.
				target: async (shared: typeof guest) =>
					(await memberStream({ readerId: null, ...shared })) as unknown as Record<string, never>,
				params: guest,
				ttlMinutes: 1,
			})) as unknown as MemberStream)
		: await memberStream({ readerId, ...asked })
	return json(stream, { headers: PRIVATE })
}

export async function action({ request }: ActionFunctionArgs) {
	const headers = { "Cache-Control": "no-store" }
	if (request.method !== "POST") return json({ error: "Use POST" }, { status: 405, headers })
	if (!fromThisSite(request)) return json({ error: "Origin mismatch" }, { status: 403, headers })
	const user = await getUserFromRequest({ request, fresh: true })
	if (!user?.id) return json({ error: "Sign in first." }, { status: 401, headers })
	const read = await readJsonLimited(request, 64 * 1024)
	const parsed = body.safeParse(read.ok ? read.value : null)
	if (!parsed.success) return json({ error: "Invalid request" }, { status: 400, headers })
	const me = { id: user.id, email_confirmed_at: user.email_confirmed_at ?? null }
	const input = parsed.data
	try {
		const result = await (() => {
			switch (input.action) {
				case "post":
					// A stale client must never replace a member's existing review with a new comment.
					if (!input.parent && input.place && !("listId" in input.place) && !input.place.episode)
						return { ok: false, message: "Reload to write a review. Copy your text first." }
					return talk.post(me, {
						place: input.place ?? undefined,
						parent: input.parent,
						text: input.text,
						spoiler: input.spoiler,
					})
				case "edit":
					return talk.edit(me, input.id, input.text, input.spoiler)
				case "delete":
					return talk.remove(me, input.target)
				case "react":
					return talk.react(me, input.target, input.emoji, input.proof)
				case "hide":
					return talk.hide(me, input.target, input.on)
				case "report":
					return talk.report(me, {
						target: input.target,
						reason: input.reason,
						note: input.note,
					})
				case "spoiler":
					return talk.setSpoiler(me, input.target, input.on)
				case "review":
					return talk.saveReview(me, {
						mediaType: input.mediaType,
						tmdbId: input.tmdbId,
						text: input.text,
						spoiler: input.spoiler,
					})
				case "imported":
					return talk.answerImported(me, input.items, input.answer, input.where)
				case "list-comments":
					return talk.setListComments(me, input.listId, input.value)
			}
		})()
		const refused = result && typeof result === "object" && "ok" in result && result.ok === false
		return json(result, { status: refused ? 422 : 200, headers })
	} catch (error) {
		if (error instanceof Response) return error
		throw error
	}
}
