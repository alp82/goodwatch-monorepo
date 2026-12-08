// The consent page an app such as Claude opens when a member connects it (#534: variant B, #570): a page of its own,
// without the site's navigation. The screen is ui/auth/ConsentScreen.tsx.
import type {
	ActionFunctionArgs,
	HeadersFunction,
	LoaderFunctionArgs,
	MetaFunction,
} from "@remix-run/node"
import { json } from "@remix-run/node"
import { useLoaderData } from "@remix-run/react"
import { STANDALONE } from "~/utils/standalone"
import { consentHeaders, mcpConsentAction, mcpConsentLoader } from "~/server/auth/mcp-flow.server"
import type { ConsentView } from "~/utils/mcp-connect"
import { ConsentScreen } from "~/ui/auth/ConsentScreen"

export const handle = STANDALONE

export const meta: MetaFunction = () => [
	{ title: "Connect an app | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

export const headers: HeadersFunction = ({ loaderHeaders, actionHeaders }) =>
	actionHeaders.has("Location") ? actionHeaders : loaderHeaders

export const loader = async ({ request }: LoaderFunctionArgs) => {
	const view = await mcpConsentLoader(request)
	const headers = consentHeaders(request)
	if (view instanceof Response) {
		for (const [key, value] of headers) if (!view.headers.has(key)) view.headers.set(key, value)
		// A redirect (sign in first) is followed; any other answer (an expired request, an unknown app) is the error page.
		if (view.status >= 300 && view.status < 400) return view
		throw view
	}
	return json(view, { headers })
}

export const action = async ({ request }: ActionFunctionArgs) => {
	const answer = await mcpConsentAction(request)
	for (const [key, value] of consentHeaders(request))
		if (!answer.headers.has(key)) answer.headers.set(key, value)
	if (answer.status >= 300 && answer.status < 400) return answer
	throw answer
}

export default function Consent() {
	return <ConsentScreen view={useLoaderData<typeof loader>() as ConsentView} />
}
