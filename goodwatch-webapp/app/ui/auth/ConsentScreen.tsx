// The consent page's screen (routes/auth.mcp.consent.tsx, #534: variant B, #570): what an app such as Claude asks for,
// and the member's answer. The member can narrow a write request to read-only. Layout E of the 2026-12-08
// prototype: the lists fold to one line each, so Allow and Deny are on a phone's first screen, in the page's flow.
import {
	BookmarkIcon,
	ChartBarIcon,
	CheckIcon,
	ChevronDownIcon,
	GlobeAltIcon,
	NoSymbolIcon,
	PencilSquareIcon,
	PlayCircleIcon,
	StarIcon,
	TvIcon,
} from "@heroicons/react/24/outline"
import { ExclamationTriangleIcon, ShieldCheckIcon } from "@heroicons/react/24/solid"
import { Form, useLocation } from "@remix-run/react"
import { type ComponentType, type ReactNode, type SVGProps, useState } from "react"
import type { ConsentApp, ConsentView } from "~/utils/mcp-connect"
import { ConnectAppBadge, GoodWatchBadge } from "./connect"
import {
	APP_CAN_CHANGE,
	APP_CAN_CHANGE_SHORT,
	APP_CAN_NEVER,
	APP_CAN_NEVER_SHORT,
	APP_CAN_SEE,
	APP_CAN_SEE_SHORT,
	CONNECTED_APPS_PATH,
} from "~/ui/connector/connector"
import { Spinner } from "~/ui/wait/Spinner"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { PageTitle } from "~/ui/heading"

type Item = { icon: ComponentType<SVGProps<SVGSVGElement>>; text: string }
const SEE_ICONS = [StarIcon, PlayCircleIcon, ChartBarIcon, TvIcon]
const CHANGE_ICONS = [PlayCircleIcon, StarIcon, BookmarkIcon, PencilSquareIcon, GlobeAltIcon]
const CAN_SEE: Item[] = APP_CAN_SEE.map((text, i) => ({ icon: SEE_ICONS[i] ?? StarIcon, text }))
const CAN_CHANGE: Item[] = APP_CAN_CHANGE.map((text, i) => ({
	icon: CHANGE_ICONS[i] ?? PencilSquareIcon,
	text,
}))
const CAN_NEVER: Item[] = APP_CAN_NEVER.map((text) => ({ icon: NoSymbolIcon, text }))

type Access = "read" | "write"

