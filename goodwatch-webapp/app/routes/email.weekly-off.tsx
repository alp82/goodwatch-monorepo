// The Weekly email's one-tap off (Inbox spec, Turning it on and off): the email's "Turn it off" link opens this page
// with the member's id and a signed token. Opening it changes nothing, so link scanners that fetch it switch nothing
// off; its one button does. Mail apps POST to the same address from the List-Unsubscribe headers with
// `List-Unsubscribe=One-Click` (RFC 8058), which turns it off without the button. The token is the only proof needed: no sign-in, and
// no Origin check, since a mail provider's POST comes from elsewhere.
import {
	type ActionFunctionArgs,
	type LoaderFunctionArgs,
	type MetaFunction,
	json,
} from "@remix-run/node"
import {
	Form,
	Link,
	useActionData,
	useLoaderData,
	useNavigation,
	useSearchParams,
} from "@remix-run/react"
import { SETTINGS_PATHS } from "~/domain/member-paths"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { weeklyOffValid } from "~/server/inbox/weekly-off"
import { setUserSettings } from "~/server/user-settings.server"
import { PrimaryButton } from "~/ui/button/PrimaryButton"

export { pageHeaders as headers } from "~/utils/headers"

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" }

function signed(url: URL, form?: FormData) {
	const userId = url.searchParams.get("u") ?? form?.get("u")?.toString() ?? null
	const token = url.searchParams.get("t") ?? form?.get("t")?.toString() ?? null
	return weeklyOffValid(userId, token, process.env.BETTER_AUTH_SECRET) ? (userId as string) : null
}

export async function loader({ request }: LoaderFunctionArgs) {
	return json({ valid: signed(new URL(request.url)) !== null }, { headers })
}

/** The button and a mail app's one-click POST alike; the status is what a mail app reads (2xx means done). */
export async function action({ request }: ActionFunctionArgs) {
	const form = await request.formData().catch(() => undefined)
	const userId = signed(new URL(request.url), form)
	if (!userId) return json({ off: false }, { status: 400, headers })
	const saved = await setUserSettings({ user_id: userId, settings: { weekly_email: "off" } }).catch(
		(error) => {
			console.warn("Weekly email not turned off:", (error as Error)?.message)
			return null
		},
	)
	if (saved?.rowcount)
		captureProductEvent(userId, "weekly email switched", { on: false, from: "email" })
	return saved?.rowcount
		? json({ off: true }, { headers })
		: json({ off: false }, { status: 503, headers })
}

export const meta: MetaFunction = () => [
	{ title: "Turn off the weekly email | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

export default function WeeklyOff() {
	const { valid } = useLoaderData<typeof loader>()
	const done = useActionData<typeof action>()
	const busy = useNavigation().state !== "idle"
	const [params] = useSearchParams()
	const settings = (
		<Link to={SETTINGS_PATHS.inbox} className="font-semibold text-amber-300 hover:text-amber-200">
			Settings › Inbox and email
		</Link>
	)
	return (
		<div className="mx-auto flex max-w-lg flex-col items-center px-4 py-24 text-center">
			{done?.off ? (
				<>
					<h1 className="text-3xl font-bold text-gray-100">The weekly email is off</h1>
					<p className="mt-3 text-gray-300">
						No more weekly emails. Your Inbox behind the bell stays as it is; choose what reaches it
						in {settings}.
					</p>
				</>
			) : valid ? (
				<>
					<h1 className="text-3xl font-bold text-gray-100">Turn off the weekly email?</h1>
					<p className="mt-3 text-gray-300">
						You won't get the Wednesday email any more. Your Inbox behind the bell stays as it is.
					</p>
					<Form method="post" className="mt-8">
						<input type="hidden" name="u" value={params.get("u") ?? ""} />
						<input type="hidden" name="t" value={params.get("t") ?? ""} />
						<PrimaryButton type="submit" disabled={busy} className="px-5 py-3 text-sm">
							Turn off the weekly email
						</PrimaryButton>
					</Form>
					{done && !done.off && (
						<p role="alert" className="mt-4 text-sm text-red-300">
							Couldn't turn it off. Try again.
						</p>
					)}
				</>
			) : (
				<>
					<h1 className="text-3xl font-bold text-gray-100">This link doesn't work</h1>
					<p className="mt-3 text-gray-300">
						It may be cut short or copied wrong. Sign in and turn the weekly email off in {settings}
						.
					</p>
				</>
			)}
		</div>
	)
}
