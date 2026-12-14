import { signInvitation } from "~/server/profile/invite-receipt.server"
import { GUEST_RATING_LIMIT } from "~/domain/taste-rules"
import {
	createCookie,
	json,
	type LoaderFunctionArgs,
	type ActionFunctionArgs,
} from "@remix-run/node"
import {
	invitePage,
	inviteScores,
	inviteOwner,
	inviteTitles,
	revealInvite,
} from "~/server/profile/taste-invite.server"
import { fromThisSite, readJsonLimited } from "~/server/profile/request.server"

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" }

export async function loader({ request, params }: LoaderFunctionArgs) {
	const { owner, viewer } = await inviteOwner(request, params.handle ?? "")
	const after = new URL(request.url).searchParams.get("after")
	if (!after || owner === viewer) return new Response(null, { status: 400, headers })
	return json({ ...(await invitePage(owner, viewer, after)), member: Boolean(viewer) }, { headers })
}

// Only distinct title keys travel with the browser session. No guest scores or server-side journal.
async function guestHeaders(request: Request, keys: string[]) {
	const secret = process.env.BETTER_AUTH_SECRET
	if (!secret) return null
	const cookie = createCookie("gw-invite-turns", {
		path: "/api/taste-invite",
		httpOnly: true,
		secure: new URL(request.url).protocol === "https:",
		sameSite: "lax",
		secrets: [secret],
	})
	const previous = await cookie.parse(request.headers.get("Cookie"))
	const seen = new Set<string>(Array.isArray(previous) ? previous : [])
	for (const key of keys) seen.add(key)
	if (seen.size > GUEST_RATING_LIMIT) return null
	return { ...headers, "Set-Cookie": await cookie.serialize([...seen]) }
}

export async function action({ request, params }: ActionFunctionArgs) {
	const reject = () => new Response(null, { status: 400, headers })
	if (request.method !== "POST" || !request.headers.has("origin") || !fromThisSite(request))
		return reject()
	const body = await readJsonLimited(request, 1024)
	if (!body.ok) return reject()
	const { viewer, owner } = await inviteOwner(request, params.handle ?? "")
	if (!Array.isArray(body.value)) {
		const scores = await inviteScores(owner, viewer, body.value)
		if (!scores) return reject()
		const responseHeaders = viewer ? headers : await guestHeaders(request, Object.keys(scores))
		return responseHeaders ? json(scores, { headers: responseHeaders }) : reject()
	}
	// Keep outstanding five-title invitations usable during a rolling deploy.
	if (viewer) return reject()
	const result = revealInvite(await inviteTitles(owner), body.value)
	if (!result) return reject()
	const responseHeaders = await guestHeaders(
		request,
		result.picks.map((p) => p.key),
	)
	if (!responseHeaders) return reject()
	const secret = process.env.BETTER_AUTH_SECRET
	return json(
		{
			...result,
			token:
				secret && process.env.BETTER_AUTH_ENABLED === "true"
					? signInvitation(secret, result.picks)
					: null,
		},
		{ headers: responseHeaders },
	)
}
