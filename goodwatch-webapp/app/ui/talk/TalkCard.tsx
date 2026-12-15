// One review, comment or reply in Talk (spec, section 7, the One conversation look): face, @handle, Friend or You
// follow, when, edited; the score chip on a review; the words or their cover; then the footer (reactions, Reply) and
// the replies under it. Shared by title pages, episode discussions and share lists.
import { EyeSlashIcon } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type ReactNode, useState } from "react"
import { CardMenu, PostEditor } from "./CardMenu"
import { ReviewField, OutcomeLine } from "./Composer"
import type { TalkContext } from "./TalkStream"
import type { Score } from "~/server/scores.server"
import type { ProfileShell } from "~/domain/profile"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { getVibeColorValue, scoreLabels, selectedScoreStyle } from "~/utils/ratings"
import { type Card, sendTalk, revealText, talkAnchor, when } from "./talk-api"

export function Face({
	handle,
	avatar,
	size = 36,
}: {
	handle: string
	avatar: Card["author"]["avatar"]
	size?: 36 | 30 | 24
}) {
	const box = {
		36: "[&>*]:size-9! [&>*]:text-base!",
		30: "[&>*]:size-[30px]! [&>*]:text-sm!",
		24: "[&>*]:size-6! [&>*]:text-[11px]! [&>*]:ring-1!",
	}[size]
	return (
		<span className={`inline-flex shrink-0 ${box}`}>
			<ProfileAvatar
				handle={handle || "?"}
				avatar={(avatar ?? { url: null, color: "slate" }) as ProfileShell["avatar"]}
				size="sm"
			/>
		</span>
	)
}

const CHIPS = {
	first: {
		label: "First review",
		title: "The first review of this title",
		tone: "bg-amber-400/12 text-amber-200 ring-amber-300/25",
	},
	new: {
		label: "New here",
		title: "Their first review on GoodWatch: say hello",
		tone: "bg-emerald-400/12 text-emerald-200 ring-emerald-300/25",
	},
} as const

/** First review and New here (#826): a review can carry both. Older cached cards have no chips. */
export function FirstChips({ chips }: { chips?: Card["chips"] }) {
	if (!chips?.length) return null
	return (
		<>
			{chips.map((chip) => (
				<span
					key={chip}
					title={CHIPS[chip].title}
					className={`inline-flex h-5 items-center rounded-full px-2 text-[11px] font-semibold tracking-wide ring-1 ${CHIPS[chip].tone}`}
				>
					{CHIPS[chip].label}
				</span>
			))}
		</>
	)
}

/** The member's own score in the colors of the score keys: "9 Excellent". */
export function ScoreChip({ score, small = false }: { score: number; small?: boolean }) {
	return (
		<span className="inline-flex items-center gap-1.5">
			<span
				className={`inline-flex items-center justify-center rounded-md font-extrabold tabular-nums ${small ? "h-5 min-w-5 px-1 text-[11px]" : "h-6 min-w-6 px-1.5 text-xs"}`}
				style={selectedScoreStyle(score as Score)}
			>
				{score}
			</span>
			<span
				className={`font-semibold ${small ? "text-xs" : "text-sm"}`}
				style={{ color: `color-mix(in srgb, ${getVibeColorValue(score as Score)} 72%, white)` }}
			>
				{scoreLabels[score]}
			</span>
		</span>
	)
}

const NOTES: Record<NonNullable<Card["note"]>, string> = {
	"held-check": "Only you can see this until a check finishes.",
	"held-spam": "Posted, but only you see it while a second check looks at it.",
	"held-shout": "Only you can see this for a few seconds while a second check runs.",
	hidden: "Hidden by GoodWatch after a report.",
	pending: "Only you can see this until you publish it.",
	private: "Only you can see this.",
	refused: "Only you can see this: the check didn't let it through.",
}

/** "Spoiler · tap to show" with its reason. Tapping fetches the words; once shown they keep a small Spoiler tag. */
export function Cover({
	card,
	scope,
	onShown,
}: {
	card: Card
	scope: "title" | "episode" | "list"
	onShown: (text: string) => void
}) {
	const [busy, setBusy] = useState(false)
	const [failed, setFailed] = useState(false)
	return (
		<button
			type="button"
			disabled={busy}
			onClick={async () => {
				setBusy(true)
				const text = await revealText(card.target, scope).catch(() => null)
				setBusy(false)
				if (text === null) return setFailed(true)
				onShown(text)
			}}
			className="mt-1 flex w-full cursor-pointer flex-col items-start gap-0.5 rounded-xl bg-white/[0.04] px-3 py-2.5 text-left ring-1 ring-white/10 transition-colors hover:bg-white/[0.07] disabled:cursor-wait"
		>
			<span className="flex items-center gap-1.5 text-sm font-semibold text-gray-200">
				<EyeSlashIcon className="h-4 w-4 text-gray-400" />
				Spoiler · tap to show
			</span>
			<span className="text-xs text-gray-500">
				{failed ? "Couldn't load it. Tap to try again." : card.cover}
			</span>
		</button>
	)
}

export function SpoilerTag() {
	return (
		<span className="mr-1.5 inline-flex h-5 items-center rounded bg-white/[0.08] px-1.5 align-[1px] text-[11px] font-semibold tracking-wide text-gray-400">
			Spoiler
		</span>
	)
}

