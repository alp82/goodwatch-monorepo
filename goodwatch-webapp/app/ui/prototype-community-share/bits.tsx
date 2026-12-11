// PROTOTYPE - throwaway. Small shared pieces for the growth prototype: the link row with Copy, the chat-preview frame
// that shows how a card unfurls in a message, a share-button row, the tier word, the people list.
import {
	ArrowDownTrayIcon,
	ArrowUpOnSquareIcon,
	CheckIcon,
	LinkIcon,
} from "@heroicons/react/20/solid"
import { type ReactNode, useState } from "react"
import { matchTier } from "~/domain/profile-taste"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { DISPLAY } from "~/ui/my-pages/style"
import { matchColor } from "~/ui/profile/match"
import { Avatar, FollowButton, Handle } from "~/ui/prototype-community-activity/parts"
import { Scaled } from "./cards"
import type { Member } from "./data"

export { Avatar, FollowButton, Handle }
export { AvatarStack, Panel, Placement, Poster } from "~/ui/prototype-community-activity/parts"

/** The link and a Copy button that keeps its width when it says "Copied". Nothing is really created. */
export function CopyLink({ url, primary = true }: { url: string; primary?: boolean }) {
	const [copied, setCopied] = useState(false)
	return (
		<div className="flex w-full max-w-xl items-center gap-2 rounded-full bg-white/[0.05] p-1.5 pl-4 ring-1 ring-white/10">
			<LinkIcon className="size-4 shrink-0 text-gray-400" aria-hidden />
			<span className="min-w-0 flex-1 truncate text-[15px] text-gray-200">{url}</span>
			<button
				type="button"
				onClick={() => {
					setCopied(true)
					setTimeout(() => setCopied(false), 1600)
				}}
				className={`${primary ? primaryButtonClass("pill") : primaryButtonClass("outline")} grid h-9 shrink-0 place-items-center px-4 text-sm`}
			>
				<span className={`col-start-1 row-start-1 ${copied ? "invisible" : ""}`}>Copy link</span>
				<span
					className={`col-start-1 row-start-1 inline-flex items-center justify-center gap-1 ${copied ? "" : "invisible"}`}
				>
					<CheckIcon className="size-4" aria-hidden /> Copied
				</span>
			</button>
		</div>
	)
}

/** Share, Save image: the second row of actions under a card. */
export function ShareButtons({ save = true, share = "Share" }: { save?: boolean; share?: string }) {
	const btn =
		"inline-flex h-9 items-center gap-1.5 rounded-full bg-white/[0.06] px-4 text-sm font-bold text-gray-100 ring-1 ring-white/10 transition-colors hover:bg-white/[0.12]"
	return (
		<div className="flex flex-wrap gap-2">
			<button type="button" className={btn}>
				<ArrowUpOnSquareIcon className="size-4" aria-hidden />
				{share}
			</button>
			{save && (
				<button type="button" className={btn}>
					<ArrowDownTrayIcon className="size-4" aria-hidden />
					Save image
				</button>
			)}
		</div>
	)
}

/** How the link unfurls in a chat: a neutral message bubble with the preview image, the page title and the address. */
export function ChatPreview({
	w,
	h,
	card,
	title,
	description,
	url,
	note = "How it looks in a chat",
}: {
	w: number
	h: number
	card: ReactNode
	title: string
	description: string
	url: string
	note?: string
}) {
	return (
		<figure className="w-full">
			<figcaption className="mb-2 text-xs font-semibold text-gray-500">{note}</figcaption>
			<div className="ml-auto max-w-[26rem] rounded-2xl rounded-br-md bg-[#1f2c34] p-1.5 shadow-xl shadow-black/40">
				<div className="overflow-hidden rounded-xl bg-black/30">
					<Scaled w={w} h={h}>
						{card}
					</Scaled>
					<div className="px-3 py-2">
						<p className="truncate text-sm font-semibold text-white">{title}</p>
						<p className="line-clamp-2 text-xs text-gray-300">{description}</p>
						<p className="mt-0.5 text-xs text-gray-400">{url.split("/")[0]}</p>
					</div>
				</div>
				<p className="px-2 pt-1.5 pb-0.5 text-sm break-all text-sky-300">https://{url}</p>
			</div>
		</figure>
	)
}

/** The bold tier word in the tier color, as the Compare tastes strip draws it. */
export function TierWord({ percent, className = "" }: { percent: number; className?: string }) {
	return (
		<span className={`${DISPLAY} leading-none ${className}`} style={{ color: matchColor(percent) }}>
			{matchTier(percent)}
		</span>
	)
}

/** One person who compared: avatar, handle, tier word, percent, Follow. */
export function MatchRow({ member, follow = true }: { member: Member; follow?: boolean }) {
	return (
		<li className="flex items-center gap-3 py-2.5">
			<Avatar member={member} />
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm">
					<Handle handle={member.handle} />
				</p>
				<p className="truncate text-sm font-semibold" style={{ color: matchColor(member.match) }}>
					{matchTier(member.match)}{" "}
					<span className="font-normal text-gray-400 tabular-nums">{member.match}%</span>
				</p>
			</div>
			{follow && <FollowButton handle={member.handle} size="sm" />}
		</li>
	)
}
