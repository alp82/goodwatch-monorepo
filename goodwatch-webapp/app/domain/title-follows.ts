// The people you follow beside the score on a title page (community page spec, "Beside the score on title pages"):
// who shows, in which order, and which review previews show or stay covered. Pure: title-follows.server.ts loads the
// rows by key, this decides.
import { owesProfilesStrip, parseVisibility, sharesWithMembers } from "./profile.ts"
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
	viewer: string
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
	userId: string
	handle: string
	score: number
	/** Present when they published a review Talk shows this viewer; text null while it is covered. */
	review?: { anchor: string; text: string | null }
}

export interface TitleFollows<P = FollowedPerson> {
	people: P[]
	/** People beyond `people` (more than TITLE_FOLLOWS_MAX). */
	more: number
}

function parseStored(raw: string | undefined): { ok: boolean; value: unknown } {
	if (raw === undefined) return { ok: true, value: null }
	try {
		return { ok: true, value: JSON.parse(raw) }
	} catch {
		return { ok: false, value: null }
	}
}

/** Whether a followed member may show beside the score: section 1's actor rules plus their Scores part. */
export function showsBesideScore(
	userId: string,
	input: Pick<TitleFollowsInput, "viewer" | "following" | "hidden" | "profiles">,
) {
	if (userId === input.viewer || !input.following.has(userId) || input.hidden.has(userId))
		return false
	const profile = input.profiles.get(userId)
	if (!profile?.handle) return false
	if (owesProfilesStrip(profile.claimedAt, profile.noticeSeen)) return false
	const stored = parseStored(profile.visibility)
	// A value that no longer parses keeps the member out, like Similar taste does.
	if (!stored.ok) return false
	return sharesWithMembers(parseVisibility(stored.value), "scores")
}

/** The first REVIEW_PREVIEW_CHARS of a review, cut at a word, with "…" when cut. */
export function reviewPreview(text: string, max = REVIEW_PREVIEW_CHARS) {
	const flat = text.replace(/\s+/g, " ").trim()
	if (flat.length <= max) return flat
	const cut = flat.slice(0, max)
	const space = cut.lastIndexOf(" ")
	return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "") + "…"
}

export function peopleOnTitle(input: TitleFollowsInput): TitleFollows {
	const reviews = new Map(input.reviews.map((r) => [r.userId, r]))
	const people: FollowedPerson[] = []
	const seen = new Set<string>()
	for (const row of input.scores) {
		if (seen.has(row.userId) || !(row.score > 0) || !showsBesideScore(row.userId, input)) continue
		seen.add(row.userId)
		const person: FollowedPerson = {
			userId: row.userId,
			handle: input.profiles.get(row.userId)!.handle,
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
	// Reviews first, then the highest scores, then by handle.
	people.sort(
		(a, b) =>
			Number(Boolean(b.review)) - Number(Boolean(a.review)) ||
			b.score - a.score ||
			a.handle.localeCompare(b.handle),
	)
	return {
		people: people.slice(0, TITLE_FOLLOWS_MAX),
		more: Math.max(0, people.length - TITLE_FOLLOWS_MAX),
	}
}

/** Whether a score row may matter at all: the server skips later reads when none can show. */
export const anyCandidate = (scores: FollowedScore[], viewer: string, hidden: Set<string>) =>
	scores.some((s) => s.userId !== viewer && !hidden.has(s.userId) && s.score > 0)
