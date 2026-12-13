// The owner's Weekly email admin page (account menu, Admin): the owner's last 7 days as the email shows them, in the
// light or dark scheme and at phone or desktop width; "Send it to me", which sends exactly that to the owner's own
// address, outside the sent log; and how sending stands: the audience, the next scheduled send and the sent log's
// recent weeks as counts. Anyone but the owner gets a 404 (server/admin/access.ts). No address is ever shown.
import {
	type ActionFunctionArgs,
	type LoaderFunctionArgs,
	type MetaFunction,
	json,
} from "@remix-run/node"
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react"
import { type ReactNode, useEffect, useRef, useState } from "react"
import {
	WEEKLY_SEND_HOUR,
	WEEKLY_SEND_WEEKDAY,
	lastDays,
	rangeLabel,
	weekWindow,
} from "~/domain/weekly-email"
import { adminRefusal } from "~/server/admin/access"
import {
	WEEKLY_SENDING,
	appWeeklyDeps,
	sendTest,
	sentLogWeeks,
	weekFor,
	weeklyAudience,
} from "~/server/inbox/weekly.server"
import { type EmailScheme, withScheme } from "~/ui/admin/email-scheme"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Caption } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { getUserIdFromRequest } from "~/utils/auth"
import { query } from "~/utils/crate"

export { pageHeaders as headers } from "~/utils/headers"

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" }

/** The owner's id; anyone else gets a 404 before anything else is checked. */
async function owner(request: Request, cross?: { origin: string | null; expected: string }) {
	const userId = await getUserIdFromRequest({ request, fresh: true })
	const refusal = adminRefusal(userId, process.env, cross)
	if (refusal === 404) throw new Response("Not found", { status: 404, headers })
	if (refusal === 403)
		throw json({ sent: false, reason: "origin" } as const, { status: 403, headers })
	return userId as string
}

const message = (error: unknown) => (error as Error)?.message ?? "unknown"

