import { fromThisSite, readJsonLimited } from "~/server/profile/request.server"
import { getUserFromRequest } from "~/utils/auth"
import type { ActionFunctionArgs } from "@remix-run/node"

export function communityAction(
	change: (
		user: NonNullable<Awaited<ReturnType<typeof getUserFromRequest>>>,
		handle: string,
		on: boolean,
	) => Promise<unknown>,
) {
	return async ({ request }: ActionFunctionArgs) => {
		const headers = { "Cache-Control": "no-store" }
		if (request.method !== "POST")
			return Response.json({ error: "Use POST" }, { status: 405, headers })
		if (!fromThisSite(request))
			return Response.json({ error: "Origin mismatch" }, { status: 403, headers })
		const user = await getUserFromRequest({ request, fresh: true })
		if (!user?.id) return Response.json({ error: "Sign in first." }, { status: 401, headers })
		const read = await readJsonLimited(request, 1024)
		const body = read.ok ? read.value : null
		if (
			!body ||
			typeof body !== "object" ||
			!("on" in body) ||
			typeof body.on !== "boolean" ||
			!("handle" in body) ||
			typeof body.handle !== "string"
		)
			return Response.json({ error: "Invalid request" }, { status: 400, headers })
		try {
			return Response.json(await change(user, body.handle, body.on), { headers })
		} catch (error) {
			if (error instanceof Response) return error
			throw error
		}
	}
}
