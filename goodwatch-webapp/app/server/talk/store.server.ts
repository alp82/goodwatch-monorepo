// Talk's writes (spec, sections 1–6): post, edit, delete, react, hide, the author's spoiler controls, reviews, the
// imported-review answers, the held retries and account deletion. Every write goes through the gate, blocks, limits
// and the check before anything is stored as live. I/O comes in through `deps`, so tests run on an in-memory copy.
import {
	type Audience,
	HELD_COPY,
	LIMITS,
	MIN_WORDS,
	countWords,
	type MediaType,
	PUBLISH_BATCH,
	type Outcome,
	type PostKind,
	REFUSAL_COPY,
	type Refusal,
	SHOUT_HOLD_MS,
	type Spoiler,
	codeSteps,
	firstSubject,
	isHelpful,
	isOneEmoji,
	isRefusedReaction,
	isShouting,
	parseAudience,
	parseTarget,
	postTarget,
	listCommentAllowed,
	reviewTarget,
	sameText,
	ulid,
} from "~/domain/talk"
import { missingActivityClaims } from "../badges/activity-claims"
import type { GateFailure } from "~/domain/community"
import { type CheckResult, type Reader, askJev, checkText } from "./check.server"
import type { PostRow, ReviewRow, TalkRepo } from "./repo.server"
import type { TalkActivity, TalkScope } from "./events.server"
import {
	BLOCKED_KEY,
	type MemberFacts,
	type StaffPost,
	type TalkReports,
	createModeration,
	fail,
} from "./moderation.server"

export type Member = { id: string; email_confirmed_at?: string | null }

export interface TalkDeps {
	repo: TalkRepo
	activityOwner: (viewer: string, target: string, proof?: string) => Promise<string | null>
	gate: (me: Member) => Promise<{ ok: true } | GateFailure>
	blockedEitherWay: (a: string, b: string) => Promise<boolean>
	enforce: (
		name: string,
		userId: string,
		windows: readonly { limit: number; seconds: number }[],
		message: string,
	) => Promise<void>
	read: Reader
	emit: (event: TalkActivity) => Promise<void>
	capture: (userId: string, event: string, properties?: Record<string, unknown>) => void
	now: () => number
	later: (fn: () => void, ms: number) => void
	/** feedback_report rows of kind talk: reports, spam holds and the staff's decisions on them. */
	reports: TalkReports
	/** The staff Discord forum (postDiscord). */
	staff: StaffPost
	/** A member's handle and account age, for the staff thread. */
	member: MemberFacts
	/**
	 * Drops the cached guest copy of a title's or share list's Talk (the 5-minute preview and the stored title pages
	 * built from it), so words taken down don't stay in public HTML and its Review markup.
	 */
	invalidate: (place: GuestPlace) => Promise<void>
	/** Counts a member's badges once their minute closes: a First review with a score is Coming for you. */
	credit: (userId: string) => void
	claimActivity: (owner: string, reactor: string, target: string) => Promise<void>
	published: (
		review: { user_id: string; media_type: MediaType; tmdb_id: number },
		at: number,
	) => void
}

/** A place whose Talk has a cached guest copy: a title (its own stream, not an episode's) or a share list. */
export type GuestPlace = { mediaType: MediaType; tmdbId: number } | { listId: string }

/** Where a post shows to guests; null for an episode's discussion, which has no guest copy. */
export const guestPlaceOf = (row: {
	list_id: string | null
	media_type: MediaType | null
	tmdb_id: number | null
	episode_tmdb_id: number | null
}): GuestPlace | null =>
	row.list_id
		? { listId: row.list_id }
		: row.media_type && row.tmdb_id && row.episode_tmdb_id == null
			? { mediaType: row.media_type, tmdbId: row.tmdb_id }
			: null

/** Titles only take reviews and replies. Standalone comments belong to episodes or lists. */
export type Place =
	| {
			mediaType: "show"
			tmdbId: number
			episode: { tmdbId: number; season: number; number: number }
	  }
	| { listId: string }

export type WriteResult =
	| { ok: false; reason: Refusal; message: string }
	| {
			ok: true
			target: string
			state: "live" | "held" | "private"
			spoiler: Spoiler
			message?: string
			held?: keyof typeof HELD_COPY
	  }

/** An imported review to answer by its score, or an imported comment by its post id. */
export type ImportedItem = { mediaType: MediaType; tmdbId: number } | { post: string }

/** Review states that are out in Talk, which imports and their Undo never change. */
const PUBLISHED = new Set(["live", "held", "hidden"])

/** How long past its hold a shouting post waits before the minute job assumes its timer was lost. */
const LOST_TIMER_MS = 60_000

function missing(): never {
	return fail(404, "Not found")
}

const toScope = (row: PostRow): TalkScope =>
	row.list_id
		? { listId: row.list_id }
		: {
				mediaType: row.media_type!,
				tmdbId: row.tmdb_id!,
				episodeTmdbId: row.episode_tmdb_id,
				seasonNumber: row.season_number,
				episodeNumber: row.episode_number,
			}

