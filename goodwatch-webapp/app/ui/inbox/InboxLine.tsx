// One Inbox line in every kind: the lead picture (face, badge mark or poster), the words, when, and the dot while it's
// new. The whole line opens what it's about: the follower, the post itself (the comment, reply or review, scrolled
// into view), the badge, the title. A single follower also gets the Follow button.
import { Link } from "@remix-run/react"
import { Fragment } from "react"
import { badgeHue } from "~/domain/badge-colours"
import { type InboxLineView, whenOf } from "~/domain/inbox"
import { badgeIconPaths } from "~/ui/badges/icons"
import { FollowButton } from "~/ui/community/FollowButton"
import { tmdbImage } from "~/ui/navigation/bits"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { useViewing } from "./useInbox"

function BadgeDisc({ index, size = 44 }: { index: number; size?: number }) {
	const [light, deep] = badgeHue(index)
	return (
		<span
			aria-hidden
			className="grid shrink-0 place-items-center rounded-full"
			style={{
				width: size,
				height: size,
				color: light,
				background: `linear-gradient(150deg,${deep}77,${deep}29)`,
				boxShadow: `inset 0 0 0 1px ${light}55`,
			}}
		>
			<svg viewBox="0 0 24 24" fill="currentColor" className="size-[52%]">
				{badgeIconPaths(index)}
			</svg>
		</span>
	)
}

function Poster({ path, w }: { path: string | null; w: number }) {
	const h = Math.round(w * 1.5)
	if (!path)
		return (
			<span
				aria-hidden
				className="shrink-0 rounded-md bg-gray-800 ring-1 ring-white/10"
				style={{ width: w, height: h }}
			/>
		)
	return (
		<img
			src={tmdbImage(path, "w92")}
			alt=""
			width={w}
			height={h}
			loading="lazy"
			className="shrink-0 rounded-md bg-gray-800 object-cover ring-1 ring-white/10"
			style={{ width: w, height: h }}
		/>
	)
}

function Lead({ line }: { line: InboxLineView }) {
	if (line.kind === "badge" && line.badge) return <BadgeDisc index={line.badge.index} />
	if (line.kind === "badge-launch")
		return (
			<span aria-hidden className="relative size-11 shrink-0">
				<span className="absolute top-0 left-0">
					<BadgeDisc index={1} size={28} />
				</span>
				<span className="absolute right-0 bottom-0">
					<BadgeDisc index={9} size={28} />
				</span>
			</span>
		)
	if (line.kind === "available") return <Poster path={line.title?.poster ?? null} w={44} />
	const [first, second] = line.actors
	if (!first) return <span className="size-11 shrink-0" />
	if (!second) return <ProfileAvatar handle={first.handle} avatar={first.avatar} size="sm" />
	return (
		<span className="flex w-11 shrink-0 justify-center pt-1.5">
			<span className="flex -space-x-4">
				<ProfileAvatar handle={first.handle} avatar={first.avatar} size="xs" />
				<ProfileAvatar handle={second.handle} avatar={second.avatar} size="xs" />
			</span>
		</span>
	)
}

const STRONG = "font-semibold text-white"

function Names({ handles }: { handles: string[] }) {
	const shown = handles.length > 3 ? handles.slice(0, 2) : handles
	return (
		<>
			{shown.map((h, i) => (
				<Fragment key={h}>
					{i > 0 && (i === shown.length - 1 && handles.length <= 3 ? " and " : ", ")}
					<span className={STRONG}>@{h}</span>
				</Fragment>
			))}
			{handles.length > 3 && <> and {handles.length - 2} others</>}
		</>
	)
}

/** "your comment on Severance · S2 E4": the words that name the post, drawn as the link they are. */
function Post({ line }: { line: InboxLineView }) {
	return (
		<span className="underline decoration-white/30 underline-offset-2 group-hover:decoration-white/70">
			{line.about}{" "}
			<span className={STRONG}>
				{line.title?.name}
				{line.title && line.detail ? ` · ${line.detail}` : (line.detail ?? "")}
			</span>
		</span>
	)
}

