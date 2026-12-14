import {
	ACTIVITY_KINDS,
	activityScope,
	combineBursts,
	type ActivityKind,
	type ActivityRow,
	type ActivityItem,
} from "~/domain/activity"
import { badgeHue } from "~/domain/badge-colours"
import { badgePath, stepWords, stepLabel } from "~/domain/badge-moment"
import { badges, ladder } from "~/domain/badges"
import { tasteListPath } from "~/domain/member-paths"
import { canSee, owesProfilesStrip, parseVisibility, type ProfilePart } from "~/domain/profile"
import { covered, reviewTarget, talkAnchor } from "~/domain/talk"
import { reviewPreview, type FollowedProfile } from "~/domain/title-follows"
import { repo } from "~/server/talk/repo.server"
import { canonicalTitleId } from "~/utils/title-identity"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { titlePath } from "~/utils/helpers"
import { parseTitleKey, titleKey } from "~/utils/title-key"
import {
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

type Options = { scope?: string | null; kinds?: ActivityKind[]; before?: string | null }
export async function readActivity(
	viewer: string | null,
	{ scope: requested, kinds, before }: Options,
) {
	const now = Date.now()
	const [events, following, hidden] = await Promise.all([
		snapshot(now),
		viewer ? followingIds(viewer) : new Set<string>(),
		viewer ? hiddenFrom(viewer) : new Set<string>(),
	])
	const follows = [...following].filter((id) => !hidden.has(id) && id !== viewer).length
	const scope = activityScope(requested, follows, !!viewer)
	const candidates = events.filter(
		(r) =>
			ACTIVITY_KINDS.includes(r.kind) &&
			(!kinds?.length || kinds.includes(r.kind)) &&
			r.user_id !== viewer &&
			!hidden.has(r.user_id) &&
			(scope === "everyone" || following.has(r.user_id)),
	)
	const ids = [...new Set(candidates.map((r) => r.user_id))]
	const profiles = new Map<string, FollowedProfile>()
	const stored = new Map<string, Record<string, string>>()
	for (let i = 0; i < ids.length; i += 1000) {
		const batch = await profilesOf(ids.slice(i, i + 1000))
		batch.profiles.forEach((v, k) => profiles.set(k, v))
		batch.stored.forEach((v, k) => stored.set(k, v))
	}
	const { live, cards, scores, reviews } = await currentFacts(
		candidates.filter((r) => {
			const profile = profiles.get(r.user_id)
			return profile && shared(profile, r.kind, !!viewer)
		}),
	)
	const keys = live.filter(onTitle).map(keyOf)
	for (const list of cards.values()) keys.push(...list.items.map(keyOf))
	const [titles, ignored] = await Promise.all([
		titleDisplays(keys),
		viewer && reviews.size ? repo.hiddenFor(viewer) : new Set<string>(),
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
				items: list.items.map((t) => item(keyOf(t), null)).filter((t) => t !== null),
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
	const combined = combineBursts(rows)
	const cursor = (row: ActivityRow) => [row.at, row.handle, row.id].join(":")
	const index = before ? combined.findIndex((r) => cursor(r) === before) : -1
	const earlier =
		before && index < 0
			? combined.filter((r) => r.at < Number(before.split(":")[0]))
			: combined.slice(index + 1)
	const size = scope === "following" && follows >= 10 ? 12 : 20
	const page = earlier.slice(0, size)
	const actors = new Map([...profiles].map(([userId, p]) => [p.handle, userId]))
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
