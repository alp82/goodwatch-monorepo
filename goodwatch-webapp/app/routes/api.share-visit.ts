import { inviteTitles } from "~/server/profile/taste-invite.server"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { randomUUID } from "node:crypto"
import type { ActionFunctionArgs } from "@remix-run/node"
import { isOptedOut, canSee } from "~/domain/profile"
import { badges } from "~/domain/badges"
import { isDeployed } from "~/server/deployed.server"
import { fromThisSite, readJsonLimited } from "~/server/profile/request.server"
import { getProfileSettings } from "~/server/profile/settings.server"
import { getList, getProfileByHandle } from "~/server/share-lists/view.server"
import { recapOpen, recapFor } from "~/server/recap/model"
import { storedRecap, recapKeys } from "~/server/recap/recap.server"
import {
	DAILY_LANDINGS,
	humanLanding,
	signShare,
	visitorCookie,
	visitorId,
	visitStore,
} from "~/server/badges/visits"
import { schedule } from "~/server/badges/record.server"
import { execute, query } from "~/utils/crate"
import { getUserIdFromRequest } from "~/utils/auth"

// Re-resolve the owner and access at landing. A transfer, deletion or privacy change invalidates a link.
async function target(path: string) {
	const list = path.match(/^\/(?:u\/([^/]+)\/)?lists\/([A-Za-z0-9]{10})$/)
	const page = path.match(/^\/u\/([^/]+)(?:\/(badges|recap|stats|taste)(?:\/([\w-]+))?)?$/)
	if (!list && !page) return
	const targetHandle = page?.[1] ?? list?.[1]
	const profile = targetHandle ? await getProfileByHandle(targetHandle) : null
	if (list) {
		const data = await getList(list[2])
		if (!data || data.visibility === "private" || (list[1] && profile?.userId !== data.userId))
			return
		const { visibility } = await getProfileSettings(data.userId)
		if (isOptedOut(visibility) || !canSee(visibility, "lists", "guest")) return
		return {
			owner: data.userId,
			source: "list",
			item: data.id,
			titles: data.items.map((t) => t.media_type + ":" + t.tmdb_id),
		}
	}
	if (!profile || !page) return
	const owner = profile.userId
	const { visibility } = await getProfileSettings(owner)
	if (isOptedOut(visibility)) return
	const [, handle, part, item] = page
	if (part === "badges") {
		if (!canSee(visibility, "badges", "guest") || !badges.some((b) => b.id === item)) return
		const [earned] = await query(
			"SELECT step FROM doc.user_badge WHERE user_id=? AND badge=? AND step>0",
			[owner, item],
		)
		if (earned) return { owner, source: "badge", item, titles: [] }
		return
	}
	if (part === "recap") {
		const year = Number(item)
		if (recapOpen(year, Date.now(), false) !== "open") return
		const saved = await storedRecap(owner, year)
		const view = saved && recapFor(saved, { viewer: "guest", visibility, twinVisible: false })
		if (view?.cards.length)
			return { owner, source: "recap", item, titles: [...recapKeys(view.cards)] }
		return
	}
	if (part && !canSee(visibility, "taste", "guest")) return
	return { owner, source: part ? "taste" : "profile", item: part ? path : handle, titles: [] }
}

export async function action({ request }: ActionFunctionArgs) {
	const skip = () => new Response(null, { status: 204 })
	const secret = process.env.BETTER_AUTH_SECRET
	if (
		!isDeployed() ||
		!secret ||
		request.method !== "POST" ||
		!request.headers.has("origin") ||
		!fromThisSite(request) ||
		!humanLanding(request.headers)
	)
		return skip()
	const body = await readJsonLimited(request, 1024)
	if (!body.ok || !body.value || typeof body.value !== "object") return skip()
	const { action, path, token } = body.value as Record<string, unknown>
	if (typeof path !== "string") return skip()
	const user = await getUserIdFromRequest({ request, fresh: true })
	const cookie = visitorId(request.headers.get("cookie") ?? "")
	if (action === "explore") {
		if (!cookie || user) return skip()
		const title = path.match(/^\/(movie|show)\/(\d+)-/)
		const handle = path.match(/^\/u\/([^/]+)$/)?.[1]
		const [visit] = await query<{ owner_id: string; source: string; titles: string[] }>(
			"SELECT owner_id,source,titles FROM doc.user_share_visit WHERE visitor_id=? AND invitee_id IS NULL AND landed_at>=?",
			[cookie, new Date(Date.now() - 90 * 86400000)],
		)
		if (!visit) return skip()
		const owner = visit.owner_id
		if (title && visit.titles?.length) {
			const key = title[1] + ":" + Number(title[2])
			// An unrelated title is not part of this shared item.
			if (!visit.titles.includes(key)) return skip()
			await execute(
				"UPDATE doc.user_share_visit SET first_title=? WHERE visitor_id=? AND first_title IS NULL AND invitee_id IS NULL",
				[key, cookie],
			)
		} else if (
			handle &&
			visit.source === "badge" &&
			(await getProfileByHandle(handle))?.userId === owner
		) {
			await execute(
				"UPDATE doc.user_share_visit SET profile_opened=true WHERE visitor_id=? AND invitee_id IS NULL",
				[cookie],
			)
		} else return new Response(null, { status: 409 })
		schedule(owner)
		return skip()
	}
	if (action === "share") {
		if (!user) return skip()
	} else if (
		action !== "land" ||
		user ||
		cookie ||
		typeof token !== "string" ||
		!/^[-_a-zA-Z0-9]{43}$/.test(token)
	)
		return skip()
	const data = await target(path)
	if (!data) return skip()
	const proof = signShare(secret, data.owner, path)
	const invite = data.source === "taste" && path.endsWith("/taste/invite")
	if ((action === "share" && user !== data.owner) || (action === "land" && proof !== token))
		return skip()
	if (invite) {
		try {
			await inviteTitles(data.owner)
		} catch (error) {
			if (error instanceof Response && error.status === 404) return skip()
			throw error
		}
	}
	if (action === "share") {
		if (invite) captureProductEvent(data.owner, "taste invite requested")
		return new Response(proof, { headers: { "Cache-Control": "private, no-store" } })
	}
	const day = new Date(Math.floor(Date.now() / 86400000) * 86400000)
	const [today] = await query<{ n: number }>(
		"SELECT count(*) AS n FROM doc.user_share_visit WHERE owner_id=? AND landed_at>=?",
		[data.owner, day],
	)
	if (Number(today?.n) >= DAILY_LANDINGS) return skip()
	const id = randomUUID()
	await visitStore((sql, args) => execute(sql, args as string[])).land(
		id,
		data.owner,
		data.source,
		data.item,
		data.titles,
		Date.now(),
	)
	if (invite) captureProductEvent(data.owner, "taste invite opened")
	return new Response(null, {
		status: 201,
		headers: { "Set-Cookie": visitorCookie(id), "Cache-Control": "private, no-store" },
	})
}
