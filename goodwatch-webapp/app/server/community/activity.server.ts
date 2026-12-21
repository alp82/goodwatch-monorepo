import { createHmac } from "node:crypto"
import {
	ACTIVITY_DAYS,
	ACTIVITY_KINDS,
	activityScope,
	lastSevenDays,
	monday,
	type ActivityScope,
	combineBursts,
	type ActivityKind,
	type ActivityRow,
	type ActivityItem,
} from "~/domain/activity"
import { pills } from "~/domain/talk-stream"
import type { InboxObjectView } from "~/domain/inbox"
import { query } from "~/utils/crate"
import { badgeHue } from "~/domain/badge-colours"
import { badgePath, stepWords, stepLabel } from "~/domain/badge-moment"
import { badges, ladder } from "~/domain/badges"
import { COMMUNITY_PATHS, tasteListPath } from "~/domain/member-paths"
import {
	canSee,
	isOptedOut,
	owesProfilesStrip,
	parseVisibility,
	type ProfilePart,
} from "~/domain/profile"
import { covered, reviewTarget, talkAnchor } from "~/domain/talk"
import { reviewPreview, type FollowedProfile } from "~/domain/title-follows"
import { repo } from "~/server/talk/repo.server"
import { canonicalTitleId } from "~/utils/title-identity"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { titlePath } from "~/utils/helpers"
import { parseTitleKey, titleKey } from "~/utils/title-key"
import {
	type Event,
	snapshot,
	watchedTitles,
	currentFacts,
	onTitle,
	actorKey,
	keyOf,
} from "./activity-facts.server"
import { activityTarget, reactionCandidates, targetEvents } from "./activity-targets.server"
import { blockedEitherWay, hiddenFrom } from "./block.server"
import { followingIds } from "./follow.server"
import { profilesOf } from "./followed-profiles.server"
import { facesOf } from "./title-follows.server"

const PART_FOR_KIND: Record<ActivityKind, ProfilePart[]> = {
	rated: [],
	review: [],
	finished: ["seen", "shows"],
	list: ["lists"],
	badge: ["badges"],
}
function shared(profile: FollowedProfile, kind: ActivityKind, member: boolean) {
	if (!profile.handle || owesProfilesStrip(profile.claimedAt, profile.noticeSeen)) return false
	try {
		const visibility = parseVisibility(
			profile.visibility === undefined ? {} : JSON.parse(profile.visibility),
		)
		const sees = (part: ProfilePart) => canSee(visibility, part, member ? "member" : "guest")
		if (kind === "badge" && isOptedOut(visibility)) return false
		return sees("activity") && PART_FOR_KIND[kind].every(sees)
	} catch {
		return false
	}
}

// Keep independent budgets so a busy Everyone feed cannot crowd out older follows.
// The snapshot is newest first. Leave room for stale sources and hidden profiles.
function startPeople(ids: string[], following: Set<string>, limit: number) {
	return [
		...ids.filter((id) => following.has(id)).slice(0, limit),
		...ids.filter((id) => !following.has(id)).slice(0, limit),
	]
}

function startEvents(events: Event[], following: Set<string>) {
	const people = startPeople([...new Set(events.map((r) => r.user_id))], following, 10)
	const counts = new Map(people.map((id) => [id, 0]))
	const rows = events.filter(({ user_id }) => {
		const count = counts.get(user_id)
		if (count === undefined) return false
		counts.set(user_id, count + 1)
		return count < 5
	})
	// If the budget split a burst, show the latest title instead of an incomplete count.
	const partial = new Set(people.filter((id) => counts.get(id)! > 5))
	return { rows, partial }
}

