import {
	ACTIVITY_KINDS,
	activityScope,
	monday,
	type ActivityScope,
	combineBursts,
	type ActivityKind,
	type ActivityRow,
	type ActivityItem,
} from "~/domain/activity"
import { badgeHue } from "~/domain/badge-colours"
import { badgePath, stepWords, stepLabel } from "~/domain/badge-moment"
import { badges, ladder } from "~/domain/badges"
import { COMMUNITY_PATHS, tasteListPath } from "~/domain/member-paths"
import { canSee, owesProfilesStrip, parseVisibility, type ProfilePart } from "~/domain/profile"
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
import { hiddenFrom } from "./block.server"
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
			r.user_id !== viewer &&
			!hidden.has(r.user_id) &&
			(scope === "everyone" || following.has(r.user_id)),
	)
	const allIds = [...new Set(candidates.map((r) => r.user_id))]
	const ids = thisWeek ? startPeople(allIds, following, 100) : allIds
	const profiles = new Map<string, FollowedProfile>()
	const stored = new Map<string, Record<string, string>>()
	for (let i = 0; i < ids.length; i += 1000) {
		const batch = await profilesOf(ids.slice(i, i + 1000))
		batch.profiles.forEach((v, k) => profiles.set(k, v))
		batch.stored.forEach((v, k) => stored.set(k, v))
	}
	const sharedEvents = candidates.filter((r) => {
		const profile = profiles.get(r.user_id)
		return profile && shared(profile, r.kind, !!viewer)
	})
	const selection = thisWeek
		? startEvents(sharedEvents, following)
		: { rows: sharedEvents, partial: new Set<string>() }
	const { live, cards, scores, reviews } = await currentFacts(selection.rows, thisWeek)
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
	const actors = new Map([...profiles].map(([userId, p]) => [p.handle, userId]))
	return {
		partial: selection.partial,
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

export async function readActivity(viewer: string | null, options: Options) {
	const { before } = options
	const { combined, actors, stored, previews, scope, follows, now } = await visibleActivity(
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
	const [faces, watched] = await Promise.all([
		facesOf(people, stored),
		watchedTitles(
			viewer,
			page.flatMap((row) => {
				const preview = previews.get(row)
				return preview ? [preview.key] : []
			}),
		),
	])
	const result = page.map((row) => {
		const userId = actors.get(row.handle)!
		const preview = previews.get(row)
		if (preview && watched.has(preview.key)) row.review = reviewPreview(preview.text)
		delete row.hasReview
		return { ...row, avatar: faces.get(userId) ?? null }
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
