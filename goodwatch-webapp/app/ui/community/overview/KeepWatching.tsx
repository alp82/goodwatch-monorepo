// "Keep watching together": YepWatch opens with its own full-width row (the app's screens and steps, the browser
// first); under it the Discord card and the Weekly email (the real email, shown small) share a row; the taste invite
// (members) and GitHub are quiet lines at the end.
import { EnvelopeIcon, UsersIcon } from "@heroicons/react/24/outline"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { SETTINGS_PATHS } from "~/domain/member-paths"
import type { DiscordCounts } from "~/server/community/discord-counts.server"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { SiteEmblem } from "~/ui/brand/SiteArtwork"
import { GITHUB_URL, GitHubMark } from "~/ui/footer/links"
import { Kicker, MoreLink } from "~/ui/info-page"
import { SectionHead } from "~/ui/profile/taste/parts"
import { YEPWATCH_ANDROID_URL, YEPWATCH_IOS_URL, YEPWATCH_WEB_URL } from "~/ui/yepwatch/links"
import { assetUrl } from "~/utils/asset-url"
import { useAuthHref } from "~/utils/auth-href"
import { DiscordCard } from "./DiscordCard"

/** The sample Weekly email's HTML (routes/api.community.weekly-email.ts). */
const WEEKLY_EMAIL_PATH = "/api/community/weekly-email"
const CARD = "rounded-3xl bg-white/[0.04] ring-1 ring-white/10"

/** The /yepwatch page's steps and screens. */
const STEPS = [
	["02-couch-setup", "Invite friends", "Choose your services, share a room link."],
	["03-yep", "Vote in private", "Yep or Nope on your own phone."],
	["05-match", "Find a match", "What got a Yep from everyone."],
	["08-decided", "Pick together", "Agree on one, see where it streams."],
] as const

export type WeeklyEmailHead = { subject: string; sent: number }

function YepWatchBand() {
	return (
		<div className={`relative isolate overflow-hidden p-5 sm:p-8 lg:p-12 ${CARD}`}>
			<div
				aria-hidden
				className="absolute inset-0 -z-10 bg-radial-[at_75%_45%] from-amber-500/[0.13] to-transparent to-60%"
			/>
			<div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:gap-12">
				<div className="flex flex-col">
					<div className="flex items-center gap-3">
						<img
							className="size-10 rounded-xl"
							src={assetUrl("/images/yepwatch/icon.webp")}
							alt=""
							loading="lazy"
							width={40}
							height={40}
						/>
						<Kicker>YepWatch</Kicker>
					</div>
					<h3 className="mt-5 max-w-md font-display text-3xl leading-[1.08] font-bold tracking-tight text-balance text-white sm:text-5xl">
						Find a movie you all want to watch.
					</h3>
					<p className="mt-4 max-w-md leading-relaxed text-gray-300 sm:text-lg">
						Our app for movie night. Share a room, vote on your own phones and see what you agree
						on. Friends join in a browser, no sign-up.
					</p>
					<PrimaryButton
						href={YEPWATCH_WEB_URL}
						target="_blank"
						rel="noreferrer"
						variant="rect"
						className="mt-7 inline-flex min-h-12 w-fit items-center px-5"
					>
						Open YepWatch in your browser
					</PrimaryButton>
					<div className="mt-2 flex flex-wrap gap-x-6 text-sm [&_a]:min-h-10">
						<MoreLink to={YEPWATCH_ANDROID_URL}>Android · Google Play beta</MoreLink>
						<MoreLink to={YEPWATCH_IOS_URL}>iPhone · TestFlight</MoreLink>
					</div>
				</div>
				{/* Four screens in a row, each with its step underneath. Phones show three; the last step needs room. */}
				<ol className="grid grid-cols-3 items-start gap-3 sm:grid-cols-4 sm:gap-5 xl:gap-6">
					{STEPS.map(([file, title, detail], i) => (
						<li
							key={file}
							className={`flex flex-col gap-3 sm:gap-4 ${i === 3 ? "max-sm:hidden" : ""}`}
						>
							<a
								href={YEPWATCH_WEB_URL}
								target="_blank"
								rel="noreferrer"
								aria-label={`${title}, open YepWatch`}
								className="block overflow-hidden rounded-[1.1rem] shadow-2xl ring-[3px] shadow-black/50 ring-gray-700 transition duration-300 ease-out motion-safe:hover:-translate-y-1.5 sm:rounded-[1.5rem] sm:ring-4"
							>
								<img
									src={assetUrl(`/images/yepwatch/${file}.webp`)}
									alt=""
									loading="lazy"
									decoding="async"
									width={540}
									height={1200}
									className="h-auto w-full"
								/>
							</a>
							<div className="px-0.5">
								<p className="flex gap-1.5 text-sm leading-snug font-semibold text-white sm:text-base">
									<span className="shrink-0 text-amber-400 tabular-nums">{i + 1}.</span>
									{title}
								</p>
								<p className="mt-1 hidden text-sm leading-snug text-gray-400 sm:block">{detail}</p>
							</div>
						</li>
					))}
				</ol>
			</div>
		</div>
	)
}