/** The words of a post, its cover, or "Deleted comment". */
export function CardText({ card, scope }: { card: Card; scope: "title" | "episode" | "list" }) {
	const [shown, setShown] = useState<string | null>(null)
	if (card.deleted) return <p className="mt-1 text-[15px] text-gray-500 italic">Deleted comment</p>
	if (card.text === null && card.cover && shown === null)
		return <Cover card={card} scope={scope} onShown={setShown} />
	const text = shown ?? card.text ?? ""
	return (
		<p className="mt-1 text-[15px] leading-relaxed break-words whitespace-pre-line text-gray-200">
			{(card.spoiler || shown !== null) && <SpoilerTag />}
			{text}
		</p>
	)
}

export function TalkCard({
	card,
	scope,
	compact = false,
	ctx,
	footer,
	children,
	highlight = false,
}: {
	card: Card
	scope: "title" | "episode" | "list"
	compact?: boolean
	ctx?: TalkContext
	/** Reactions and Reply. */
	footer?: ReactNode
	/** Replies or a box under the card. */
	children?: ReactNode
	highlight?: boolean
}) {
	const [editing, setEditing] = useState(false)
	const close = () => setEditing(false)
	const a = card.author
	const id = talkAnchor(card.target)
	return (
		<article
			id={id}
			className={`group/card relative flex scroll-mt-44 gap-3 lg:scroll-mt-32 ${highlight ? "rounded-2xl ring-2 ring-amber-400/40 ring-offset-8 ring-offset-transparent" : ""}`}
		>
			{card.deleted ? (
				<span
					aria-hidden
					className={`${compact ? "size-[30px]" : "size-9"} shrink-0 rounded-full bg-white/[0.06]`}
				/>
			) : (
				<Link
					to={`/u/${a.handle}`}
					className="shrink-0 rounded-full"
					aria-label={`@${a.handle}`}
					tabIndex={-1}
				>
					<Face handle={a.handle} avatar={a.avatar} size={compact ? 30 : 36} />
				</Link>
			)}
			<div className="min-w-0 flex-1">
				<div className="flex items-start justify-between gap-2">
					{!card.deleted && (
						<p className="min-w-0 text-sm leading-tight text-gray-400">
							{a.you ? (
								<span className="font-semibold text-white">You</span>
							) : (
								<Link
									to={`/u/${a.handle}`}
									className="font-semibold text-white decoration-white/30 underline-offset-2 hover:underline"
								>
									@{a.handle}
								</Link>
							)}
							{a.friend ? (
								<span className="text-gray-500"> · Friend</span>
							) : a.following ? (
								<span className="text-gray-500"> · You follow</span>
							) : null}
							<span className="text-gray-500">
								{" "}
								· {card.source !== "web" && card.writtenAt ? when(card.writtenAt) : when(card.at)}
								{card.edited && " · edited"}
							</span>
						</p>
					)}
					{ctx && !editing && <CardMenu card={card} ctx={ctx} onEdit={() => setEditing(true)} />}
				</div>
				{editing && ctx && a.you ? (
					card.kind === "review" && !("listId" in ctx.place) ? (
						<ReviewField
							ctx={ctx}
							mediaType={ctx.place.mediaType}
							tmdbId={ctx.place.tmdbId}
							close={close}
						/>
					) : (
						<PostEditor ctx={ctx} card={card} close={close} />
					)
				) : (
					<>
						{(card.score != null || !!card.chips?.length) && (
							<div className="mt-1 flex flex-wrap items-center gap-1.5">
								{card.score != null && <ScoreChip score={card.score} small={compact} />}
								<FirstChips chips={card.chips} />
							</div>
						)}
						{card.note && (
							<p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-gray-400">
								<EyeSlashIcon className="h-4 w-4 shrink-0" />
								{NOTES[card.note]}
							</p>
						)}
						<CardText card={card} scope={scope} />
						{footer && <div className="mt-2 flex flex-wrap items-center gap-1.5">{footer}</div>}
						{card.checkCover && a.you && ctx && (
							<OutcomeLine
								outcome={{
									tone: "note",
									text: "Posted under a spoiler cover.",
									undoCover: card.target,
								}}
								onUndoCover={async (target) => {
									await sendTalk({ action: "spoiler", target, on: false })
									await ctx.refresh()
								}}
							/>
						)}
					</>
				)}
				{children}
			</div>
		</article>
	)
}

/** Reaction pills as they read without a picker (the guest preview): each emoji with its count, names on hover. */
export function StaticPills({ card }: { card: Card }) {
	if (!card.reactions.length) return null
	return (
		<>
			{card.reactions.map((p, i) => (
				<span
					key={p.emoji}
					title={p.names.join(", ")}
					className={`inline-flex h-7 items-center gap-1 rounded-full bg-white/[0.05] px-2 text-xs font-bold text-gray-300 tabular-nums ring-1 ring-white/10 ${i >= 3 ? "max-sm:hidden" : ""}`}
				>
					<span aria-hidden className="text-[14px] leading-none">
						{p.emoji}
					</span>
					{p.count}
				</span>
			))}
			{card.reactions.length > 3 && (
				<span className="inline-flex h-7 items-center rounded-full bg-white/[0.05] px-2 text-xs font-bold text-gray-400 ring-1 ring-white/10 sm:hidden">
					+{card.reactions.length - 3}
				</span>
			)}
		</>
	)
}