/** A sent-log week for the table: counts only, and the days its email covers. */
interface LogWeek {
	week: string
	claimed: number
	sent: number
	empty: number
	failed: number
	covers: string | null
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

export async function loader({ request }: LoaderFunctionArgs) {
	const userId = await owner(request)
	const now = Date.now()
	const window = lastDays(now)
	// Each part fails on its own: only the owner sees this page, so it says what failed instead of a bare error page.
	const [preview, log, audience] = await Promise.all([
		weekFor(userId, window).then(
			(week) => ({
				email: week
					? { subject: week.email.subject, preheader: week.email.preheader, html: week.email.html }
					: null,
				error: null,
			}),
			(error) => ({ email: null, error: message(error) }),
		),
		sentLogWeeks(
			(sql, args) => query<{ week: string; state: string; n: number }>(sql, args),
			now,
		).then(
			(weeks): { weeks: LogWeek[]; error: string | null } => ({
				weeks: weeks.map(({ week, claimed, sent, empty, failed }) => {
					const covers = weekWindow(week)
					return {
						week,
						claimed,
						sent,
						empty,
						failed,
						covers: covers ? rangeLabel(covers) : null,
					}
				}),
				error: null,
			}),
			(error): { weeks: LogWeek[]; error: string | null } => ({ weeks: [], error: message(error) }),
		),
		weeklyAudience().then((ids) => ids.length),
	])
	return json(
		{
			range: rangeLabel(window),
			preview,
			log,
			sending: {
				audience: WEEKLY_SENDING.audience,
				members: audience,
				scheduled: WEEKLY_SENDING.scheduled,
				slot: `${WEEKDAYS[WEEKLY_SEND_WEEKDAY]}s at ${WEEKLY_SEND_HOUR}:00 Berlin time`,
			},
		},
		{ headers },
	)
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
	{ title: "Weekly email | Admin | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

const PANEL = "rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10"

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

/**
 * The email in a frame as tall as the email, in the picked scheme (ui/admin/email-scheme.ts). The body's bottom, not
 * the document's scroll height, which never drops below the frame's own. Same origin for the measuring only: no
 * scripts run.
 */
function EmailFrame({ html, scheme }: { html: string; scheme: EmailScheme }) {
	const ref = useRef<HTMLIFrameElement>(null)
	const [height, setHeight] = useState(800)
	const measure = () => {
		const doc = ref.current?.contentDocument
		const view = doc?.defaultView
		if (!doc?.body || !view) return
		const margin = Number.parseFloat(view.getComputedStyle(doc.body).marginBottom) || 0
		setHeight(Math.ceil(doc.body.getBoundingClientRect().bottom + margin + view.scrollY))
	}
	// The server-rendered frame can finish loading before React listens, so measure on mount too.
	useEffect(() => {
		const frame = ref.current
		if (!frame) return
		let late: ReturnType<typeof setTimeout> | undefined
		const loaded = () => {
			measure()
			// Posters arrive after load.
			clearTimeout(late)
			late = setTimeout(measure, 800)
		}
		if (frame.contentDocument?.readyState === "complete") loaded()
		frame.addEventListener("load", loaded)
		return () => {
			frame.removeEventListener("load", loaded)
			clearTimeout(late)
		}
	}, [])
	return (
		<iframe
			ref={ref}
			title="Weekly email"
			srcDoc={withScheme(html, scheme)}
			sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
			className="block w-full border-0"
			style={{ height, colorScheme: scheme }}
		/>
	)
}

function Preview() {
	const { range, preview } = useLoaderData<typeof loader>()
	const result = useActionData<typeof action>()
	const busy = useNavigation().state === "submitting"
	const [scheme, setScheme] = useState<EmailScheme>("light")
	const [width, setWidth] = useState<"desktop" | "phone">("desktop")
	const dark = scheme === "dark"
	const { email, error } = preview
	return (
		<section aria-labelledby="preview" className="flex min-w-0 flex-col gap-4">
			<div>
				<SectionHeading id="preview">Your week</SectionHeading>
				<p className="mt-1 text-sm text-gray-400">
					Your last 7 days ({range}), as the email shows them.
				</p>
			</div>
			{error ? (
				<p role="alert" className="text-red-300">
					Couldn't read your week: {error}
				</p>
			) : email ? (
				<>
					<div className="flex flex-wrap items-center gap-3">
						<SegmentedTabs
							label="Color scheme"
							value={scheme}
							onChange={(key) => setScheme(key as typeof scheme)}
							tabs={[
								{ key: "light", label: "Light" },
								{ key: "dark", label: "Dark" },
							]}
						/>
						<SegmentedTabs
							label="Width"
							className="max-sm:hidden"
							value={width}
							onChange={(key) => setWidth(key as typeof width)}
							tabs={[
								{ key: "desktop", label: "Desktop" },
								{ key: "phone", label: "Phone" },
							]}
						/>
						<Form method="post" className="sm:ml-auto">
							<PrimaryButton type="submit" disabled={busy} className="h-10 px-5 text-sm">
								{busy ? "Sending…" : "Send it to me"}
							</PrimaryButton>
						</Form>
					</div>
					<Result result={result} />
					<div
						className={`w-full overflow-hidden rounded-2xl ring-1 ring-white/10 ${dark ? "bg-[#1c1c1e]" : "bg-white"}`}
						style={{ maxWidth: width === "phone" ? 390 : 760 }}
					>
						<div
							className={`border-b px-5 py-4 ${dark ? "border-white/10 text-white" : "border-gray-200 text-gray-900"}`}
						>
							<p className="text-[17px] leading-snug font-bold">{email.subject}</p>
							<p className={`mt-1 truncate text-sm ${dark ? "text-gray-400" : "text-gray-500"}`}>
								GoodWatch · {email.preheader}
							</p>
						</div>
						<EmailFrame key={`${width}-${scheme}`} html={email.html} scheme={scheme} />
					</div>
				</>
			) : (
				<p className="text-gray-400">
					Your last 7 days have no Inbox lines, so there's no email to show or send. Members get no
					email in a week like this either.
				</p>
			)}
		</section>
	)
}

function Fact({ label, value, children }: { label: string; value: string; children: ReactNode }) {
	return (
		<div className={PANEL}>
			<Caption>{label}</Caption>
			<p className="mt-1.5 text-lg font-semibold text-white">{value}</p>
			<p className="mt-1 text-sm text-gray-400">{children}</p>
		</div>
	)
}

const STATES = ["claimed", "sent", "empty", "failed"] as const

function SentLog() {
	const { log } = useLoaderData<typeof loader>()
	return (
		<div className={PANEL}>
			<Caption>Sent log, last 8 weeks</Caption>
			{log.error ? (
				<p role="alert" className="mt-2 text-sm text-red-300">
					Couldn't read the sent log: {log.error}
				</p>
			) : log.weeks.length === 0 ? (
				<p className="mt-2 text-sm text-gray-400">
					No weeks yet. A week shows up here once the scheduled send claims it; "Send it to me"
					stays out of the log.
				</p>
			) : (
				<table className="mt-3 w-full text-sm tabular-nums">
					<thead>
						<tr className="text-left text-xs text-gray-400">
							<th className="pb-2 font-medium">Week</th>
							{STATES.map((state) => (
								<th key={state} className="pb-2 text-right font-medium capitalize">
									{state}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{log.weeks.map((week) => (
							<tr key={week.week} className="border-t border-white/10">
								<td className="py-2 pr-2">
									<span className="block font-semibold text-white">{week.week}</span>
									{week.covers && <span className="text-xs text-gray-400">{week.covers}</span>}
								</td>
								{STATES.map((state) => (
									<td
										key={state}
										className={`py-2 text-right ${week[state] === 0 ? "text-gray-600" : state === "failed" ? "text-red-300" : "text-white"}`}
									>
										{week[state]}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			)}
		</div>
	)
}

function Status() {
	const { sending } = useLoaderData<typeof loader>()
	const members = `${sending.members} ${sending.members === 1 ? "member" : "members"}`
	return (
		<section aria-labelledby="status" className="flex flex-col gap-3">
			<SectionHeading id="status" size="group">
				Sending
			</SectionHeading>
			<Fact label="Audience" value={sending.audience === "owner" ? "You only" : members}>
				{sending.audience === "owner"
					? "Members don't get it until #842 lets them choose a weekly email."
					: "The members who chose a weekly email."}
			</Fact>
			<Fact label="Next scheduled send" value={sending.scheduled ? sending.slot : "None"}>
				{sending.scheduled
					? "Each member's week, once."
					: `No schedule yet. #842 adds the send, ${sending.slot}.`}
			</Fact>
			<SentLog />
		</section>
	)
}

export default function WeeklyEmailAdmin() {
	return (
		<div className={`${WRAP} flex flex-col gap-6 pt-8 pb-16`}>
			<div>
				<Caption>Admin</Caption>
				<PageTitle className="mt-1 text-3xl text-white">Weekly email</PageTitle>
				<p className="mt-2 max-w-2xl text-gray-300">
					Only you can open this page. "Send it to me" sends the preview to your own address, as
					often as you like, and never touches the sent log.
				</p>
			</div>
			<div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
				<Preview />
				<Status />
			</div>
		</div>
	)
}
