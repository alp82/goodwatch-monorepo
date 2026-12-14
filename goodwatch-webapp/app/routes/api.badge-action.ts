import { query } from "~/utils/crate"
import { nextForGrid } from "~/server/tracking.server"
import { selectionSources, filterNames } from "~/domain/badge-selection"
import type { ActionFunctionArgs } from "@remix-run/node"
import { getUserIdFromRequest } from "~/utils/auth"
import { canonicalTitleId } from "~/utils/title-identity"
import { record } from "~/server/badges/record.server"

export async function action({ request }: ActionFunctionArgs) {
	if (request.method !== "POST" || request.headers.get("X-GoodWatch-Action") !== "1")
		return new Response(null, { status: 400 })
	const user = await getUserIdFromRequest({ request })
	if (!user) return new Response(null, { status: 401 })
	const body = await request.json().catch(() => null)
	const { type, id, source } = body ?? {}
	const at = Date.now()
	if (
		source === "ai-press" &&
		(type === "movie" || type === "show") &&
		Number.isSafeInteger(id) &&
		typeof body.token === "string" &&
		/^[a-f0-9-]{36}$/.test(body.token)
	) {
		await record(user, [
			{ type, id: canonicalTitleId(type, id), kind: "open", source, at, token: body.token },
		])
		return new Response(null, { status: 204 })
	}
	if (source === "zone") {
		if (typeof body.zone !== "string" || body.zone.length > 80)
			return new Response(null, { status: 400 })
		let zone: string
		try {
			zone = new Intl.DateTimeFormat("en", { timeZone: body.zone }).resolvedOptions().timeZone
		} catch {
			return new Response(null, { status: 400 })
		}
		const [last] = await query<{ payload: string }>(
			"SELECT payload FROM doc.user_badge_activity WHERE user_id=? AND kind='feature' AND event_id LIKE ? ORDER BY logged_at DESC LIMIT 1",
			[user, '["zone",%'],
		)
		if (!last || JSON.parse(last.payload).zone !== zone)
			await record(user, [{ type: "member", id: 0, at, source, kind: "feature", zone }])
		return new Response(null, { status: 204 })
	}
	if (source === "portrait" || source === "taste-print") {
		await record(user, [{ type: "member", id: 0, at, source, kind: "feature" }])
		return new Response(null, { status: 204 })
	}
	if (source === "card" && typeof body.list === "string" && body.list.length < 100) {
		const [card] = await query<{ theme: string; design: string }>(
			"SELECT design,theme FROM doc.user_list WHERE user_id=? AND id=? AND deleted_at IS NULL AND visibility<>'private'",
			[user, body.list],
		)
		if (card)
			await record(user, [
				{
					type: "member",
					id: 0,
					at,
					source,
					kind: "feature",
					list: body.list,
					theme: card.theme,
					design: card.design,
				},
			])
		return new Response(null, { status: 204 })
	}
	if (
		(type !== "show" && type !== "movie") ||
		!Number.isSafeInteger(id) ||
		id < 1 ||
		(!["not_now", "grid", "stream", "fingerprint"].includes(source) &&
			!selectionSources.includes(source))
	)
		return new Response(null, { status: 400 })
	if (source === "pulse" || source === "following") {
		if (
			typeof body.handle !== "string" ||
			body.handle.length > 64 ||
			typeof body.activityKind !== "string"
		)
			return new Response(null, { status: 400 })
		const { activityPick } = await import("~/server/community/activity.server")
		const entity = await activityPick(user, source, body.handle, body.activityKind, type, id)
		if (entity)
			await record(user, [
				{
					type,
					id: canonicalTitleId(type, id),
					kind: "open",
					source,
					at,
					surface: "web",
					selection: { source, at, entity, filters: [] },
				},
			])
	} else if (["grid", "stream", "fingerprint"].includes(source)) {
		const titleId = canonicalTitleId(type, id)
		const next = source === "grid" && type === "show" ? await nextForGrid(user, titleId) : null
		if (source !== "grid" || next)
			await record(user, [
				{
					type,
					id: titleId,
					at,
					source,
					kind: "feature",
					season: next?.season,
					episode: next?.number,
				},
			])
	} else if (source !== "not_now") {
		const { position, listId, entity } = body
		const filters = filterNames.filter(
			(name) => Array.isArray(body.filters) && body.filters.includes(name),
		)
		await record(user, [
			{
				type,
				id: canonicalTitleId(type, id),
				at,
				source,
				kind: "open",
				selection: {
					source,
					at,
					filters,
					position: Number.isSafeInteger(position) && position > 0 ? position : undefined,
					listId: typeof listId === "string" && /^[a-f0-9-]{36}$/.test(listId) ? listId : undefined,
					entity:
						typeof entity === "string" && /^[a-zA-Z0-9_:,.-]{1,500}$/.test(entity)
							? entity
							: undefined,
				},
			},
		])
	} else
		await record(user, [
			{ type, id: canonicalTitleId(type, id), at: Date.now(), source, kind: "mark", added: true },
		])
	return new Response(null, { status: 204 })
}