/**
 * The sample email in a frame as tall as the email (the admin preview's way: measure the body's bottom once loaded and
 * again after the posters). Same origin for the measuring only; no scripts run in it.
 */
function EmailFrame() {
	const ref = useRef<HTMLIFrameElement>(null)
	const [height, setHeight] = useState(720)
	useEffect(() => {
		const frame = ref.current
		if (!frame) return
		const measure = () => {
			const doc = frame.contentDocument
			const view = doc?.defaultView
			if (!doc?.body || !view) return
			const margin = Number.parseFloat(view.getComputedStyle(doc.body).marginBottom) || 0
			setHeight(Math.ceil(doc.body.getBoundingClientRect().bottom + margin + view.scrollY))
		}
		let late: ReturnType<typeof setTimeout> | undefined
		const loaded = () => {
			measure()
			clearTimeout(late)
			late = setTimeout(measure, 800)
		}
		if (
			frame.contentDocument?.readyState === "complete" &&
			frame.contentDocument.body?.childElementCount
		)
			loaded()
		frame.addEventListener("load", loaded)
		// The column narrows on rotate or resize; the email reflows and its height with it.
		const ro = new ResizeObserver(() => measure())
		ro.observe(frame)
		return () => {
			frame.removeEventListener("load", loaded)
			ro.disconnect()
			clearTimeout(late)
		}
	}, [])
	return (
		<iframe
			ref={ref}
			title="Weekly email"
			src={WEEKLY_EMAIL_PATH}
			loading="lazy"
			sandbox="allow-same-origin"
			tabIndex={-1}
			scrolling="no"
			className="pointer-events-none block w-full border-0 bg-[#f3f4f6]"
			style={{ height, colorScheme: "light" }}
		/>
	)
}

/** The email in a light mail window. Not interactive: it shows what arrives, the button sits next to it. */
function WeeklyEmailMail({
	email,
	className = "",
}: {
	email: WeeklyEmailHead
	className?: string
}) {
	const sent = new Date(email.sent).toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
		timeZone: "Europe/Berlin",
	})
	return (
		<figure
			className={`overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 shadow-black/50 ring-black/10 ${className}`}
		>
			<figcaption className="sr-only">A Weekly email</figcaption>
			{/* The mail app's header: who it's from, when, and the subject. */}
			<div className="flex items-center gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3 sm:px-5 sm:py-4">
				<span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gray-900 sm:size-10">
					<SiteEmblem height={18} color="#f59e0b" />
				</span>
				<div className="min-w-0 flex-1">
					<p className="flex items-baseline justify-between gap-3 text-sm">
						<span className="truncate font-semibold text-gray-900">GoodWatch</span>
						<span className="shrink-0 text-xs text-gray-500">{sent}</span>
					</p>
					<p className="truncate text-sm text-gray-700">{email.subject}</p>
				</div>
			</div>
			<EmailFrame />
		</figure>
	)
}

