import { json } from "@remix-run/node"
import { rateLimiter, type RateWindow } from "~/server/rate-limit.server"

export async function enforce(
	name: string,
	userId: string,
	windows: RateWindow[],
	message: string,
	key = userId,
) {
	const result = await rateLimiter.take(name, key, windows)
	if (result.allowed) return
	console.warn("[community] rate limit", name, userId)
	throw json(
		{ error: message, retryAfter: result.retryAfterSeconds },
		{
			status: 429,
			headers: { "Retry-After": String(result.retryAfterSeconds), "Cache-Control": "no-store" },
		},
	)
}
