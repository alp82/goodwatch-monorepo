import { signInvitation } from "~/server/profile/invite-receipt.server"
import { json, type ActionFunctionArgs } from "@remix-run/node"
import { inviteOwner, inviteTitles, revealInvite } from "~/server/profile/taste-invite.server"
import { fromThisSite, readJsonLimited } from "~/server/profile/request.server"

export async function action({ request, params }: ActionFunctionArgs) {
	const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" }
	const reject = () => new Response(null, { status: 400, headers })
	if (request.method !== "POST" || !request.headers.has("origin") || !fromThisSite(request))
		return reject()
	const body = await readJsonLimited(request, 1024)
	if (!body.ok) return reject()
	const { viewer, owner } = await inviteOwner(request, params.handle ?? "")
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