export function createTalkStore(deps: TalkDeps) {
	const { repo } = deps

	/** Never fails the write: a missed clear only means the old copy lives out its few minutes. */
	async function clear(place: GuestPlace | null) {
		if (place) await deps.invalidate(place).catch(() => {})
	}

	async function checkGate(me: Member) {
		const gate = await deps.gate(me)
		if (!gate.ok) {
			deps.capture(me.id, "talk gate shown", { missing: gate.missing })
			fail(403, "Talk opens after 10 scored titles.", { gate })
		}
	}
	async function mayPost(me: Member, kind: PostKind | "publish") {
		await checkGate(me)
		const until = Number(await repo.setting(me.id, BLOCKED_KEY))
		if (until > deps.now())
			fail(
				403,
				`You can post again on ${new Date(until).toLocaleDateString("en-US", { month: "long", day: "numeric" })}.`,
				{
					blockedUntil: until,
				},
			)
		await deps.enforce(
			"talk-" + kind,
			me.id,
			LIMITS[kind],
			kind === "review"
				? "You've edited a lot of reviews today. Try again tomorrow."
				: kind === "publish"
					? "You've published a lot today. Try again tomorrow."
					: "You've posted a lot. Try again later.",
		)
	}

	async function isRepeat(me: string, text: string, self?: string) {
		const mine = sameText(text)
		const recent = await repo.recentTexts(me, deps.now() - 86_400_000)
		return recent.some((row) => row.key !== self && sameText(row.body) === mine)
	}

	async function check(me: string, text: string, kind: PostKind, title: string, self?: string) {
		const { outcome, result, step } = await checkText({
			text,
			kind,
			title,
			repeat: () => isRepeat(me, text, self),
			read: deps.read,
			now: () => new Date(deps.now()),
		})
		if (outcome.kind === "refused")
			deps.capture(me, "talk refused", { reason: outcome.reason, kind })
		return { outcome, result, more: step.ok ? undefined : step.more }
	}

	/** The code steps (length, links) before any read or limit: a refusal costs nothing and keeps the text in the box. */
	function early(me: string, text: string, kind: PostKind): WriteResult | null {
		const step = codeSteps(text, kind)
		if (step.ok) return null
		deps.capture(me, "talk refused", { reason: step.reason, kind })
		return { ok: false, reason: step.reason, message: REFUSAL_COPY[step.reason](kind, step.more) }
	}

	function refusal(
		outcome: Extract<Outcome, { kind: "refused" }>,
		kind: PostKind,
		more?: number,
	): WriteResult {
		return { ok: false, reason: outcome.reason, message: REFUSAL_COPY[outcome.reason](kind, more) }
	}

	/**
	 * Where the outcome leaves a post: state, who holds it, cover. A staff cover and the author's own cover always
	 * stand, through edits too.
	 */
	function placement(
		outcome: Exclude<Outcome, { kind: "refused" }>,
		authorSpoiler: boolean,
		staffCover = false,
	) {
		const kept: Spoiler | null = staffCover ? "staff" : authorSpoiler ? "author" : null
		if (outcome.kind === "held")
			return {
				state: "held" as const,
				hidden_by: outcome.why === "shouting" ? "shout" : outcome.why,
				spoiler: kept ?? ("none" as Spoiler),
			}
		return {
			state: "live" as const,
			hidden_by: null,
			spoiler: kept ?? ((outcome.spoiler ? "check" : "none") as Spoiler),
		}
	}

	/** Staff hear about every post the check holds as spam, in a thread with Release and Hide. */
	async function afterPlaced(target: string, placed: { hidden_by: string | null }) {
		if (placed.hidden_by === "spam") await moderation.held(target)
	}

	function scheduleShout(id: string) {
		deps.later(() => {
			void releaseShout(id).catch(() => {})
		}, SHOUT_HOLD_MS)
	}

	async function releaseShout(id: string) {
		const row = await repo.getPost(id)
		if (!row || row.state !== "held" || row.hidden_by !== "shout" || row.deleted_at) return
		await repo.updatePost(id, { state: "live", hidden_by: null, hidden_at: null })
		await announce(row)
	}

	/** The Inbox lines for a post that just went live. */
	async function announce(row: PostRow) {
		if (row.parent) {
			const owner = await ownerOf(row.parent)
			if (owner)
				await deps.emit({
					kind: "reply",
					userId: owner,
					actorId: row.user_id,
					target: row.parent,
					reply: postTarget(row.id),
					scope: toScope(row),
				})
		} else if (row.list_id) {
			const list = await repo.getList(row.list_id)
			if (list)
				await deps.emit({
					kind: "list-comment",
					userId: list.user_id,
					actorId: row.user_id,
					listId: row.list_id,
					comment: postTarget(row.id),
				})
		}
	}

	async function ownerOf(target: string) {
		const parsed = parseTarget(target)
		if (!parsed) return null
		if (parsed.kind === "review") return parsed.userId
		return (await repo.getPost(parsed.id))?.user_id ?? null
	}

	async function reactionTarget(me: Member, target: string, proof?: string) {
		if (!target.startsWith("activity:")) return liveTarget(me.id, target)
		await checkGate(me)
		const author = await deps.activityOwner(me.id, target, proof)
		if (!author || author === me.id || (await deps.blockedEitherWay(me.id, author))) missing()
		return { author, on: "activity" as const, scope: { activity: target } }
	}

	/** The live thing a reply or reaction points at, with its author and place. Hidden from a blocked member. */
	async function liveTarget(me: string, target: string) {
		const parsed = parseTarget(target)
		if (!parsed) fail(400, "Invalid request")
		if (parsed.kind === "review") {
			const review = await repo.getReview(parsed.userId, parsed.mediaType, parsed.tmdbId)
			if (!review || review.deleted_at || review.state !== "live") missing()
			if (await deps.blockedEitherWay(me, review.user_id)) missing()
			return {
				author: review.user_id,
				on: "review" as const,
				scope: {
					mediaType: review.media_type,
					tmdbId: review.tmdb_id,
					episodeTmdbId: null,
					seasonNumber: null,
					episodeNumber: null,
				},
				post: null,
			}
		}
		const post = await repo.getPost(parsed.id)
		if (!post || post.deleted_at || post.state !== "live") missing()
		if (await deps.blockedEitherWay(me, post.user_id)) missing()
		if (post.list_id) await openList(me, post.list_id, false)
		return {
			author: post.user_id,
			on: post.parent
				? ("reply" as const)
				: post.list_id
					? ("list comment" as const)
					: ("comment" as const),
			scope: toScope(post),
			post,
		}
	}

	/** A share list takes comments while it isn't private and its maker's Who can comment lets this member. */
	async function openList(me: string, listId: string, writing: boolean) {
		const list = await repo.getList(listId)
		if (!list || list.visibility === "private") missing()
		if (await deps.blockedEitherWay(me, list.user_id)) missing()
		if (!writing) return list
		const audience = parseAudience(list.comments)
		if (!listCommentAllowed(audience, await repo.follows(list.user_id, me), list.user_id === me))
			fail(
				403,
				audience === "off"
					? "Comments are off on this list."
					: "Only people the maker follows can comment here.",
			)
		return list
	}

	async function titleOf(place: GuestPlace) {
		if ("listId" in place) return (await repo.getList(place.listId))?.title ?? "a share list"
		return (await repo.titleName(place.mediaType, place.tmdbId)) ?? "this title"
	}

	/**
	 * A review just went live for the first time (its published_at was set now): settle its chips (badges spec, First
	 * review chip). Only reviews that went live after this tracking shipped can claim: if another review on the title,
	 * or another of this member's, went live earlier, nothing is guessed. Two at the same instant both try, and the
	 * primary key lets one win.
	 */
	async function firstLiveReview(
		review: { user_id: string; media_type: MediaType; tmdb_id: number },
		publishedAt: number,
		scored: boolean,
	) {
		deps.published(review, publishedAt)
		// The chips ride on the review, never hold it up: a missing table or a Crate hiccup means no chip, logged.
		try {
			return await claimFirsts(review, publishedAt, scored)
		} catch (error) {
			console.warn("First review chips skipped:", (error as Error)?.message)
			return { first_on_title: false, new_here: false }
		}
	}

	async function claimFirsts(
		review: { user_id: string; media_type: MediaType; tmdb_id: number },
		publishedAt: number,
		scored: boolean,
	) {
		const { user_id: userId, media_type: mediaType, tmdb_id: tmdbId } = review
		const claim = (scope: "title" | "member", subject: string) =>
			repo.claimFirst({
				scope,
				subject,
				user_id: userId,
				media_type: mediaType,
				tmdb_id: tmdbId,
				published_at: publishedAt,
				scored,
				claimed_at: deps.now(),
				ended_at: null,
			})
		const onTitle =
			!(await repo.publishedBefore(mediaType, tmdbId, publishedAt, userId)) &&
			(await claim("title", firstSubject(mediaType, tmdbId)))
		const newHere =
			!(await repo.memberPublishedBefore(userId, publishedAt, mediaType, tmdbId)) &&
			(await claim("member", userId))
		if (onTitle && scored) deps.credit(userId)
		return { first_on_title: onTitle, new_here: newHere }
	}

	/** A review was deleted: end its chips. Like claiming, this never fails the deletion. */
	async function endFirsts(userId: string, mediaType: MediaType, tmdbId: number) {
		await repo
			.endFirsts(userId, mediaType, tmdbId, deps.now())
			.catch((error) => console.warn("First review chips not ended:", (error as Error)?.message))
	}

	const moderation = createModeration({ deps, liveTarget, announce, clear, firstLiveReview })

	return {
		/** A comment on a place, or a reply when `parent` is set (then the place comes from the parent). */
		async post(
			me: Member,
			input: { place?: Place; parent?: string; text: string; spoiler?: boolean; source?: string },
		): Promise<WriteResult> {
			const kind: PostKind = input.parent ? "reply" : "comment"
			const refusedEarly = early(me.id, input.text, kind)
			if (refusedEarly) return refusedEarly
			let row: Omit<PostRow, "body" | "spoiler" | "state" | "check_result" | "hidden_by">
			let title: string
			if (input.parent) {
				const parent = await liveTarget(me.id, input.parent)
				if (parent.on === "reply") fail(400, "Reply to the original post instead.")
				const scope = parent.scope
				// A reply on a share list is a comment there too: the maker's Who can comment applies.
				if ("listId" in scope) await openList(me.id, scope.listId, true)
				row = blankRow(me.id, deps.now(), input.source)
				row.parent = input.parent
				if ("listId" in scope) row.list_id = scope.listId
				else
					Object.assign(row, {
						media_type: scope.mediaType,
						tmdb_id: scope.tmdbId,
						episode_tmdb_id: scope.episodeTmdbId,
						season_number: scope.seasonNumber,
						episode_number: scope.episodeNumber,
					})
				title =
					"listId" in scope
						? await titleOf({ listId: scope.listId })
						: await titleOf({ mediaType: scope.mediaType, tmdbId: scope.tmdbId })
			} else {
				const place = input.place
				if (!place || (!("listId" in place) && (place.mediaType !== "show" || !place.episode)))
					fail(400, "Invalid discussion")
				if ("listId" in place) await openList(me.id, place.listId, true)
				row = blankRow(me.id, deps.now(), input.source)
				if ("listId" in place) row.list_id = place.listId
				else
					Object.assign(row, {
						media_type: place.mediaType,
						tmdb_id: place.tmdbId,
						episode_tmdb_id: place.episode.tmdbId,
						season_number: place.episode.season,
						episode_number: place.episode.number,
					})
				title = await titleOf(place)
			}
			await mayPost(me, kind)
			const { outcome, result, more } = await check(me.id, input.text, kind, title)
			if (outcome.kind === "refused") return refusal(outcome, kind, more)
			const placed = placement(outcome, Boolean(input.spoiler))
			const stored: PostRow = {
				...row,
				body: input.text.trim(),
				...placed,
				hidden_at: placed.state === "held" ? deps.now() : null,
				check_result: result as unknown as Record<string, unknown>,
			}
			await repo.insertPost(stored)
			if (placed.hidden_by === "shout") scheduleShout(stored.id)
			if (placed.state === "live") await announce(stored)
			await afterPlaced(postTarget(stored.id), placed)
			deps.capture(me.id, "talk posted", {
				kind,
				scope: stored.list_id ? "list" : stored.episode_tmdb_id ? "episode" : "title",
				verdict: result.verdict + (result.why ? `:${result.why}` : ""),
				words: input.text.trim().split(/\s+/).length,
				media_type: stored.media_type,
				tmdb_id: stored.tmdb_id,
			})
			return written(postTarget(stored.id), placed, outcome)
		},

		/** Edit your own comment or reply: the check runs again, and the post shows "edited". */
		async edit(me: Member, id: string, text: string, spoiler?: boolean): Promise<WriteResult> {
			const row = await repo.getPost(id)
			if (!row || row.deleted_at || row.user_id !== me.id) missing()
			if (row.state === "hidden") fail(403, "Hidden by GoodWatch after a report.")
			const kind: PostKind = row.parent ? "reply" : "comment"
			const refusedEarly = early(me.id, text, kind)
			if (refusedEarly) return refusedEarly
			await mayPost(me, kind)
			const title = row.list_id
				? await titleOf({ listId: row.list_id })
				: await titleOf({ mediaType: row.media_type!, tmdbId: row.tmdb_id! })
			const { outcome, result, more } = await check(me.id, text, kind, title, postTarget(id))
			if (outcome.kind === "refused") return refusal(outcome, kind, more)
			const placed = placement(
				outcome,
				spoiler ?? row.spoiler === "author",
				row.spoiler === "staff",
			)
			const wasLive = row.state === "live"
			// Editing an imported comment that waits (or was kept private) is its member's Publish: not an edit.
			const imported = row.state === "pending" || row.state === "private"
			await repo.updatePost(id, {
				body: text.trim(),
				...placed,
				hidden_at: placed.state === "held" ? deps.now() : null,
				check_result: result as unknown as Record<string, unknown>,
				...(imported ? { created_at: deps.now() } : { edited_at: deps.now() }),
			})
			if (placed.hidden_by === "shout") scheduleShout(id)
			if (wasLive) await clear(guestPlaceOf(row))
			if (!wasLive && placed.state === "live") await announce({ ...row, ...placed })
			await afterPlaced(postTarget(id), placed)
			deps.capture(me.id, "talk edited", { kind })
			return written(postTarget(id), placed, outcome)
		},

		/** Soft delete. A deleted comment with live replies leaves "Deleted comment" above them. */
		async remove(me: Member, target: string) {
			const parsed = parseTarget(target)
			if (!parsed) fail(400, "Invalid request")
			if (parsed.kind === "review") {
				if (parsed.userId !== me.id) missing()
				const review = await repo.getReview(me.id, parsed.mediaType, parsed.tmdbId)
				if (!review || review.deleted_at) missing()
				await repo.putReview({ ...review, deleted_at: deps.now() })
				await endFirsts(me.id, parsed.mediaType, parsed.tmdbId)
				await repo.writeReviewText(me.id, parsed.mediaType, parsed.tmdbId, null)
				await clear({ mediaType: parsed.mediaType, tmdbId: parsed.tmdbId })
				deps.capture(me.id, "talk deleted", { kind: "review" })
				return { deleted: true }
			}
			const row = await repo.getPost(parsed.id)
			if (!row || row.deleted_at || row.user_id !== me.id) missing()
			await repo.updatePost(parsed.id, { deleted_at: deps.now() })
			await clear(guestPlaceOf(row))
			if (row.parent) {
				const owner = await ownerOf(row.parent)
				if (owner)
					await deps.emit({
						kind: "reply-removed",
						userId: owner,
						actorId: me.id,
						target: row.parent,
						reply: target,
					})
			} else if (row.list_id) {
				const list = await repo.getList(row.list_id)
				if (list)
					await deps.emit({
						kind: "list-comment-removed",
						userId: list.user_id,
						actorId: me.id,
						listId: row.list_id,
						comment: target,
					})
			}
			deps.capture(me.id, "talk deleted", { kind: row.parent ? "reply" : "comment" })
			return { deleted: true }
		},

		/** One emoji per member per post: a new one switches, the same one (or null) takes it back. */
		async react(me: Member, target: string, emoji: string | null, proof?: string) {
			if (emoji !== null && !isOneEmoji(emoji)) fail(400, "Pick one emoji.")
			if (emoji && isRefusedReaction(emoji))
				fail(422, "That one reads like a dig at someone. Pick another.")
			const live = await reactionTarget(me, target, proof)
			const current = await repo.getReaction(target, me.id)
			const next = emoji && current?.reaction !== emoji ? emoji : null
			if (next) {
				await deps.enforce(
					"talk-reaction",
					me.id,
					LIMITS.reaction,
					"You've reacted a lot. Try again later.",
				)
				// Reserve first. A committed reaction would turn a retry into a switch or removal.
				// A reservation alone earns nothing: the count also requires a live reaction.
				if (!current && live.on === "activity") {
					try {
						await deps.claimActivity(live.author, me.id, target)
					} catch (error) {
						if (!missingActivityClaims(error)) {
							console.warn("Activity badge claim unavailable")
							fail(503, "Couldn't save your reaction. Try again.")
						}
					}
				}
				await repo.putReaction({
					target,
					user_id: me.id,
					reaction: next,
					target_user_id: live.author,
					created_at: deps.now(),
				})
				await deps.emit({
					kind: "reaction",
					userId: live.author,
					actorId: me.id,
					target,
					reaction: next,
					scope: live.scope,
				})
				deps.capture(me.id, "talk reacted", { emoji: next, helpful: isHelpful(next), on: live.on })
			} else if (current) {
				await repo.deleteReaction(target, me.id)
				await deps.emit({ kind: "reaction-removed", userId: live.author, actorId: me.id, target })
			}
			return { reaction: next }
		},

		/** Hide for me, undoable. Any post but your own. */
		async hide(me: Member, target: string, on: boolean) {
			if (!parseTarget(target)) fail(400, "Invalid request")
			if (on) await deps.enforce("talk-hide", me.id, LIMITS.hide, "Try again tomorrow.")
			await repo.setHidden(me.id, target, on)
			if (on)
				deps.capture(me.id, "talk hidden for me", {
					kind: target.startsWith("review:") ? "review" : "comment",
				})
			return { hidden: on }
		},

		/** Report a post (sign-in only, 20 a day): hidden for the reporter, sent to the staff thread. */
		report: moderation.report,

		/** A staff press in a post's Discord thread: Keep, Cover, Hide, Block or Release. */
		decide: moderation.decide,

		/** Undo a staff decision from the thread. */
		undo: moderation.undo,

		/** The author marks their own post a spoiler, or undoes the check's cover ("It isn't a spoiler"). */
		async setSpoiler(me: Member, target: string, on: boolean) {
			const parsed = parseTarget(target)
			if (!parsed) fail(400, "Invalid request")
			const undo = (current: Spoiler, result: Record<string, unknown> | null) => {
				// A staff cover stays: the author can't take it off, nor swap it for their own cover and then remove that.
				if (current === "staff") {
					if (on) return { spoiler: current, check_result: result }
					fail(403, "GoodWatch covered this after a report.")
				}
				if (on) return { spoiler: "author" as Spoiler, check_result: result }
				return {
					spoiler: "none" as Spoiler,
					check_result:
						current === "check"
							? { ...(result ?? {}), undone_by_author: new Date(deps.now()).toISOString() }
							: result,
				}
			}
			if (parsed.kind === "review") {
				if (parsed.userId !== me.id) missing()
				const review = await repo.getReview(me.id, parsed.mediaType, parsed.tmdbId)
				if (!review || review.deleted_at) missing()
				await repo.putReview({ ...review, ...undo(review.spoiler, review.check_result) })
				if (on) await clear({ mediaType: parsed.mediaType, tmdbId: parsed.tmdbId })
			} else {
				const row = await repo.getPost(parsed.id)
				if (!row || row.deleted_at || row.user_id !== me.id) missing()
				await repo.updatePost(parsed.id, undo(row.spoiler, row.check_result))
				if (on) await clear(guestPlaceOf(row))
			}
			return { spoiler: on }
		},

		async myReview(userId: string | null, mediaType: MediaType, tmdbId: number) {
			if (!userId) return null
			const row = await repo.getReview(userId, mediaType, tmdbId)
			if (!row?.review || row.deleted_at) return null
			return {
				text: row.review,
				spoiler: row.spoiler === "author",
				state: row.state,
				updatedAt: Number(row.edited_at ?? row.published_at ?? row.created_at),
			}
		},

		/**
		 * Write or change your title review, with or without a score; empty text takes it down. Refused text isn't saved ("Not saved: …"),
		 * the score stays as it is. Short notes stay private. Longer reviews go through the publication check.
		 */
		async saveReview(
			me: Member,
			input: {
				mediaType: MediaType
				tmdbId: number
				text: string
				spoiler?: boolean
				scoredOwner?: string
				/** The writer chose a private note: it stays private whatever the word count. */
				private?: boolean
			},
		): Promise<WriteResult | { ok: true; removed: true }> {
			const createOnly = input.scoredOwner !== undefined
			if (createOnly && input.scoredOwner !== me.id)
				fail(403, "Your account changed. Reload before posting.")
			const scored = await repo.getScore(me.id, input.mediaType, input.tmdbId)
			const changed = "Your score or review changed. Check this title on Scores."
			if (createOnly && (scored?.score == null || scored.review?.trim() || !input.text.trim()))
				fail(409, changed)
			const existing = await repo.getReview(me.id, input.mediaType, input.tmdbId)
			if (!input.text.trim()) {
				if (existing && !existing.deleted_at) {
					await repo.putReview({ ...existing, deleted_at: deps.now() })
					await endFirsts(me.id, input.mediaType, input.tmdbId)
				}
				await repo.writeReviewText(me.id, input.mediaType, input.tmdbId, null)
				if (existing?.state === "live" && !existing.deleted_at)
					await clear({ mediaType: input.mediaType, tmdbId: input.tmdbId })
				return { ok: true, removed: true }
			}
			// Like a post's edit: staff hid it, so new words can't bring it back (taking it down above still can).
			if (existing && !existing.deleted_at && existing.state === "hidden")
				fail(403, "Hidden by GoodWatch after a report.")
			const refusedEarly = early(me.id, input.text, "review")
			if (refusedEarly) return refusedEarly
			await mayPost(me, "review")
			const target = reviewTarget(me.id, input.mediaType, input.tmdbId)
			const now = deps.now()
			const wasLive = existing?.state === "live" && !existing.deleted_at
			const author = input.spoiler ?? existing?.spoiler === "author"
			const staff = existing?.spoiler === "staff" && !existing.deleted_at
			const base = {
				user_id: me.id,
				media_type: input.mediaType,
				tmdb_id: input.tmdbId,
				source: existing?.source ?? "web",
				written_at: existing?.written_at ?? null,
				created_at: existing?.created_at ?? now,
				edited_at: existing ? now : null,
				deleted_at: null,
			}
			const writeText = async () => {
				const stored = await repo.writeReviewText(
					me.id,
					input.mediaType,
					input.tmdbId,
					input.text.trim(),
					createOnly,
				)
				if (!stored) fail(409, changed)
			}
			if (input.private || countWords(input.text) < MIN_WORDS) {
				const spoiler: Spoiler = staff ? "staff" : author ? "author" : "none"
				// Visibility and words are separate writes. Withdraw an existing review before changing its words.
				const note: ReviewRow = {
					...base,
					state: "private",
					spoiler,
					published_at: existing?.published_at ?? null,
					check_result: null,
					hidden_at: null,
					hidden_by: null,
				}
				if (existing && !existing.deleted_at) {
					await repo.putReview(note)
					if (wasLive) await clear({ mediaType: input.mediaType, tmdbId: input.tmdbId })
					await writeText()
				} else {
					await writeText()
					await repo.putReview(note)
				}
				return { ok: true, target, state: "private", spoiler }
			}
			const { outcome, result, more } = await check(
				me.id,
				input.text,
				"review",
				await titleOf({ mediaType: input.mediaType, tmdbId: input.tmdbId }),
				target,
			)
			if (outcome.kind === "refused") return refusal(outcome, "review", more)
			const placed = placement(outcome, author, staff)
			const firstLive = placed.state === "live" && !existing?.published_at
			await writeText()
			await repo.putReview({
				...base,
				...placed,
				published_at: existing?.published_at ?? (placed.state === "live" ? now : null),
				check_result: result as unknown as Record<string, unknown>,
				edited_at: wasLive ? now : (existing?.edited_at ?? null),
				hidden_at: placed.state === "held" ? now : null,
			})
			const firsts = firstLive
				? await firstLiveReview(
						{ user_id: me.id, media_type: input.mediaType, tmdb_id: input.tmdbId },
						now,
						scored?.score != null,
					)
				: null
			await afterPlaced(target, placed)
			if (wasLive) await clear({ mediaType: input.mediaType, tmdbId: input.tmdbId })
			deps.capture(me.id, "talk posted", {
				kind: "review",
				scope: "title",
				verdict: result.verdict + (result.why ? `:${result.why}` : ""),
				words: input.text.trim().split(/\s+/).length,
				media_type: input.mediaType,
				tmdb_id: input.tmdbId,
			})
			if (firstLive || (!wasLive && placed.state === "live"))
				deps.capture(me.id, "review saved", {
					tmdb_id: input.tmdbId,
					media_type: input.mediaType,
					source: "web",
					...firsts,
				})
			return written(target, placed, outcome)
		},

		/** The member's imported reviews still waiting for Publish or Keep private (Q96). */
		pending: (me: Member) => repo.pendingReviews(me.id),

		/** The member's imported comments still waiting for Publish or Keep private (Q96). */
		pendingComments: (me: Member) => repo.pendingPosts(me.id),

		/**
		 * Publish or keep private imported reviews and comments. Each published one passes the check first; one that
		 * fails stays pending with the check's words for its member. Ignoring the prompt never calls this.
		 */
		async answerImported(
			me: Member,
			items: ImportedItem[],
			answer: "publish" | "private",
			where: "import" | "talk" | "scores",
		) {
			const results: { target: string; ok: boolean; message?: string; state: string }[] = []
			if (answer === "publish" && items.length > PUBLISH_BATCH)
				fail(400, `Publish up to ${PUBLISH_BATCH} at a time.`)
			const kept = items.slice(0, 5000)
			const posts = kept.filter((item): item is { post: string } => "post" in item)
			const reviews = kept.filter(
				(item): item is { mediaType: MediaType; tmdbId: number } => !("post" in item),
			)
			if (answer === "publish" && kept.length) await mayPost(me, "publish")
			for (const item of posts) {
				const row = await repo.getPost(item.post)
				const target = postTarget(item.post)
				if (
					!row ||
					row.user_id !== me.id ||
					row.deleted_at ||
					row.parent ||
					(row.state !== "pending" && row.state !== "private")
				)
					continue
				if (answer === "private") {
					await repo.updatePost(row.id, { state: "private" })
					results.push({ target, ok: true, state: "private" })
					continue
				}
				const title = row.list_id
					? await titleOf({ listId: row.list_id })
					: await titleOf({ mediaType: row.media_type!, tmdbId: row.tmdb_id! })
				const { outcome, result, more } = await check(me.id, row.body, "comment", title, target)
				if (outcome.kind === "refused") {
					await repo.updatePost(row.id, {
						check_result: result as unknown as Record<string, unknown>,
					})
					results.push({
						target,
						ok: false,
						message: REFUSAL_COPY[outcome.reason]("comment", more),
						state: row.state,
					})
					continue
				}
				const placed = placement(outcome, row.spoiler === "author")
				const now = deps.now()
				// Published now: it takes its place in the stream as new, and keeps its original date in written_at.
				await repo.updatePost(row.id, {
					...placed,
					created_at: now,
					hidden_at: placed.state === "held" ? now : null,
					check_result: result as unknown as Record<string, unknown>,
				})
				if (placed.hidden_by === "shout") scheduleShout(row.id)
				await afterPlaced(target, placed)
				results.push({ target, ok: true, state: placed.state })
			}
			for (const item of reviews) {
				const review = await repo.getReview(me.id, item.mediaType, item.tmdbId)
				const target = reviewTarget(me.id, item.mediaType, item.tmdbId)
				if (
					!review ||
					review.deleted_at ||
					(review.state !== "pending" && review.state !== "private")
				)
					continue
				if (answer === "private") {
					await repo.putReview({ ...review, state: "private" })
					results.push({ target, ok: true, state: "private" })
					continue
				}
				const text = review.review ?? ""
				const { outcome, result, more } = await check(
					me.id,
					text,
					"review",
					await titleOf({ mediaType: item.mediaType, tmdbId: item.tmdbId }),
					target,
				)
				if (outcome.kind === "refused") {
					await repo.putReview({
						...review,
						check_result: result as unknown as Record<string, unknown>,
					})
					results.push({
						target,
						ok: false,
						message: REFUSAL_COPY[outcome.reason]("review", more),
						state: review.state,
					})
					continue
				}
				const placed = placement(outcome, review.spoiler === "author")
				const now = deps.now()
				await repo.putReview({
					...review,
					...placed,
					published_at: review.published_at ?? (placed.state === "live" ? now : null),
					hidden_at: placed.state === "held" ? now : null,
					check_result: result as unknown as Record<string, unknown>,
				})
				const firsts =
					placed.state === "live" && !review.published_at
						? await firstLiveReview(review, now, review.score != null)
						: null
				if (placed.state === "live")
					deps.capture(me.id, "review saved", {
						tmdb_id: item.tmdbId,
						media_type: item.mediaType,
						source: review.source,
						...firsts,
					})
				await afterPlaced(target, placed)
				results.push({ target, ok: true, state: placed.state })
			}
			deps.capture(me.id, "talk import prompt answered", {
				answer: answer === "publish" ? "publish" : "keep private",
				where,
				count: results.filter((r) => r.ok).length,
			})
			return { results }
		},

		/** The list maker's Who can comment (section 10). Off hides comments without deleting them. */
		async setListComments(me: Member, listId: string, value: Audience) {
			const list = await repo.getList(listId)
			if (!list || list.user_id !== me.id) missing()
			await repo.setListComments(listId, value === "everyone" ? null : value)
			return { comments: value }
		},

		/** The Talk row of the review on this score, without its words: what an import's Undo puts back. */
		async reviewRow(
			userId: string,
			mediaType: MediaType,
			tmdbId: number,
		): Promise<ReviewRow | null> {
			const row = await repo.getReview(userId, mediaType, tmdbId)
			if (!row) return null
			const { review: _review, score: _score, ...plain } = row
			return plain
		},

		/** Whether the review on this score is out in Talk (live, held or hidden): an import never changes it. */
		async reviewPublished(userId: string, mediaType: MediaType, tmdbId: number) {
			const row = await repo.getReview(userId, mediaType, tmdbId)
			return Boolean(row && !row.deleted_at && PUBLISHED.has(row.state))
		},

		/**
		 * An import wrote review text on this score (spec, section 12): it waits for its member as pending, with the
		 * source and the date it was written there. Never checked or published here; a published review is left alone.
		 */
		async importReview(
			userId: string,
			input: { mediaType: MediaType; tmdbId: number; source: string; writtenAt: number | null },
		): Promise<"pending" | "published"> {
			const existing = await repo.getReview(userId, input.mediaType, input.tmdbId)
			if (existing && !existing.deleted_at && PUBLISHED.has(existing.state)) return "published"
			const now = deps.now()
			await repo.putReview({
				user_id: userId,
				media_type: input.mediaType,
				tmdb_id: input.tmdbId,
				published_at: null,
				spoiler: "none",
				state: "pending",
				source: input.source,
				check_result: null,
				written_at: input.writtenAt,
				created_at: now,
				edited_at: null,
				deleted_at: null,
				hidden_at: null,
				hidden_by: null,
			})
			return "pending"
		},

		/**
		 * A comment an import found (TV Time, Trakt): a pending post on its episode, with its source and
		 * original date. Words already brought to the same place by the same source are kept, not doubled.
		 */
		async importComment(
			userId: string,
			input: {
				place: Extract<Place, { mediaType: "show" }>
				text: string
				source: string
				writtenAt: number | null
				spoiler?: boolean
			},
		): Promise<{ id: string } | { kept: true }> {
			const text = input.text.trim()
			if (!text || input.place.mediaType !== "show" || !input.place.episode) return { kept: true }
			const now = deps.now()
			const row: PostRow = {
				...blankRow(userId, now, input.source),
				media_type: input.place.mediaType,
				tmdb_id: input.place.tmdbId,
				episode_tmdb_id: input.place.episode.tmdbId,
				season_number: input.place.episode.season,
				episode_number: input.place.episode.number,
				written_at: input.writtenAt,
				body: text,
				spoiler: input.spoiler ? "author" : "none",
				state: "pending",
				check_result: null,
				hidden_by: null,
			}
			if (await repo.importedPostExists(row)) return { kept: true }
			await repo.insertPost(row)
			return { id: row.id }
		},

		/** Undo of an import: its comment goes while it still waits or is private; a published one stays. */
		async undoImportedComment(userId: string, id: string): Promise<"reverted" | "left"> {
			const row = await repo.getPost(id)
			if (!row || row.user_id !== userId) return "left"
			if (row.deleted_at) return "reverted"
			if (row.state !== "pending" && row.state !== "private") return "left"
			await repo.updatePost(id, { deleted_at: deps.now() })
			return "reverted"
		},

		/**
		 * Undo of an import's review: the Talk row goes back to what it was before (`before`, or none), unless the
		 * member published it since. The caller puts the earlier words back on the score.
		 */
		async undoImportedReview(
			userId: string,
			mediaType: MediaType,
			tmdbId: number,
			before: ReviewRow | null,
		): Promise<"reverted" | "left"> {
			const row = await repo.getReview(userId, mediaType, tmdbId)
			if (row && !row.deleted_at && PUBLISHED.has(row.state)) return "left"
			if (before) await repo.putReview(before)
			else if (row && !row.deleted_at) {
				const { review: _review, score: _score, ...plain } = row
				await repo.putReview({ ...plain, deleted_at: deps.now() })
			}
			return "reverted"
		},

		/** The minute job: posts held by an unanswered check get it again; shouting holds whose timer was lost go live. */
		async retryHeld() {
			const { posts, reviews } = await repo.held()
			for (const row of posts) {
				if (row.hidden_by === "shout") {
					// The posting process's own timer frees it after SHOUT_HOLD_MS; this only picks up a timer a restart lost,
					// so the two never release (and announce) the same post.
					if (deps.now() - (row.hidden_at ?? row.created_at) >= SHOUT_HOLD_MS + LOST_TIMER_MS)
						await releaseShout(row.id)
					continue
				}
				const kind: PostKind = row.parent ? "reply" : "comment"
				const title = row.list_id
					? await titleOf({ listId: row.list_id })
					: await titleOf({ mediaType: row.media_type!, tmdbId: row.tmdb_id! })
				const { outcome, result } = await askJev(
					row.body,
					kind,
					title,
					isShouting(row.body),
					deps.read,
				)
				if (outcome.kind === "held" && outcome.why === "check") continue
				if (outcome.kind === "refused") {
					// Refused after the fact: it stays with its author, never deleted (R3.2).
					await repo.updatePost(row.id, {
						hidden_by: "refused",
						check_result: result as unknown as Record<string, unknown>,
					})
					continue
				}
				const placed = placement(outcome, row.spoiler === "author")
				await repo.updatePost(row.id, {
					...placed,
					check_result: result as unknown as Record<string, unknown>,
				})
				if (placed.hidden_by === "shout") scheduleShout(row.id)
				if (placed.state === "live") await announce({ ...row, ...placed })
				await afterPlaced(postTarget(row.id), placed)
			}
			for (const review of reviews) {
				const { outcome, result } = await askJev(
					review.review ?? "",
					"review",
					await titleOf({ mediaType: review.media_type, tmdbId: review.tmdb_id }),
					false,
					deps.read,
				)
				if (outcome.kind === "held" && outcome.why === "check") continue
				if (outcome.kind === "refused") {
					await repo.putReview({
						...review,
						hidden_by: "refused",
						check_result: result as unknown as Record<string, unknown>,
					})
					continue
				}
				const placed = placement(outcome, review.spoiler === "author")
				const now = deps.now()
				await repo.putReview({
					...review,
					...placed,
					published_at: review.published_at ?? (placed.state === "live" ? now : null),
					check_result: result as unknown as Record<string, unknown>,
				})
				if (placed.state === "live" && !review.published_at)
					await firstLiveReview(review, now, review.score != null)
				await afterPlaced(reviewTarget(review.user_id, review.media_type, review.tmdb_id), placed)
			}
		},

		/**
		 * Reviews on scores with no Talk row: the web reviews written before Talk (`before`) are checked and go live at
		 * launch; any later one came from an import and waits for its member as pending (Q96).
		 */
		async adoptReviews(launchedAt: number, userId?: string) {
			const rows = await repo.reviewsWithoutRow(userId)
			// Imports wrote review text on scores long before Talk (Letterboxd, CSV): a member whose import journal holds
			// a review answers for every unclaimed review of theirs, so none of their imports goes live unasked (Q96).
			const importers = rows.length
				? await repo.reviewImporters([...new Set(rows.map((row) => row.user_id))])
				: new Set<string>()
			for (const row of rows) {
				const now = deps.now()
				const base: ReviewRow = {
					user_id: row.user_id,
					media_type: row.media_type,
					tmdb_id: row.tmdb_id,
					published_at: null,
					spoiler: "none",
					state: "pending",
					source: "import",
					check_result: null,
					written_at: row.updated_at ?? null,
					created_at: now,
					edited_at: null,
					deleted_at: null,
					hidden_at: null,
					hidden_by: null,
				}
				if ((row.updated_at ?? 0) >= launchedAt || importers.has(row.user_id)) {
					await repo.putReview(base)
					continue
				}
				const { outcome, result } = await askJev(
					row.review,
					"review",
					await titleOf({ mediaType: row.media_type, tmdbId: row.tmdb_id }),
					false,
					deps.read,
				)
				const checked = {
					...base,
					source: "web",
					check_result: result as unknown as Record<string, unknown>,
				}
				if (outcome.kind === "refused")
					await repo.putReview({ ...checked, state: "private", hidden_by: "refused" })
				else {
					const placed = placement(outcome, false)
					await repo.putReview({
						...checked,
						...placed,
						published_at: placed.state === "live" ? launchedAt : null,
						hidden_at: placed.state === "held" ? now : null,
					})
				}
			}
		},

		/** Account deletion: everything goes (repo.deleteMember), then the guest copies that showed their words. */
		async deleteMember(userId: string) {
			const places = await repo.memberPlaces(userId)
			await repo.deleteMember(userId)
			for (const place of places) await clear(place)
		},
	}
}