export function ConsentScreen({ view }: { view: ConsentView }) {
	const { app } = view
	const [leaving, setLeaving] = useState<"allow" | "deny" | null>(null)
	const [access, setAccess] = useState<Access>("write")
	// The signed query goes back with the answer; the action checks it again.
	const { search } = useLocation()
	// An unverified app's name is only what it calls itself, so its Allow doesn't repeat it.
	const allowLabel = !app.verified
		? "Allow"
		: view.canChange && access === "read"
			? "Allow, read-only"
			: `Allow ${app.name}`
	// The body is a fixed-height flex column: without shrink-0 the background would stop at the first screen.
	return (
		<div className="min-h-screen shrink-0 bg-gray-950 text-gray-300">
			<div className="mx-auto flex min-h-screen max-w-lg flex-col gap-5 px-5 py-8 sm:gap-7 sm:px-8 sm:py-20">
				{leaving ? (
					<>
						<Wordmark />
						<Leaving app={app} allowed={leaving === "allow"} />
					</>
				) : (
					<>
						<Header app={app} />
						<SignedInAs email={view.email} restartUrl={view.restartUrl} />
						<div className="space-y-2 sm:space-y-3">
							{view.canChange && <AccessChoice access={access} onChange={setAccess} />}
							<Fold title={`${app.name} can see`} summary={APP_CAN_SEE_SHORT} items={CAN_SEE} />
							{view.canChange ? (
								<Fold
									title={
										access === "write"
											? `${app.name} can change`
											: `${app.name} can't change anything`
									}
									summary={access === "write" ? APP_CAN_CHANGE_SHORT : "You chose See only"}
									items={CAN_CHANGE}
									dim={access === "read"}
								/>
							) : (
								<p className="rounded-xl bg-gray-900/70 px-4 py-3 sm:px-5 sm:py-4 text-sm text-gray-400 ring-1 ring-gray-800">
									{app.name} asked to see only. It can't change anything.
								</p>
							)}
							<Fold
								title={`${app.name} can never see or change`}
								summary={APP_CAN_NEVER_SHORT}
								items={CAN_NEVER}
								dim
							/>
						</div>
					</>
				)}
				{/* A plain post to auth.mcp.answer.ts, whose page sends the browser on to the app. Deny comes first, so the
				    Enter key never allows; the column shows Allow on top. */}
				<Form
					id="mcp-consent"
					method="post"
					action={`/auth/mcp/answer${search}`}
					reloadDocument
					className={leaving ? "hidden" : "flex flex-col-reverse gap-3 sm:pt-1"}
				>
					<button
						type="submit"
						name="decision"
						value="deny"
						onClick={() => setTimeout(() => setLeaving("deny"))}
						className="cursor-pointer rounded-lg border border-gray-600 bg-gray-800 px-4 py-3 font-semibold sm:py-3.5 text-gray-100 hover:bg-gray-700"
					>
						Deny
					</button>
					<PrimaryButton
						variant="rect"
						type="submit"
						name="decision"
						value="allow"
						onClick={() => setTimeout(() => setLeaving("allow"))}
						className="cursor-pointer px-4 py-3 sm:py-3.5"
					>
						{allowLabel}
					</PrimaryButton>
				</Form>
				{!leaving && (
					<p className="text-center text-xs leading-relaxed text-gray-500">
						Disconnect {app.name} any time in Settings, Connected apps.
					</p>
				)}
			</div>
		</div>
	)
}

function Wordmark() {
	return (
		<p className="text-center text-2xl font-black tracking-tight text-white">
			Good<span className="text-amber-400">Watch</span>
		</p>
	)
}

function Header({ app }: { app: ConsentApp }) {
	return (
		<div className="text-center">
			<div className="mb-5 sm:mb-9">
				<Wordmark />
			</div>
			<div className="mb-5 flex items-center justify-center gap-3 sm:mb-6">
				<ConnectAppBadge app={app} />
				<span className="flex items-center gap-1 text-gray-500" aria-hidden="true">
					<span className="h-1 w-1 rounded-full bg-current" />
					<span className="h-1 w-1 rounded-full bg-current" />
					<span className="h-1 w-1 rounded-full bg-current" />
				</span>
				<GoodWatchBadge />
			</div>
			<PageTitle className="text-2xl text-white sm:text-3xl">
				{app.name} wants to access your GoodWatch
			</PageTitle>
			{app.verified ? (
				<p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-gray-400 sm:mt-3">
					<ShieldCheckIcon className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
					{app.knownBy === "return"
						? `Returns you to ${app.returnsTo}`
						: `Details published by ${app.host}`}
				</p>
			) : (
				// GoodWatch can't check who made the app: its name is what it calls itself.
				<p
					role="alert"
					className="mt-2 sm:mt-3 flex items-center justify-center gap-1.5 text-sm text-amber-200"
				>
					<ExclamationTriangleIcon className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
					<span>
						<strong className="font-semibold text-amber-100">Unverified app</strong> on {app.host}
					</span>
				</p>
			)}
		</div>
	)
}

// "Not you?" signs out and starts the app's request again, so it asks the right member to sign in.
function SignedInAs({ email, restartUrl }: { email: string; restartUrl: string }) {
	const [busy, setBusy] = useState(false)
	// Straight to the sign-out route: rerunning this page's loader signed out would race the restart.
	const switchAccount = async () => {
		setBusy(true)
		try {
			await fetch("/api/auth/sign-out", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: "{}",
			})
		} catch {}
		window.location.assign(restartUrl)
	}
	return (
		<div className="flex items-center gap-3 rounded-xl bg-gray-900/70 px-4 py-3 ring-1 ring-gray-700">
			<span
				aria-hidden="true"
				className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-700 font-semibold text-white"
			>
				{email.slice(0, 1).toUpperCase()}
			</span>
			<div className="min-w-0 flex-1 text-sm">
				<p className="text-gray-400">Signed in as</p>
				<p data-feedback-private className="truncate font-medium text-gray-100">
					{email}
				</p>
			</div>
			<button
				type="button"
				onClick={switchAccount}
				disabled={busy}
				className="cursor-pointer text-sm font-medium text-amber-500 hover:text-amber-400"
			>
				{busy ? <Spinner size="small" /> : "Not you?"}
			</button>
		</div>
	)
}

