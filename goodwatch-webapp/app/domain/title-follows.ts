// The label, histogram and dialog are derived from the same visible scores, before paging.
import { AUDIENCES, canSee, isOptedOut, parseVisibility, owesProfilesStrip } from "./profile.ts"
import { type MediaType, type Spoiler, covered, reviewTarget, talkAnchor } from "./talk.ts"

/** Most people listed in the panel; the rest are counted in `more`. */
export const TITLE_FOLLOWS_MAX = 50
/** Characters of a review the panel shows before its "…". */
export const REVIEW_PREVIEW_CHARS = 240

export interface FollowedScore {
	userId: string
	score: number
	/** The words on the user_score row; Talk publishes them as the review. */
	review: string | null
}

export interface FollowedProfile {
	handle: string
	/** When the handle was claimed (user_profile.created_at), for the profiles strip. */
	claimedAt: string | null
	noticeSeen: boolean
	/** The stored profile_visibility value, unparsed; undefined when never saved. */
	visibility: string | undefined
}

export interface FollowedReview {
	userId: string
	state: string
	spoiler: Spoiler
	deleted: boolean
}

export interface TitleFollowsInput {
	viewer: string | null
	similar?: Set<string>
	mediaType: MediaType
	tmdbId: number
	/** The viewer's current follows. */
	following: Set<string>
	/** Members blocked either way with the viewer. */
	hidden: Set<string>
	scores: FollowedScore[]
	profiles: Map<string, FollowedProfile>
	reviews: FollowedReview[]
	/** Talk targets the viewer hid or reported. */
	hiddenForMe: Set<string>
	/** Whether the viewer counts as having watched the title (Talk's cover rule). */
	watched: boolean
}

export interface FollowedPerson {
	group: "following" | "similar" | "other"
	userId: string
	handle: string
	score: number
	/** Present when they published a review Talk shows this viewer; text null while it is covered. */
	review?: { anchor: string; text: string | null }
}

export interface TitleFollows<P = FollowedPerson> {
	people: P[]
	line: ReturnType<typeof scoreLine> | null
	bins: ReturnType<typeof scoreBins>
	/** People beyond `people` (more than TITLE_FOLLOWS_MAX). */
	more: number
}

function unreadable(raw: string | undefined) {
	if (raw === undefined) return false
	try {
		JSON.parse(raw)
		return false
	} catch {
		return true
	}
}

/** The following activity feed uses the original actor rules. */
export function showsBesideScore(
	userId: string,
	input: Pick<TitleFollowsInput, "viewer" | "following" | "hidden" | "profiles">,
) {
	if (userId === input.viewer || !input.following.has(userId) || input.hidden.has(userId))
		return false
	const profile = input.profiles.get(userId)
	if (!profile?.handle) return false
	if (owesProfilesStrip(profile.claimedAt, profile.noticeSeen)) return false
	// A stored visibility that no longer parses keeps the member out, like Similar taste does.
	return !unreadable(profile.visibility)
}

/** The first REVIEW_PREVIEW_CHARS of a review, cut at a word, with "…" when cut. */
export function reviewPreview(text: string, max = REVIEW_PREVIEW_CHARS) {
	const flat = text.replace(/\s+/g, " ").trim()
	if (flat.length <= max) return flat
	const cut = flat.slice(0, max)
	const space = cut.lastIndexOf(" ")
	return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "") + "…"
}

function visibleScorer(id: string, input: TitleFollowsInput) {
	if (id === input.viewer || input.hidden.has(id)) return
	const profile = input.profiles.get(id)
	if (!profile?.handle || owesProfilesStrip(profile.claimedAt, profile.noticeSeen)) return
	try {
		const raw = profile.visibility === undefined ? {} : JSON.parse(profile.visibility)
		if (
			!raw ||
			typeof raw !== "object" ||
			Array.isArray(raw) ||
			("taste" in raw && !AUDIENCES.includes(raw.taste))
		)
			return
		const visibility = parseVisibility(raw)
		if (!isOptedOut(visibility) && canSee(visibility, "taste", input.viewer ? "member" : "guest"))
			return profile
	} catch {
		// Unreadable privacy settings must not contribute even an anonymous vote.
	}
}

const priority = { following: 0, similar: 1, other: 2 }

export function peopleOnTitle(input: TitleFollowsInput): TitleFollows {
	const reviews = new Map(input.reviews.map((r) => [r.userId, r]))
	const people: FollowedPerson[] = []
	const seen = new Set<string>()
	for (const row of input.scores) {
		if (seen.has(row.userId) || !Number.isInteger(row.score) || row.score < 1 || row.score > 10)
			continue
		const profile = visibleScorer(row.userId, input)
		if (!profile) continue
		seen.add(row.userId)
		const person: FollowedPerson = {
			userId: row.userId,
			handle: profile.handle,
			group: input.following.has(row.userId)
				? "following"
				: input.similar?.has(row.userId)
					? "similar"
					: "other",
			score: row.score,
		}
		const review = reviews.get(row.userId)
		const target = reviewTarget(row.userId, input.mediaType, input.tmdbId)
		// Talk shows a review to others only while it's live, not deleted and not hidden by this reader.
		if (
			review &&
			review.state === "live" &&
			!review.deleted &&
			row.review?.trim() &&
			!input.hiddenForMe.has(target)
		) {
			const isCovered = covered(
				{ userId: row.userId, spoiler: review.spoiler },
				input.viewer,
				input.watched,
			)
			person.review = {
				anchor: talkAnchor(target),
				text: isCovered ? null : reviewPreview(row.review),
			}
		}
		people.push(person)
	}
	// Within each group, reviews first, then the highest scores, then by handle.
	people.sort(
		(a, b) =>
			priority[a.group] - priority[b.group] ||
			Number(Boolean(b.review)) - Number(Boolean(a.review)) ||
			b.score - a.score ||
			a.handle.localeCompare(b.handle),
	)
	const follows: number[] = [],
		others: number[] = []
	for (const person of people) (person.group === "following" ? follows : others).push(person.score)
	return {
		bins: scoreBins([...follows, ...others]),
		line: people.length ? scoreLine(follows, others) : null,
		people: people.slice(0, TITLE_FOLLOWS_MAX),
		more: Math.max(0, people.length - TITLE_FOLLOWS_MAX),
	}
}

/** Only compress a complete run of two or more distinct scores. Repeats don't break a run. */
export function scoreLine(follows: number[], others: number[]) {
	const sorted = [...(follows.length ? follows : others)].sort((a, b) => a - b)
	const low = sorted[0],
		high = sorted[sorted.length - 1]
	const run = low !== high && sorted.every((score, i) => !i || score - sorted[i - 1] <= 1)
	const scores = run ? [low, high] : sorted.slice(0, 3)
	const rest = run ? [] : sorted.slice(3)
	if (follows.length) rest.push(...others)
	const remaining = rest.length
		? { count: rest.length, min: Math.min(...rest), max: Math.max(...rest) }
		: null
	return { scores, run, remaining }
}

export function scoreBins(scores: number[]) {
	if (!scores.length) return []
	const low = Math.min(...scores)
	const bins = Array.from({ length: Math.max(...scores) - low + 1 }, (_, i) => ({
		score: i + low,
		count: 0,
	}))
	for (const score of scores) bins[score - low].count++
	return bins
}