// A second batch is only useful for missing actors. Never widen a successful
// first read, repeat episode/history or badge scans, or exceed 20 people / 100 events.
function olderEvents(events: Event[], first: Event[], found: Set<string>, following: Set<string>) {
	const people = new Set(first.map((r) => r.user_id))
	if (found.size === people.size || first.length >= 100) return []
	if ([...found].filter((id) => following.has(id)).length >= 5) return []
	const checked = new Set(first)
	const kinds = new Set(first.map((r) => r.kind))
	const groups = new Map<string, Event[]>()
	for (const r of events) {
		if (found.has(r.user_id) || checked.has(r)) continue
		if (found.size >= 5 && !following.has(r.user_id)) continue
		if (!people.has(r.user_id) && people.size >= 20) continue
		if ((r.kind === "finished" || r.kind === "badge") && kinds.has(r.kind)) continue
		people.add(r.user_id)
		if (!groups.has(r.user_id)) groups.set(r.user_id, [])
		groups.get(r.user_id)!.push(r)
	}
	const ids = startPeople([...groups.keys()], following, 20)
	const rows = new Set<Event>()
	for (let round = 0; rows.size + first.length < 100; round++) {
		const before = rows.size
		for (const id of ids) {
			const event = groups.get(id)![round]
			if (event) rows.add(event)
			if (rows.size + first.length === 100) break
		}
		if (before === rows.size) break
	}
	return events.filter((r) => rows.has(r))
}

type Options = { scope?: string | null; kinds?: ActivityKind[]; before?: string | null }
async function visibleActivity(
	viewer: string | null,
	{ scope: requested, kinds, thisWeek }: Options & { thisWeek?: boolean },
) {
	const now = Date.now()
	const [events, following, hidden] = await Promise.all([
		snapshot(now),
		viewer ? followingIds(viewer) : new Set<string>(),
		viewer ? hiddenFrom(viewer) : new Set<string>(),
	])
	const follows = [...following].filter((id) => !hidden.has(id) && id !== viewer).length
	const scope = activityScope(requested, follows, !!viewer)
	const since = thisWeek ? monday(now) : 0
	const candidates = events.filter(
		(r) =>
			r.at >= since &&
			ACTIVITY_KINDS.includes(r.kind) &&
			(!kinds?.length || kinds.includes(r.kind)) &&
			(r.user_id !== viewer || (scope === "everyone" && !thisWeek && r.kind === "review")) &&
			!hidden.has(r.user_id) &&
			(scope === "everyone" || following.has(r.user_id)),
	)
	const { rows, profiles, stored, previews, partial } = await visibleRows(
		viewer,
		candidates,
		thisWeek,
		following,
	)
	const actors = new Map([...profiles].map(([userId, p]) => [p.handle, userId]))
	return {
		partial,
		hidden,
		combined: combineBursts(rows),
		actors,
		following,
		stored,
		previews,
		scope,
		follows,
		now,
	}
}

async function visibleRows(
	viewer: string | null,
	candidates: Event[],
	thisWeek = false,
	following = new Set<string>(),
) {
	const allIds = [...new Set(candidates.map((r) => r.user_id))]
	const ids = thisWeek ? startPeople(allIds, following, 100) : allIds
	const profiles = new Map<string, FollowedProfile>()
	const stored = new Map<string, Record<string, string>>()
	for (let i = 0; i < ids.length; i += 1000) {
		const batch = await profilesOf(ids.slice(i, i + 1000))
		batch.profiles.forEach((v, k) => profiles.set(k, v))
		batch.stored.forEach((v, k) => stored.set(k, v))
	}
	const steps = new Set<string>()
	const sharedEvents = candidates.filter((r) => {
		if (r.kind === "badge") {
			const key = r.user_id + ":" + r.id
			if (stored.get(r.user_id)?.profile_badge_notice_seen !== "yes" || steps.has(key)) return false
			steps.add(key)
		}
		const profile = profiles.get(r.user_id)
		return profile && shared(profile, r.kind, !!viewer)
	})
	const selection = thisWeek
		? startEvents(sharedEvents, following)
		: { rows: sharedEvents, partial: new Set<string>() }
	const { rows, previews } = await hydrateActivity(viewer, selection.rows, profiles, thisWeek)
	if (thisWeek) {
		const handles = new Set(rows.map((r) => r.handle))
		const found = new Set([...profiles].filter(([, p]) => handles.has(p.handle)).map(([id]) => id))
		const extra = olderEvents(sharedEvents, selection.rows, found, following)
		if (extra.length) {
			const older = await hydrateActivity(viewer, extra, profiles, true)
			// Only the latest title is safe when we skipped part of an actor's history.
			for (const event of extra) selection.partial.add(event.user_id)
			rows.push(...older.rows)
			rows.sort((a, b) => b.at - a.at)
		}
	}
	return { rows, profiles, stored, previews, partial: selection.partial }
}

