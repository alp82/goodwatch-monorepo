import { getUserIdFromRequest } from "~/utils/auth"
import { adminRefusal } from "./access"

export const adminHeaders = {
	"Cache-Control": "private, no-store",
	"X-Robots-Tag": "noindex, nofollow",
}

export async function requireOwner(request: Request) {
	const userId = await getUserIdFromRequest({ request, fresh: true })
	const read = request.method === "GET" || request.method === "HEAD"
	const refusal = adminRefusal(
		userId,
		process.env,
		read
			? undefined
			: {
					origin: request.headers.get("Origin"),
					expected:
						process.env.APP_ORIGIN ||
						(process.env.NODE_ENV === "production"
							? "https://goodwatch.app"
							: new URL(request.url).origin),
				},
	)
	if (!userId || refusal === 404)
		throw new Response("Not found", { status: 404, headers: adminHeaders })
	if (refusal === 403) throw new Response("Forbidden", { status: 403, headers: adminHeaders })
	return userId
}
