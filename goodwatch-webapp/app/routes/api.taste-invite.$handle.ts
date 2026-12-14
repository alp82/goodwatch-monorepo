import { signInvitation } from "~/server/profile/invite-receipt.server"
import { json, type LoaderFunctionArgs, type ActionFunctionArgs } from "@remix-run/node"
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

export async function action({ request, params }: ActionFunctionArgs) {
	const reject = () => new Response(null, { status: 400, headers })
	if (request.method !== "POST" || !request.headers.has("origin") || !fromThisSite(request))
		return reject()
	const body = await readJsonLimited(request, 1024)
	if (!body.ok) return reject()
	const { viewer, owner } = await inviteOwner(request, params.handle ?? "")
	if (!Array.isArray(body.value)) {
		const scores = await inviteScores(owner, viewer, body.value)
		return scores ? json(scores, { headers }) : reject()
	}
	// Keep outstanding five-title invitations usable during a rolling deploy.
	if (viewer) return reject()
	const result = revealInvite(await inviteTitles(owner), body.value)
	if (!result) return reject()
	const secret = process.env.BETTER_AUTH_SECRET
	return json(
		{
			...result,
			token:
				secret && process.env.BETTER_AUTH_ENABLED === "true"
					? signInvitation(secret, result.picks)
					: null,
		},
		{ headers },
	)
}