async function hydrateActivity(
	viewer: string | null,
	events: Event[],
	profiles: Map<string, FollowedProfile>,
	thisWeek: boolean,
) {
	const { live, cards, scores, reviews } = await currentFacts(events, thisWeek)
	const keys = live.filter(onTitle).map(keyOf)
	if (!thisWeek) for (const list of cards.values()) keys.push(...list.items.map(keyOf))
	const [titles, ignored] = await Promise.all([
		titleDisplays(keys),
		viewer && reviews.size
			? repo.hiddenFor(
					viewer,
					thisWeek
						? [...reviews.values()].map((r) => reviewTarget(r.user_id, r.media_type, r.tmdb_id))
						: undefined,
				)
			: new Set<string>(),
	])
	function item(key: number, score: number | null): ActivityItem | null {
		const info = titles.get(key)
		if (!info?.title) return null
		const { mediaType, tmdbId } = parseTitleKey(key)
		return {
			title: info.title,
			poster: info.poster,
			score,
			href: titlePath(mediaType, tmdbId, info.title),
		}
	}
	const rows: ActivityRow[] = []
	const previews = new Map<ActivityRow, { key: number; text: string }>()
	for (const event of live) {
		const { id, kind, at, user_id: userId } = event
		const handle = profiles.get(userId)!.handle
		const base = { handle, id, kind, at }
		if (kind === "list") {
			const list = cards.get(userId + ":" + id)!
			rows.push({
				...base,
				label: list.title,
				href: tasteListPath(handle, list.id),
				items: thisWeek
					? []
					: list.items.map((t) => item(keyOf(t), null)).filter((t) => t !== null),
			})
		} else if (kind === "badge") {
			const [, name, step] = id.split(":")
			const badge = badges.find((b) => b.id === name)
			if (!badge) continue
			const goal = ladder(badge, Number(step))[Number(step) - 1]?.goal
			if (goal)
				rows.push({
					...base,
					items: [],
					label: stepLabel(badge.name, stepWords(badge, goal), ", "),
					href: badgePath(handle, name),
					color: badgeHue(badge.index)[0],
				})
		} else if (onTitle(event)) {
			const score = scores.get(actorKey(event))
			const title = item(keyOf(event), score?.score || null)
			if (!title) continue
			const review = reviews.get(actorKey(event))
			const target = reviewTarget(userId, event.media_type, event.tmdb_id)
			const visible = review && !ignored.has(target)
			if (kind === "review") {
				const text = score?.review
				if (!visible || !text) continue
				const row: ActivityRow = {
					...base,
					items: [title],
					href: title.href + "#" + talkAnchor(target),
				}
				rows.push(row)
				if (thisWeek) continue
				row.spoiler = review.spoiler !== "none"
				if (covered({ userId, spoiler: review.spoiler }, viewer, false)) {
					row.review = null
					previews.set(row, {
						key: titleKey(event.media_type, canonicalTitleId(event.media_type, event.tmdb_id)),
						text,
					})
				} else row.review = reviewPreview(text)
			} else rows.push({ ...base, items: [title], ...(visible && { hasReview: true }) })
		}
	}
	return { rows, previews }
}

/** Resolve the selected title again on POST. A burst links each title separately. */
export async function activityPick(
	viewer: string,
	source: "pulse" | "following",
	handle: string,
	kind: string,
	type: "movie" | "show",
	id: number,
) {
	if (!["rated", "finished", "review"].includes(kind)) return null
	const [profile] = await query<{ user_id: string }>(
		"SELECT user_id FROM doc.user_profile WHERE handle=? AND deleted_at IS NULL LIMIT 1",
		[handle],
	)
	const owner = profile?.user_id
	if (!owner || owner === viewer || (await blockedEitherWay(viewer, owner))) return null
	if (source === "following" && !(await followingIds(viewer)).has(owner)) return null
	const now = Date.now()
	const [event] = await query<Omit<Event, "at"> & { occurred_at: Date }>(
		"SELECT user_id,id,kind,media_type,tmdb_id,subject,occurred_at FROM doc.member_event WHERE user_id=? AND kind=? AND media_type=? AND tmdb_id=? AND occurred_at>=? AND occurred_at<=? ORDER BY occurred_at DESC LIMIT 1",
		[owner, kind, type, id, new Date(now - ACTIVITY_DAYS * 86400000), new Date(now)],
	)
	if (!event) return null
	const { rows } = await visibleRows(viewer, [{ ...event, at: +new Date(event.occurred_at) }])
	return rows[0]?.handle === handle ? owner : null
}

