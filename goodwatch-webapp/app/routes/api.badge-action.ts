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
	if (
		(type !== "show" && type !== "movie") ||
		!Number.isSafeInteger(id) ||
		id < 1 ||
		(source !== "not_now" && !selectionSources.includes(source))
	)
		return new Response(null, { status: 400 })
	if (source !== "not_now") {
		const at = Date.now()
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
