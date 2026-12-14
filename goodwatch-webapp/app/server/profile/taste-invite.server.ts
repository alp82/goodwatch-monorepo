import { z } from "zod"
import { firstLook } from "~/domain/taste-invite"
import { inviteDeck, inviteVisible } from "~/domain/taste-invite"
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

export async function inviteTitles(owner: string) {
	// Bound the candidate set even for large imports. The public Scores tab uses
	// the same non-null scores and catalog keys. No review or watch history.
	const rows = await query<Rating>(
		"SELECT media_type,tmdb_id,score FROM user_score WHERE user_id=? AND score IS NOT NULL ORDER BY updated_at DESC,media_type,tmdb_id LIMIT 400",
		[owner],
	)
	// Refresh membership every time so clearing a score immediately retires that title.
	const signature = JSON.stringify(rows)
	const hit = decks.get(owner)
	if (hit && hit.signature === signature && hit.until > Date.now()) return hit.deck
	const deck = selectDeck(rows)
	decks.set(owner, { signature, until: Date.now() + 300000, deck })
	if (decks.size > 100) decks.delete(decks.keys().next().value!)
	deck.catch(() => {
		if (decks.get(owner)?.deck === deck) decks.delete(owner)
	})
	return deck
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
	const deck = inviteDeck((await Promise.all([cards("movie"), cards("show")])).flat())
	if (deck.length < 5) missing()
	return deck
}

type Deck = Awaited<ReturnType<typeof inviteTitles>>
export function inviteCards(deck: Deck, own: boolean) {
	return deck.map(({ votes: _votes, score, ...title }) => ({
		...title,
		score: own ? score : undefined,
	}))
}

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