// Select independently of Activity pagination. A prolific member can fill an entire Activity page.
export async function readStartActivity(viewer: string) {
	const { partial, combined, actors, following, stored, now } = await visibleActivity(viewer, {
		scope: "everyone",
		thisWeek: true,
	})
	const seen = new Set<string>()
	const followed: ActivityRow[] = []
	const others: ActivityRow[] = []
	for (const row of combined) {
		const id = actors.get(row.handle)!
		if (seen.has(id)) continue
		seen.add(id)
		if (following.has(id)) followed.push(row)
		else others.push(row)
	}
	const page = [...followed, ...others].slice(0, 5)
	const faces = await facesOf(
		page.map(({ handle }) => ({ handle, userId: actors.get(handle)! })),
		stored,
	)
	const rows = page.map(({ handle, kind, at, items, label, href, color }) => {
		const userId = actors.get(handle)!
		const scope: ActivityScope = following.has(userId) ? "following" : "everyone"
		const burst = kind === "rated" && items.length > 1 && !partial.has(userId)
		return {
			handle,
			kind,
			at,
			scope,
			avatar: faces.get(userId) ?? null,
			title: burst ? items.length + " titles" : (label ?? items[0].title),
			href: burst ? COMMUNITY_PATHS.activity + "?scope=" + scope : (href ?? items[0].href),
			score: burst ? null : (items[0]?.score ?? null),
			color,
		}
	})
	return { rows, now }
}
export type StartActivity = Awaited<ReturnType<typeof readStartActivity>>

/**
 * The guest's Everyone feed for the Overview, in one read: every event of the last seven days plus the reviews of the whole
 * Activity window, one row per event (bursts stay apart) with each member's face. The rules are the feed's: only
 * what a guest may see.
 */
export async function readPublicWeek(now: number) {
	const since = lastSevenDays(now)
	const events = (await snapshot(now)).filter(
		(r) => ACTIVITY_KINDS.includes(r.kind) && (r.at >= since || r.kind === "review"),
	)
	const { rows, profiles, stored } = await visibleRows(null, events)
	const actors = new Map([...profiles].map(([userId, p]) => [p.handle, userId]))
	const people = [...new Set(rows.map((r) => r.handle))].map((handle) => ({
		handle,
		userId: actors.get(handle)!,
	}))
	const faces = await facesOf(people, stored)
	for (const row of rows) delete row.hasReview
	return rows.map((row) => ({ ...row, avatar: faces.get(actors.get(row.handle)!) ?? null }))
}

export async function readActivity(viewer: string | null, options: Options) {
	const { before } = options
	const { combined, actors, stored, previews, hidden, scope, follows, now } = await visibleActivity(
		viewer,
		options,
	)
	const cursor = (row: ActivityRow) => [row.at, row.handle, row.id].join(":")
	const index = before ? combined.findIndex((r) => cursor(r) === before) : -1
	const earlier =
		before && index < 0
			? combined.filter((r) => r.at < Number(before.split(":")[0]))
			: combined.slice(index + 1)
	const size = scope === "following" && follows >= 10 ? 12 : 20
	const page = earlier.slice(0, size)

	const people = [...new Set(page.map((r) => r.handle))].map((handle) => ({
		handle,
		userId: actors.get(handle)!,
	}))
	const targets = page.map((row) => activityTarget(actors.get(row.handle)!, row.id))
	const [faces, watched, reactions] = await Promise.all([
		facesOf(people, stored),
		watchedTitles(
			viewer,
			page.flatMap((row) => {
				const preview = previews.get(row)
				return preview ? [preview.key] : []
			}),
		),
		reactionCounts(targets, viewer, hidden).catch(() => {
			console.warn("[activity] reactions unavailable")
			return null
		}),
	])
	const result = page.map((row, i) => {
		const userId = actors.get(row.handle)!
		const preview = previews.get(row)
		if (preview && watched.has(preview.key)) row.review = reviewPreview(preview.text)
		const canReact = viewer && viewer !== userId && reactions
		delete row.hasReview
		return {
			...row,
			target: canReact && row.review !== null ? targets[i] : null,
			reveal: canReact && row.review === null ? targets[i] : null,
			reactions: reactions?.[i] ?? [],
			avatar: faces.get(userId) ?? null,
		}
	})
	const remaining = earlier.length - page.length
	return {
		rows: result,
		scope,
		follows,
		now,
		more: remaining ? cursor(page[page.length - 1]) : null,
		remaining,
	}
}
export type ActivityPage = Awaited<ReturnType<typeof readActivity>>

