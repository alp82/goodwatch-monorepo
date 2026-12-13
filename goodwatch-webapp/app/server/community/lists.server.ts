import { followStateOf } from "~/domain/community"
import { canSee } from "~/domain/profile"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { getProfileSettings } from "~/server/profile/settings.server"
import { getProfileByUserId } from "~/server/share-lists/view.server"
import { getMemberMatch } from "~/server/taste/member-match.server"
import { hiddenFrom, missing } from "./block.server"
import { followingIds, followerIds } from "./follow.server"

const PAGE_SIZE = 12

export async function loadFollows(viewer: string | null, handle: string, params: URLSearchParams) {
	if (
		!viewer ||
		params.get("as") === "visitor" ||
		(await getProfileByUserId(viewer))?.handle !== handle
	)
		missing()
	const requested = params.get("tab")
	const tab = requested === "followers" || requested === "friends" ? requested : "following"
	const [out, incoming, hidden] = await Promise.all([
		followingIds(viewer),
		followerIds(viewer),
		hiddenFrom(viewer),
	])
	const ids = [...(tab === "followers" ? incoming : out)].filter(
		(id) => !hidden.has(id) && (tab !== "friends" || incoming.has(id)),
	)
	const pages = Math.max(1, Math.ceil(ids.length / PAGE_SIZE))
	const page = Math.min(pages, Math.max(1, Math.floor(Number(params.get("page"))) || 1))
	const rows = await Promise.all(
		ids.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(async (id) => {
			const profile = await getProfileByUserId(id)
			if (!profile) return null
			const settings = await getProfileSettings(id)
			const [avatar, match] = await Promise.all([
				resolveAvatar(id, profile.handle, settings.avatar, settings.providerPhoto),
				canSee(settings.visibility, "scores", "member") ? getMemberMatch(viewer, id) : null,
			])
			return {
				handle: profile.handle,
				avatar,
				state: followStateOf(out.has(id), incoming.has(id)),
				match:
					match && "percent" in match ? { percent: match.percent, shared: match.shared } : null,
			}
		}),
	)
	return { handle, tab, page, pages, rows: rows.filter((row) => row !== null) } as const
}