function Words({ line }: { line: InboxLineView }) {
	switch (line.kind) {
		case "follow":
			return (
				<>
					<Names handles={line.handles} /> followed you
				</>
			)
		case "badge": {
			const [light] = badgeHue(line.badge?.index ?? 0)
			return (
				<>
					You reached{" "}
					<span className="font-semibold" style={{ color: light }}>
						{line.badge?.label}
					</span>
				</>
			)
		}
		case "badge-launch":
			return <span className={STRONG}>{line.badge?.label ?? "Your badges are here"}</span>
		case "available":
			return (
				<>
					<span className={STRONG}>{line.title?.name}</span> is on {line.service} now. It's on your
					Want to See list.
				</>
			)
		case "reply":
			return (
				<>
					<Names handles={line.handles} /> replied to <Post line={line} />
				</>
			)
		case "reaction":
			return (
				<>
					<Names handles={line.handles} /> reacted to <Post line={line} />
				</>
			)
		case "list-comment":
			return (
				<>
					<Names handles={line.handles} /> commented on <Post line={line} />
				</>
			)
	}
}

function Extra({ line }: { line: InboxLineView }) {
	if (line.covered)
		return (
			<p className="mt-1.5 border-l-2 border-white/15 pl-3 text-[14px] text-gray-400 italic">
				{line.covered}
			</p>
		)
	if (line.quote)
		return (
			<p className="mt-1.5 line-clamp-2 border-l-2 border-white/15 pl-3 text-[14px] leading-snug text-gray-200">
				{line.quote}
			</p>
		)
	if (line.reactions?.length)
		return (
			<span className="mt-1.5 flex flex-wrap items-center gap-1.5">
				{line.reactions.map(([emoji, n]) => (
					<span
						key={emoji}
						className="inline-flex h-6 items-center gap-1 rounded-full bg-white/[0.05] px-2 text-xs font-bold text-gray-300 tabular-nums ring-1 ring-white/10"
					>
						<span aria-hidden>{emoji}</span>
						{n}
					</span>
				))}
			</span>
		)
	if (line.kind === "follow" && line.follow && line.handles.length === 1)
		return (
			<div className="relative z-10 mt-2 w-fit">
				<FollowButton handle={line.handles[0]} state={line.follow} size="sm" />
			</div>
		)
	return null
}

/**
 * Solid while the line adds to the number; once viewed this time, a faint ring that no longer reads as new (it no
 * longer counts); gone the next time the list opens.
 */
function Dot({ state }: { state: "new" | "viewed" | "read" }) {
	if (state === "read") return <span className="w-2.5 shrink-0" />
	return (
		<>
			<span
				aria-hidden
				className={`mt-2 size-2.5 shrink-0 rounded-full ring-[1.5px] ring-rose-400 transition-[background-color,opacity] duration-500 ring-inset motion-reduce:transition-none ${
					state === "viewed" ? "bg-transparent opacity-35" : "bg-rose-400"
				}`}
			/>
			<span className="sr-only">{state === "new" ? "New" : "Seen just now"}</span>
		</>
	)
}

export function InboxLine({
	line,
	now,
	compact = false,
	onOpen,
}: {
	line: InboxLineView
	now: number
	compact?: boolean
	onOpen?: () => void
}) {
	const viewing = useViewing()
	const state = viewing.stateOf(line)
	const talkPoster = line.title && (line.kind === "reply" || line.kind === "reaction")
	return (
		<li
			ref={viewing.observe(line)}
			data-inbox-line={line.kind}
			data-line-state={state}
			className={`group relative flex gap-3 rounded-xl px-3 transition-colors duration-500 motion-reduce:transition-none ${compact ? "py-2.5" : "py-3"} ${
				state !== "read" ? "bg-rose-400/[0.045] hover:bg-rose-400/[0.08]" : "hover:bg-white/[0.04]"
			}`}
		>
			<Lead line={line} />
			<div className="min-w-0 flex-1">
				<p className={`${compact ? "text-[14.5px]" : "text-[15px]"} leading-snug text-gray-300`}>
					<Link
						to={line.href}
						prefetch="intent"
						onClick={() => {
							viewing.opened(line)
							onOpen?.()
						}}
						className="rounded-xl outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-amber-400"
					>
						<Words line={line} />
					</Link>{" "}
					<span className="text-xs whitespace-nowrap text-gray-500 tabular-nums">
						{whenOf(line.at, now)}
					</span>
				</p>
				<Extra line={line} />
			</div>
			{talkPoster && <Poster path={line.title?.poster ?? null} w={compact ? 32 : 36} />}
			<Dot state={state} />
		</li>
	)
}
