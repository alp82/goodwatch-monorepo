import { z } from "zod"
import { GUEST_RATING_LIMIT } from "~/domain/taste-rules"
import { firstLook, inviteDeck, inviteVisible } from "~/domain/taste-invite"
import { blockedEitherWay, missing } from "~/server/community/block.server"
import { getProfileByHandle } from "~/server/share-lists/view.server"
import { getUserIdFromRequest } from "~/utils/auth"
import { query } from "~/utils/crate"
import { canonicalTitleId } from "~/utils/title-identity"
import { getProfileSettings } from "./settings.server"

// The same check precedes both the HTML and the card. Never replace guest visibility
// with the signed-in viewer's wider access, even for the owner.
export async function inviteOwner(request: Request, handle: string) {
	const profile = await getProfileByHandle(handle)
	if (!profile) missing()
	const viewer = await getUserIdFromRequest({ request })
	const owner = profile.userId
	const [settings, blocked] = await Promise.all([
		getProfileSettings(owner),
		viewer ? blockedEitherWay(viewer, owner) : false,
	])
	if (!inviteVisible(settings.visibility, blocked)) missing()
	return { handle: profile.handle, owner, viewer, settings }
}

type Kind = "movie" | "show"
type Card = {
	tmdb_id: number
	title: string
	poster_path: string | null
	release_year: number | null
	votes: number | null
}

type Rating = { media_type: Kind; tmdb_id: number; score: number }
const decks = new Map<
	string,
	{ signature: string; until: number; deck: ReturnType<typeof selectDeck> }
>()

const keyPattern = /^(movie|show)-([1-9]\d{0,14})$/
function parseTitleKey(key: string) {
	const match = key.match(keyPattern)
	return match && Number(match[2]) <= 2147483647 ? match : null
}
const pageSize = 400

// Page on the stable score key. Sorting by popularity happens inside each bounded batch.
async function batch(owner: string, after?: string) {
	const cursor = after === undefined ? null : parseTitleKey(after)
	if (after !== undefined && !cursor) missing()
	const rows = await query<Rating>(
		`SELECT media_type,tmdb_id,score FROM user_score WHERE user_id=? AND score IS NOT NULL
        ${cursor ? "AND (tmdb_id>? OR (tmdb_id=? AND media_type>?))" : ""}
        ORDER BY tmdb_id,media_type LIMIT ${pageSize}`,
		cursor ? [owner, Number(cursor[2]), Number(cursor[2]), cursor[1]] : [owner],
	)
	const last = rows.at(-1)
	const next = last && rows.length === pageSize ? last.media_type + "-" + last.tmdb_id : null
	// Always re-read the owner's scores. Cache only the first catalog lookup.
	const signature = JSON.stringify(rows)
	const hit = !after && decks.get(owner)
	let deck = hit && hit.signature === signature && hit.until > Date.now() ? hit.deck : undefined
	if (!deck) {
		deck = selectDeck(rows)
		if (!after) {
			decks.set(owner, { signature, until: Date.now() + 300000, deck })
			if (decks.size > 100) decks.delete(decks.keys().next().value!)
			deck.catch(() => {
				if (decks.get(owner)?.deck === deck) decks.delete(owner)
			})
		}
	}
	const titles = await deck
	if (!after && titles.length < 5) missing()
	return { titles, next }
}

export async function inviteTitles(owner: string) {
	return (await batch(owner)).titles
}

// One bounded lookup for both kinds, then match the complete key (movie and show IDs can coincide).
async function scoredRows(user: string, keys: string[]) {
	const ids = [...new Set(keys.map((key) => Number(key.split("-")[1])))]
	if (!ids.length) return []
	const requested = new Set(keys)
	const rows = await query<Rating>(
		`SELECT media_type,tmdb_id,score FROM user_score WHERE user_id=? AND tmdb_id IN (${ids.map(() => "?").join(",")}) AND score IS NOT NULL LIMIT ${ids.length * 2}`,
		[user, ...ids],
	)
	return rows.filter(
		(r) =>
			requested.has(r.media_type + "-" + r.tmdb_id) &&
			r.score >= 1 &&
			r.score <= 10 &&
			canonicalTitleId(r.media_type, r.tmdb_id) === r.tmdb_id,
	)
}

