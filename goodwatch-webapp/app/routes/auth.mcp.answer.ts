// Where the consent page (auth.mcp.consent.tsx) posts Allow or Deny. It answers with a page of its own that sends the
// browser on to the app, so the app's own redirects aren't checked against the consent form (handOffToApp).
import type { ActionFunctionArgs } from "@remix-run/node"
import { consentHeaders, handOffToApp, mcpConsentAction } from "~/server/auth/mcp-flow.server"

export const action = async ({ request }: ActionFunctionArgs) => {
	const answer = handOffToApp(await mcpConsentAction(request), request)
	for (const [key, value] of consentHeaders(request))
		if (!answer.headers.has(key)) answer.headers.set(key, value)
	return answer
}

export const loader = () => new Response(null, { status: 405, headers: { Allow: "POST" } })
