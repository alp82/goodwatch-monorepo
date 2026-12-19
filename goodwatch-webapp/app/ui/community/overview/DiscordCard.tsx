// The Discord card of "Keep watching together": the server with its live counts and Join, a trimmed real exchange from
// the GoodWatch server (October 14 and 15, 2026) drawn in Discord's dark look with letter avatars and reply threads,
// and the bot as one small line underneath.
import { Link } from "@remix-run/react"
import { Fragment } from "react"
import type { DiscordCounts } from "~/server/community/discord-counts.server"
import { SiteEmblem } from "~/ui/brand/SiteArtwork"
import { DiscordWindow } from "~/ui/discord-bot/DiscordMock"
import { DISCORD_ADD_PATH, DISCORD_BOT_PATH } from "~/ui/discord-bot/links"
import { DISCORD_URL, DiscordMark } from "~/ui/footer/links"
import { num } from "./words"

// Discord's dark theme (the bot page's DiscordMock uses the same).
const MUTED = "text-[#949ba4]"
const HEADING = "text-[#f2f3f5]"

type Person = { name: string; color: string; ink: string }
const MARTIN: Person = { name: "martinzokov", color: "#5865f2", ink: "#ffffff" }
const ALPER: Person = { name: "Alper", color: "#f59e0b", ink: "#451a03" }
const MADDADA: Person = { name: "maddada", color: "#3ba55d", ink: "#ffffff" }

type Message = {
	who: Person
	lines: string[]
	reply?: { to: Person; text: string }
	reaction?: [string, number]
	day?: string
}

const TALK: Message[] = [
	{
		day: "October 14, 2026",
		who: MARTIN,
		lines: ["Anyone looking forward to Avengers Doomsday? 😄"],
	},
	{
		who: ALPER,
		reply: { to: MARTIN, text: "Anyone looking forward to Avengers Doomsday? 😄" },
		lines: [
			"I didn't watch any avengers after the first one, got so fed up with Marvel spitting out mediocre movies like machine gun bullets",
			'Only liked deadpool and dr strange from the "newer" ones',
		],
	},
	{
		who: MARTIN,
		reply: {
			to: ALPER,
			text: "I didn't watch any avengers after the first one, got so fed up with Marvel…",
		},
		lines: [
			"after the first one? Maybe we diverge a bit on timelines 😄 I agree they went super mediocre but after Endgame mostly",
			"Dune 3 is what i'm really looking forward to",
		],
	},
	{
		who: ALPER,
		reply: { to: MARTIN, text: "Dune 3 is what i'm really looking forward to" },
		lines: ["Me too! Will rewatch the first two before going to the cinema"],
		reaction: ["👍", 1],
	},
	{
		day: "October 15, 2026",
		who: MADDADA,
		reply: { to: ALPER, text: "I'm building so many cool things right now: …" },
		lines: ["Siick!! Looking forward man!"],
		reaction: ["❤️", 1],
	},
]

function Letter({ who, size }: { who: Person; size: "sm" | "lg" }) {
	return (
		<span
			aria-hidden
			className={`flex shrink-0 items-center justify-center rounded-full font-bold ${
				size === "lg" ? "size-8 text-sm sm:size-10 sm:text-base" : "size-4 text-[9px]"
			}`}
			style={{ background: who.color, color: who.ink }}
		>
			{who.name[0].toUpperCase()}
		</span>
	)
}

/** Discord's reply preview: a spine from the avatar up into a small face, the name, and the start of the message. */
function ReplyLine({ to, text }: { to: Person; text: string }) {
	return (
		<div
			className={`relative ml-[3.25rem] flex min-w-0 items-center gap-1 text-[13px] sm:ml-[4.5rem] sm:text-sm ${MUTED}`}
		>
			<span
				aria-hidden
				className="absolute top-[9px] -left-[1.9rem] h-3 w-6 rounded-tl-md border-t-2 border-l-2 border-[#4e5058] sm:-left-[2.4rem] sm:w-[1.9rem]"
			/>
			<Letter who={to} size="sm" />
			<span className={`shrink-0 font-medium ${HEADING} opacity-80`}>@{to.name}</span>
			<span className="truncate">{text}</span>
		</div>
	)
}

function Day({ label }: { label: string }) {
	return (
		<div className="flex items-center gap-2 pl-3 sm:pl-4" aria-hidden>
			<span className="h-px flex-1 bg-[#3f4147]" />
			<span className={`text-xs font-semibold ${MUTED}`}>{label}</span>
			<span className="h-px flex-1 bg-[#3f4147]" />
		</div>
	)
}

