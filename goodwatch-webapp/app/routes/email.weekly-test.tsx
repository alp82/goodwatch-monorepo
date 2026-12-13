// The owner's Weekly email test (Inbox spec, The owner's test first): the owner's last 7 days as the email shows them,
// and a button that sends exactly that to the owner's own address, as often as the owner likes while the design
// changes. The owner is the first id in the staff list; everyone else gets a 404. Nothing here writes the sent log.
import {
	type ActionFunctionArgs,
	type LoaderFunctionArgs,
	type MetaFunction,
	json,
} from "@remix-run/node"
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react"
import { useRef, useState } from "react"
import { rangeLabel, lastDays } from "~/domain/weekly-email"
import { appWeeklyDeps, sendTest, testPageRefusal, weekFor } from "~/server/inbox/weekly.server"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { PageTitle } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { getUserIdFromRequest } from "~/utils/auth"

export { pageHeaders as headers } from "~/utils/headers"

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" }

/** The owner's id; anyone else gets a 404 before anything else is checked. */
async function owner(request: Request, cross?: { origin: string | null; expected: string }) {
	const userId = await getUserIdFromRequest({ request, fresh: true })
	const refusal = testPageRefusal(userId, process.env, cross)
	if (refusal === 404) throw new Response("Not found", { status: 404, headers })
	if (refusal === 403)
		throw json({ sent: false, reason: "origin" } as const, { status: 403, headers })
	return userId as string
}

export async function loader({ request }: LoaderFunctionArgs) {
	const userId = await owner(request)
	const window = lastDays(Date.now())
	try {
		const week = await weekFor(userId, window)
		return json(
			{
				range: rangeLabel(window),
				email: week
					? { subject: week.email.subject, preheader: week.email.preheader, html: week.email.html }
					: null,
				error: null,
			},
			{ headers },
		)
	} catch (error) {
		// Only the owner sees this page: say what failed instead of a bare error page.
		return json(
			{ range: rangeLabel(window), email: null, error: (error as Error)?.message ?? "unknown" },
			{ headers },
		)
	}
}

export async function action({ request }: ActionFunctionArgs) {
	const expected =
		process.env.APP_ORIGIN ||
		(process.env.NODE_ENV === "production" ? "https://goodwatch.app" : new URL(request.url).origin)
	const userId = await owner(request, { origin: request.headers.get("Origin"), expected })
	const result = await sendTest(userId, appWeeklyDeps).catch(
		() => ({ sent: false, reason: "failed" }) as const,
	)
	return json(result, { headers })
}

export const meta: MetaFunction = () => [
	{ title: "Weekly email test | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

function Result({ result }: { result: ReturnType<typeof useActionData<typeof action>> }) {
	if (!result) return null
	if (result.sent)
		return (
			<output className="text-sm text-emerald-300">
				Sent to your own address: “{result.subject}”.
			</output>
		)
	return (
		<p role="alert" className="text-sm text-red-300">
			{result.reason === "empty"
				? "Nothing to send: your last 7 days have no Inbox lines."
				: "Couldn't send it. Try again in a minute."}
		</p>
	)
}

/** The email in a frame that grows to its height. Same origin for the measuring only: the frame runs no scripts. */
function EmailFrame({ html }: { html: string }) {
	const ref = useRef<HTMLIFrameElement>(null)
	const [height, setHeight] = useState(1200)
	const measure = () => {
		const doc = ref.current?.contentDocument
		if (doc) setHeight(doc.documentElement.scrollHeight)
	}
	return (
		<iframe
			ref={ref}
			title="Weekly email"
			srcDoc={html}
			sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
			onLoad={() => {
				measure()
				// Posters arrive after load.
				setTimeout(measure, 800)
			}}
			className="block w-full border-0"
			style={{ height }}
		/>
	)
}

export default function WeeklyEmailTest() {
	const { range, email, error } = useLoaderData<typeof loader>()
	const result = useActionData<typeof action>()
	const busy = useNavigation().state === "submitting"
	const [phone, setPhone] = useState(false)
	return (
		<div className={`${WRAP} flex flex-col gap-5 pt-8 pb-16`}>
			<PageTitle>Weekly email test</PageTitle>
			<p className="max-w-2xl text-gray-300">
				Only you can open this page. It shows your last 7 days ({range}) as the weekly email shows
				them, and sends that email to your own address. Members don't get it yet.
			</p>
			{error ? (
				<p role="alert" className="max-w-2xl text-red-300">
					Couldn't read your week: {error}
				</p>
			) : email ? (
				<>
					<div className="flex flex-wrap items-center gap-3">
						<Form method="post">
							<PrimaryButton type="submit" disabled={busy} className="h-10 px-5 text-sm">
								{busy ? "Sending…" : "Send it to me"}
							</PrimaryButton>
						</Form>
						<button
							type="button"
							aria-pressed={phone}
							onClick={() => setPhone((p) => !p)}
							className="h-10 cursor-pointer rounded-full px-4 text-sm font-semibold text-gray-200 ring-1 ring-white/15 hover:bg-white/[0.06]"
						>
							{phone ? "Desktop width" : "Phone width"}
						</button>
						<Result result={result} />
					</div>
					<div
						className="overflow-hidden rounded-2xl bg-white ring-1 ring-white/10"
						style={{ maxWidth: phone ? 390 : 760 }}
					>
						<div className="border-b border-gray-200 px-5 py-4 text-gray-900">
							<p className="text-[17px] leading-snug font-bold">{email.subject}</p>
							<p className="mt-1 truncate text-sm text-gray-500">GoodWatch · {email.preheader}</p>
						</div>
						<EmailFrame key={String(phone)} html={email.html} />
					</div>
				</>
			) : (
				<p className="text-gray-400">
					Your last 7 days have no Inbox lines, so there's no email to show or send. Members get no
					email in a week like this either.
				</p>
			)}
		</div>
	)
}