async function reactionCounts(targets: string[], viewer: string | null, hiddenFrom: Set<string>) {
	const reactions = (await repo.reactionsOn(targets)).map((r) => ({
		target: r.target,
		userId: r.user_id,
		reaction: r.reaction,
	}))
	const ids = [
		...new Set(reactions.map((r) => r.userId).filter((id) => id !== viewer && !hiddenFrom.has(id))),
	]
	const handles =
		viewer && ids.length
			? await query<{ user_id: string; handle: string }>(
					"SELECT user_id,handle FROM doc.user_profile WHERE user_id=ANY(?) AND deleted_at IS NULL AND handle IS NOT NULL LIMIT 100000",
					[ids as never],
				)
			: []
	const authors = new Map(handles.map((r) => [r.user_id, r]))
	return targets.map((target) =>
		pills(target, { reader: { id: viewer, hiddenFrom }, authors, reactions }),
	)
}

// A tap reveals this version for one reader. A changed review needs a fresh reveal.
function revealProof(viewer: string, target: string, text: string) {
	const secret = process.env.BETTER_AUTH_SECRET
	return secret
		? createHmac("sha256", secret)
				.update(JSON.stringify(["activity-review", viewer, target, text]))
				.digest("base64url")
		: null
}

export async function revealActivityReview(viewer: string, target: string) {
	const [prefix, owner, kind] = target.split(":")
	if (
		target.length > 200 ||
		prefix !== "activity" ||
		!owner ||
		owner === viewer ||
		kind !== "review"
	)
		return null
	if (await blockedEitherWay(viewer, owner)) return null
	const events = await reactionCandidates(owner, target)
	const { rows, previews } = await visibleRows(viewer, events)
	const preview = previews.get(rows[0])
	if (!preview) return null
	const proof = revealProof(viewer, target, preview.text)
	return proof ? { text: reviewPreview(preview.text), proof } : null
}

/** Only an actual row can be reacted to. Ratings can also appear on their own under the Ratings filter. */
export async function activityOwner(viewer: string, target: string, proof?: string) {
	const [, owner] = target.split(":")
	if (!owner || owner === viewer) return null
	const candidates = await reactionCandidates(owner, target)
	if (!candidates.length) return null
	const { rows, previews } = await visibleRows(viewer, candidates)
	const preview = previews.get(rows[0])
	if (
		preview &&
		!(proof && proof === revealProof(viewer, target, preview.text)) &&
		!(await watchedTitles(viewer, [preview.key])).has(preview.key)
	)
		return null
	const matches = (row: ActivityRow) => activityTarget(owner, row.id) === target
	return combineBursts(rows).some(matches) ||
		combineBursts(rows.filter((r) => r.kind === "rated")).some(matches)
		? owner
		: null
}

const about = {
	rated: "your rating of",
	finished: "your activity on",
	review: "your review of",
	badge: "your badge",
	list: "your share list",
}
export async function viewActivityLines(owner: string, targets: readonly string[]) {
	const events = await targetEvents(owner, targets)
	const { rows } = await visibleRows(owner, events)
	const lines = new Map<string, InboxObjectView>()
	for (const row of rows) {
		const item = row.items[0]
		lines.set(activityTarget(owner, row.id), {
			href: row.href ?? item.href,
			about: about[row.kind],
			...(row.label !== undefined
				? { detail: row.label }
				: { title: { name: item.title, poster: item.poster } }),
		})
	}
	return lines
}