// The access the member grants, as two options in one pill. Real radios in the form, so the answer posts with it.
function AccessChoice({
	access,
	onChange,
}: {
	access: Access
	onChange: (access: Access) => void
}) {
	const option = (value: Access, label: string) => (
		<label className="flex-1 cursor-pointer rounded-md px-3 py-2 text-center sm:py-2.5 text-sm font-semibold text-gray-300 transition-colors hover:text-white has-[:checked]:bg-gray-100 has-[:checked]:text-gray-950 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-amber-400">
			<input
				form="mcp-consent"
				type="radio"
				name="access"
				value={value}
				checked={access === value}
				onChange={() => onChange(value)}
				className="sr-only"
			/>
			{label}
		</label>
	)
	return (
		<fieldset className="mb-3 sm:mb-5 flex gap-1 rounded-lg bg-gray-800 p-1 ring-1 ring-gray-700">
			<legend className="sr-only">Choose access</legend>
			{option("read", "See only")}
			{option("write", "See and change")}
		</fieldset>
	)
}

// One list, folded to its title and a one-line summary.
function Fold({
	title,
	summary,
	items,
	dim = false,
}: {
	title: string
	summary: string
	items: Item[]
	dim?: boolean
}) {
	return (
		<details className="group rounded-xl bg-gray-900/70 ring-1 ring-gray-800 [&_summary::-webkit-details-marker]:hidden">
			<summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 sm:px-5 sm:py-4">
				<div className="min-w-0 flex-1">
					<p className="text-sm font-semibold text-white">{title}</p>
					<p className="truncate text-sm text-gray-400">{summary}</p>
				</div>
				<ChevronDownIcon
					className="h-5 w-5 shrink-0 text-gray-500 transition-transform group-open:rotate-180"
					aria-hidden="true"
				/>
			</summary>
			<ul className="space-y-1.5 px-4 pb-4 text-sm sm:space-y-2 sm:px-5 sm:pb-5">
				{items.map(({ icon: Icon, text }) => (
					<li
						key={text}
						className={`flex items-start gap-3 ${dim ? "text-gray-500" : "text-gray-200"}`}
					>
						<Icon
							className={`mt-0.5 h-4 w-4 shrink-0 ${dim ? "text-gray-600" : "text-amber-400"}`}
							aria-hidden="true"
						/>
						<span>{text}</span>
					</li>
				))}
			</ul>
		</details>
	)
}

// After the choice the browser goes back to the app; this shows while it does.
function Leaving({ app, allowed }: { app: ConsentApp; allowed: boolean }): ReactNode {
	return (
		<div aria-live="polite" className="flex flex-col items-center gap-4 py-8 text-center">
			{allowed ? (
				<CheckIcon
					className="h-12 w-12 rounded-full bg-emerald-900 p-2.5 text-emerald-300"
					aria-hidden="true"
				/>
			) : (
				<NoSymbolIcon className="h-12 w-12 text-gray-400" aria-hidden="true" />
			)}
			<PageTitle className="text-2xl text-white">
				{allowed ? `${app.name} is connected` : `${app.name} was not connected`}
			</PageTitle>
			<div className="flex items-center gap-2 text-gray-400">
				<Spinner size="small" /> Taking you back to{" "}
				{app.returnsTo === "this computer" ? app.name : app.returnsTo}…
			</div>
			{allowed && (
				<p className="text-sm text-gray-500">
					You can disconnect it in{" "}
					<a href={CONNECTED_APPS_PATH} className="text-amber-500 hover:text-amber-400">
						Settings, Connected apps
					</a>
					.
				</p>
			)}
		</div>
	)
}