async function scoresFor(user: string, keys: string[]) {
	const rows = await scoredRows(user, keys)
	return new Map(rows.map((r) => [r.media_type + "-" + r.tmdb_id, r.score]))
}

export async function invitePage(owner: string, viewer?: string | null, after?: string) {
	const { titles, next } = await batch(owner, after)
	const own = viewer === owner
	const prior =
		viewer && !own
			? await scoresFor(
					viewer,
					titles.map((t) => t.key),
				)
			: null
	return {
		next,
		titles: titles.map(({ votes: _votes, score, ...title }) => {
			const yours = prior?.get(title.key) ?? null
			return { ...title, yours, score: own || yours ? score : null }
		}),
	}
}

const turn = z
	.object({
		viewer: z.string().nullable(),
		restore: z.literal(true).optional(),
		keys: z
			.array(z.string().refine((key) => !!parseTitleKey(key)))
			.min(1)
			.max(GUEST_RATING_LIMIT),
	})
	.strict()
export async function inviteScores(
	owner: string,
	viewer: string | null | undefined,
	body: unknown,
) {
	const parsed = turn.safeParse(body)
	if (!parsed.success || viewer === owner || parsed.data.viewer !== (viewer ?? null)) return null
	const { keys } = parsed.data
	if (new Set(keys).size !== keys.length) return null
	if (parsed.data.restore) {
		if (viewer) return null
		const titles = await selectDeck(await scoredRows(owner, keys))
		return { keys: titles.map((t) => t.key), data: titles.map(({ votes: _votes, ...t }) => t) }
	}
	const scores = await scoresFor(owner, keys)
	if (keys.some((key) => !scores.has(key))) return null
	return { keys, data: Object.fromEntries(scores) }
}

async function selectDeck(rows: Rating[]) {
	async function cards(mediaType: Kind) {
		const scores = new Map(
			rows
				.filter(
					(r) => r.media_type === mediaType && canonicalTitleId(mediaType, r.tmdb_id) === r.tmdb_id,
				)
				.map((r) => [r.tmdb_id, r.score]),
		)
		if (!scores.size) return []
		const ids = [...scores.keys()]
		const titles = await query<Card>(
			`SELECT tmdb_id,title,poster_path,release_year,goodwatch_overall_score_voting_count AS votes FROM ${mediaType} WHERE tmdb_id IN (${ids.map(() => "?").join(",")}) LIMIT ${ids.length}`,
			ids,
		)
		return titles
			.filter((t) => t.title)
			.map((t) => ({
				key: mediaType + "-" + t.tmdb_id,
				id: t.tmdb_id,
				mediaType,
				title: t.title,
				year: t.release_year,
				poster: t.poster_path,
				score: scores.get(t.tmdb_id) ?? 0,
				votes: Number(t.votes ?? 0),
			}))
	}
	return inviteDeck((await Promise.all([cards("movie"), cards("show")])).flat())
}

type Deck = Awaited<ReturnType<typeof inviteTitles>>
const selection = z
	.array(z.object({ key: z.string().max(32), score: z.number().int().min(1).max(10) }).strict())
	.length(5)
export function revealInvite(deck: Deck, body: unknown) {
	const parsed = selection.safeParse(body)
	if (!parsed.success || new Set(parsed.data.map((p) => p.key)).size !== 5) return null
	const theirs = parsed.data.map((p) => deck.find((t) => t.key === p.key)?.score ?? 0)
	const result = firstLook(
		theirs,
		parsed.data.map((p) => p.score),
	)
	return result ? { ...result, theirs, picks: parsed.data } : null
}