function Said({ m }: { m: Message }) {
	return (
		<div className="flex flex-col gap-1">
			{m.reply && <ReplyLine to={m.reply.to} text={m.reply.text} />}
			<div className="flex gap-2 pl-3 sm:gap-4 sm:pl-4">
				<Letter who={m.who} size="lg" />
				<div className="flex min-w-0 flex-1 flex-col gap-1">
					<span className={`text-[15px] leading-tight font-medium ${HEADING}`}>{m.who.name}</span>
					{m.lines.map((l) => (
						<p key={l} className="text-[15px] leading-[1.4] text-pretty sm:text-base">
							{l}
						</p>
					))}
					{m.reaction && (
						<span className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-lg bg-[#2b2d31] px-2 py-0.5 text-sm font-semibold text-[#dbdee1] ring-1 ring-[#3a3c42]">
							<span aria-label="reaction">{m.reaction[0]}</span>
							{m.reaction[1]}
						</span>
					)}
				</div>
			</div>
		</div>
	)
}

function Counts({ counts }: { counts: DiscordCounts }) {
	if (counts.members == null && counts.online == null)
		return <p className="text-sm text-gray-300">Open to everyone, members or not.</p>
	return (
		<p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-300">
			{counts.online != null && counts.online > 0 && (
				<span className="flex items-center gap-1.5">
					<span className="relative flex size-2">
						<span className="absolute inline-flex size-full rounded-full bg-emerald-400 opacity-60 motion-safe:animate-ping" />
						<span className="relative size-2 rounded-full bg-emerald-400" />
					</span>
					<strong className="font-semibold text-white">{num(counts.online)}</strong> online now
				</span>
			)}
			{counts.members != null && (
				<span className="flex items-center gap-1.5">
					<span className="size-2 rounded-full bg-gray-500" />
					<strong className="font-semibold text-white">{num(counts.members)}</strong> members
				</span>
			)}
		</p>
	)
}

/** The whole Discord card: server and counts, the talk, the bot line. */
export function DiscordCard({
	counts,
	className = "",
}: {
	counts: DiscordCounts
	className?: string
}) {
	return (
		<div
			className={`flex flex-col gap-6 rounded-3xl bg-[#2b2d31] p-5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] sm:gap-7 sm:p-8 ${className}`}
		>
			<div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
				<div className="flex min-w-0 items-center gap-4">
					<span className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl bg-[#5865F2] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]">
						<SiteEmblem height={30} color="#ffffff" />
						<span className="absolute -right-1 -bottom-1 size-4 rounded-full border-[3px] border-[#2b2d31] bg-emerald-400" />
					</span>
					<div className="flex min-w-0 flex-col gap-1">
						<h3 className="text-xl font-bold text-white">The GoodWatch Discord</h3>
						<Counts counts={counts} />
					</div>
				</div>
				<a
					href={DISCORD_URL}
					target="_blank"
					rel="noreferrer"
					className="group flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#248046] px-5 font-bold text-white transition-colors hover:bg-[#1f6f3d]"
				>
					Join the server
					<span
						aria-hidden
						className="transition-transform duration-300 group-hover:translate-x-1 motion-reduce:transition-none"
					>
						→
					</span>
				</a>
			</div>
			<p className="-mt-1 max-w-xl leading-relaxed text-gray-300">
				Recommendations, what everyone's watching, and the people who build GoodWatch.
			</p>
			<DiscordWindow label="A conversation on the GoodWatch Discord" className="!pt-0">
				<div
					className={`-mr-3 flex h-11 items-center gap-1.5 border-b border-black/25 px-4 sm:-mr-4 ${HEADING}`}
				>
					<span aria-hidden className={`text-xl leading-none ${MUTED}`}>
						#
					</span>
					<span className="font-semibold">main-chat</span>
				</div>
				{TALK.map((m) => (
					<Fragment key={`${m.who.name}: ${m.lines[0]}`}>
						{m.day && <Day label={m.day} />}
						<Said m={m} />
					</Fragment>
				))}
			</DiscordWindow>
			<div className="flex items-start gap-3 text-sm sm:items-center">
				<DiscordMark className="mt-0.5 h-4 w-5 shrink-0 text-[#8b93f8] sm:mt-0" />
				<p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-gray-400">
					<span>Have your own server?</span>
					<a
						href={DISCORD_ADD_PATH}
						className="inline-flex items-center gap-1 font-semibold text-amber-500 transition hover:text-amber-400"
					>
						Add the bot <span aria-hidden>→</span>
					</a>
					<Link
						to={DISCORD_BOT_PATH}
						prefetch="intent"
						className="underline decoration-gray-600 underline-offset-4 transition hover:text-gray-200 hover:decoration-gray-400"
					>
						See what it does
					</Link>
				</p>
			</div>
		</div>
	)
}