function blankRow(userId: string, now: number, source = "web") {
	return {
		id: ulid(now),
		user_id: userId,
		media_type: null as MediaType | null,
		tmdb_id: null as number | null,
		episode_tmdb_id: null as number | null,
		season_number: null as number | null,
		episode_number: null as number | null,
		list_id: null as string | null,
		parent: null as string | null,
		source,
		written_at: null as number | null,
		created_at: now,
		edited_at: null as number | null,
		deleted_at: null as number | null,
		hidden_at: null as number | null,
	}
}

function written(
	target: string,
	placed: { state: "live" | "held"; hidden_by: string | null; spoiler: Spoiler },
	outcome: Exclude<Outcome, { kind: "refused" }>,
): WriteResult {
	if (placed.state === "held") {
		const held = (outcome.kind === "held" ? outcome.why : "check") as keyof typeof HELD_COPY
		return {
			ok: true,
			target,
			state: "held",
			spoiler: placed.spoiler,
			held,
			message: HELD_COPY[held],
		}
	}
	return {
		ok: true,
		target,
		state: "live",
		spoiler: placed.spoiler,
		message:
			placed.spoiler === "check"
				? "Posted under a spoiler cover: it seems to tell what happens."
				: undefined,
	}
}

export type TalkStore = ReturnType<typeof createTalkStore>

export type { CheckResult }
