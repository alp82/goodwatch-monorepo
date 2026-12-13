// A shared badge's link preview: /og/badges/<handle>/<badge>.jpg, "the badge, big" (ui/og-image/BadgeCard.tsx). Every
// request first checks, as a signed-out visitor, that the member's Badges part is public, they aren't gone, and the
// step is reached; only then is a drawn card served (drawn once per step and kept in Valkey). Otherwise, and when the
// renderer is busy, the generic card answers, so a hidden badge never shows in a preview. The short lifetime lets a
// link-preview cache drop a badge soon after it's hidden.
import type { LoaderFunctionArgs } from "@remix-run/node"
import { badges, ladder } from "~/domain/badges"
import { badgeHue } from "~/domain/badge-colours"
import { previewShows, stepWords } from "~/domain/badge-moment"
import { loadProfileShell } from "~/server/profile/page.server"
import { matchesEtag } from "~/server/og-image/og-image-route.server"
import { imageEtag } from "~/server/og-image/store.server"
import { BadgeCard } from "~/ui/og-image/BadgeCard"
import { OG_IMAGE } from "~/ui/og-image/format"
import { getRedisCluster } from "~/utils/cache"
import { query } from "~/utils/crate"

const KEEP_SECONDS = 7 * 24 * 60 * 60
// A minute, like the generic card: a browser or link-preview cache that saw the badge drops it a minute after the
// member hides it, and asks again with the ETag (a 304 while nothing changed). The edge doesn't keep /og/ images.
const CACHE = "public, max-age=60"

async function generic() {
	const { getFallbackCard, getOgImage } = await import("~/server/og-image/og-image.server")
	// The home page's card draws the generic card on a process's first request.
	const fallback = getFallbackCard() ?? (await getOgImage("/").catch(() => null), getFallbackCard())
	if (!fallback)
		return new Response("Renderer unavailable", {
			status: 503,
			headers: { "Retry-After": "2", "Cache-Control": "no-store" },
		})
	return new Response(fallback, {
		headers: {
			"Content-Type": OG_IMAGE.type,
			"Content-Length": String(fallback.length),
			"Cache-Control": "public, max-age=60",
			"X-OG-Card": "fallback",
		},
	})
}

export async function loader({ params, request }: LoaderFunctionArgs) {
	const file = params.file ?? ""
	const handle = (params.handle ?? "").toLowerCase()
	const badge = badges.find((b) => file === `${b.id}.jpg` || file === `${b.id}.png`)
	if (!badge || !/^[a-z][a-z0-9_]{2,29}$/.test(handle))
		return new Response("Not Found", {
			status: 404,
			headers: { "Cache-Control": "public, max-age=60" },
		})
	// No cookie: the profile as a signed-out visitor sees it.
	const loaded = await loadProfileShell(
		new Request(`https://goodwatch.app/u/${handle}`),
		handle,
	).catch((error) => (error instanceof Response ? null : Promise.reject(error)))
	if (!loaded || loaded instanceof Response) return generic()
	const [row] = await query<{ step: number }>(
		"SELECT step FROM doc.user_badge WHERE user_id=? AND badge=?",
		[loaded.ownerId, badge.id],
	)
	const step = Number(row?.step ?? 0)
	if (!previewShows(loaded.shell.visibility, step)) return generic()
	const reached = ladder(badge, step)[step - 1]
	const key = `og-badge:v1:${loaded.ownerId}:${badge.id}:${step}:${loaded.shell.handle}`
	const redis = getRedisCluster()
	let image = await redis?.getBuffer(key).catch(() => null)
	if (!image) {
		try {
			const { renderOgCard } = await import("~/server/og-image/render.server")
			image = await renderOgCard(
				<BadgeCard
					badge={{
						index: badge.index,
						name: badge.name,
						words: reached ? stepWords(badge, reached.goal) : null,
						handle: loaded.shell.handle,
						hue: badgeHue(badge.index),
					}}
				/>,
			)
		} catch {
			return generic()
		}
		await redis?.setex(key, KEEP_SECONDS, image).catch(() => {})
	}
	const etag = imageEtag(image)
	const headers = { "Cache-Control": CACHE, ETag: etag }
	if (matchesEtag(request, etag)) return new Response(null, { status: 304, headers })
	return new Response(image, {
		headers: {
			...headers,
			"Content-Type": OG_IMAGE.type,
			"Content-Length": String(image.length),
			"X-OG-Card": "badge",
		},
	})
}
