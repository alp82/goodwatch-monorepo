// The live reads behind Talk's Inbox lines (inbox.server.ts): posts, reviews, titles and lists as one reader may see them.
import { type MediaType, parseAudience } from "~/domain/talk"
import { followingIds } from "~/server/community/follow.server"
import { hiddenFrom } from "~/server/community/block.server"
import { getProfileByUserId } from "~/server/share-lists/view.server"
import { shareListPath } from "~/ui/share-card/links"
import { query } from "~/utils/crate"
import { titlePath } from "~/utils/helpers"
import { type ViewDeps, type ViewPost, viewTalkObjects } from "./inbox.server"
import { type PostRow, repo } from "./repo.server"
import { REPLIES_KEY } from "./store.server"
import { hasWatched } from "./stream.server"

const asView = (row: PostRow): ViewPost => ({
	id: row.id,
	userId: row.user_id,
	body: row.body,
	spoiler: row.spoiler,
	live: row.state === "live" && !row.deleted_at,
	parent: row.parent,
	listId: row.list_id,
	mediaType: row.media_type,
	tmdbId: row.tmdb_id,
	episodeTmdbId: row.episode_tmdb_id,
	season: row.season_number,
	episode: row.episode_number,
	at: Number(row.created_at),
})

const LIVE = "state = 'live' AND deleted_at IS NULL"
const COLUMNS =
	"id, user_id, media_type, tmdb_id, episode_tmdb_id, season_number, episode_number, list_id, parent, source, body, spoiler, state, check_result, written_at, created_at, edited_at, deleted_at, hidden_at, hidden_by"

export const liveViewDeps: ViewDeps = {
	hiddenFrom,
	post: async (id) => {
		const row = await repo.getPost(id)
		return row ? asView(row) : null
	},
	review: async (userId, mediaType, tmdbId) => {
		const row = await repo.getReview(userId, mediaType, tmdbId)
		return row ? { live: row.state === "live" && !row.deleted_at, spoiler: row.spoiler } : null
	},
	replies: async (target) =>
		(
			await query<PostRow>(
				`SELECT ${COLUMNS} FROM doc.talk_post WHERE parent = ? AND ${LIVE} ORDER BY created_at DESC LIMIT 20`,
				[target],
			)
		).map(asView),
	listComments: async (listId) =>
		(
			await query<PostRow>(
				`SELECT ${COLUMNS} FROM doc.talk_post WHERE list_id = ? AND parent IS NULL AND ${LIVE} ORDER BY created_at DESC LIMIT 20`,
				[listId],
			)
		).map(asView),
	list: async (listId) => {
		const list = await repo.getList(listId)
		if (!list) return null
		const owner = await getProfileByUserId(list.user_id)
		if (!owner) return null
		return {
			userId: list.user_id,
			title: list.title,
			path: shareListPath(owner.handle, list.id),
			private: list.visibility === "private",
		}
	},
	title: async (mediaType: MediaType, tmdbId: number) => {
		const card = (await repo.titleCards([{ mediaType, tmdbId }])).get(`${mediaType}:${tmdbId}`)
		return card
			? { name: card.title, poster: card.poster, path: titlePath(mediaType, tmdbId, card.title) }
			: null
	},
	watched: (viewer, place) => hasWatched(viewer, place),
	replyAudience: async (viewer) => parseAudience(await repo.setting(viewer, REPLIES_KEY)),
	following: (viewer) => followingIds(viewer),
}

export const viewTalkLines = (viewer: string, keys: readonly string[]) =>
	viewTalkObjects(viewer, keys, liveViewDeps)