function WeeklyEmail({ email, guest }: { email: WeeklyEmailHead | null; guest: boolean }) {
	const href = useAuthHref()
	return (
		<div className={`flex flex-col gap-8 p-5 sm:p-8 lg:col-span-5 ${CARD}`}>
			<div className="flex flex-col gap-4">
				<div className="flex items-center gap-3">
					<span className="flex size-10 items-center justify-center rounded-xl bg-white/[0.06] text-amber-400 ring-1 ring-white/10">
						<EnvelopeIcon className="size-5" />
					</span>
					<Kicker>Weekly email</Kicker>
				</div>
				<h3 className="font-display text-2xl leading-[1.15] font-bold tracking-tight text-balance text-white sm:text-3xl">
					Every Wednesday, your week in one email.
				</h3>
				<div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
					<PrimaryButton
						to={guest ? href("sign-up") : SETTINGS_PATHS.inbox}
						variant="rect"
						className="inline-flex min-h-11 w-fit items-center px-5"
					>
						{guest ? "Sign up to get it" : "Turn on the Weekly email"}
					</PrimaryButton>
					<p className="text-sm text-gray-400">
						{guest ? "Free. Off with one tap." : "Or choose what's in it."}
					</p>
				</div>
			</div>
			{email && (
				// The real email, drawn small: it shows what arrives, the card's words stay short.
				<div className="relative mx-auto w-full max-w-md pb-2 sm:px-4 lg:mt-auto">
					<div
						aria-hidden
						className="absolute inset-x-6 top-3 bottom-0 hidden rotate-[3deg] rounded-2xl bg-white/70 shadow-xl shadow-black/40 sm:inset-x-8 sm:block"
					/>
					<WeeklyEmailMail
						email={email}
						className="relative [zoom:0.74] transition-transform duration-500 ease-out motion-reduce:transition-none sm:-rotate-1 sm:hover:rotate-0 lg:[zoom:0.68]"
					/>
				</div>
			)}
		</div>
	)
}

function QuietLines({ invite }: { invite: string | null }) {
	const rows: {
		key: string
		icon: ReactNode
		title: string
		text: string
		to: string
		link: string
	}[] = [
		...(invite
			? [
					{
						key: "invite",
						icon: <UsersIcon className="size-5" />,
						title: "How similar is our taste?",
						text: "Send a friend your link. They rate a few titles and you both see how close you are.",
						to: invite,
						link: "Get your link",
					},
				]
			: []),
		{
			key: "github",
			icon: <GitHubMark className="size-5" />,
			title: "Open source",
			text: "Every line of GoodWatch is on GitHub. Read it, file an issue, or send a fix.",
			to: GITHUB_URL,
			link: "See the code",
		},
	]
	return (
		<ul className="grid grid-cols-1 gap-10 border-t border-white/10 pt-10 md:grid-cols-2 md:gap-8">
			{rows.map((r) => (
				<li key={r.key} className="flex gap-4">
					<span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-gray-300 ring-1 ring-white/10">
						{r.icon}
					</span>
					<div className="min-w-0">
						<h3 className="font-semibold text-white">{r.title}</h3>
						<p className="mt-1 text-sm leading-relaxed text-gray-400">{r.text}</p>
						<MoreLink to={r.to} className="mt-2 text-sm">
							{r.link}
						</MoreLink>
					</div>
				</li>
			))}
		</ul>
	)
}

export function KeepWatching({
	discord,
	email,
	guest,
	invite,
}: {
	discord: DiscordCounts
	email: WeeklyEmailHead | null
	guest: boolean
	/** The member's taste invite link; null for guests and members without a handle. */
	invite: string | null
}) {
	return (
		<section
			id="elsewhere"
			aria-labelledby="elsewhere-h"
			className="cov-rise flex scroll-mt-28 flex-col gap-8 sm:gap-10"
		>
			<SectionHead
				id="elsewhere-h"
				eyebrow="Keep watching together"
				lead="The story goes on"
				accent="outside this page."
				sub="Pick tonight's movie with friends, talk it over on Discord, or get your week by email."
			/>
			<YepWatchBand />
			<div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
				<DiscordCard counts={discord} className="lg:col-span-7" />
				<WeeklyEmail email={email} guest={guest} />
			</div>
			<QuietLines invite={invite} />
		</section>
	)
}
