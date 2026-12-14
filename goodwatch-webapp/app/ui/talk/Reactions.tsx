// Reactions and Reply on a Talk card (spec, section 7; the owner's "one button" pick): the pills (each emoji with its
// count, the most used first, three on a phone and "+N"), one button straight to the picker with Recently used on top,
// and Reply. One reaction per member: a new pick switches it, picking it again takes it back. Not on held or hidden
// posts, nor on covered ones until shown. Which reactions count as Helpful is never shown.
import { FaceSmileIcon, PlusIcon } from "@heroicons/react/24/outline"
import { useEffect, useId, useRef, useState } from "react"
import { STARTING_REACTIONS } from "~/domain/talk"
import { afterPick } from "~/domain/talk-stream"
import { useUser } from "~/utils/auth"
import { OutcomeLine, answerOutcome, useGate } from "./Composer"
import { EmojiPicker } from "./EmojiPicker"
import type { TalkContext } from "./TalkStream"
import { type Card, sendTalk } from "./talk-api"

type Pill = Card["reactions"][number]

const RECENTS_KEY = "gw.talk.recent-reactions"
function readRecents(): string[] {
	try {
		const saved = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]")
		if (Array.isArray(saved) && saved.every((e) => typeof e === "string"))
			return saved.length ? saved : STARTING_REACTIONS
	} catch {}
	return STARTING_REACTIONS
}
function remember(emoji: string) {
	try {
		const next = [emoji, ...readRecents().filter((e) => e !== emoji)].slice(0, 16)
		localStorage.setItem(RECENTS_KEY, JSON.stringify(next))
	} catch {}
}

const names = (p: Pill) =>
	p.names.length <= 3
		? p.names.join(", ").replace(/, ([^,]*)$/, " and $1")
		: `${p.names.slice(0, 3).join(", ")} and ${p.names.length - 3} others`

export function ReactionBar({ card, onReply }: { card: Card; onReply?: () => void }) {
	return (
		<ReactionControls
			target={!card.note && !card.deleted && card.text !== null ? card.target : null}
			reactions={card.reactions}
			onReply={card.canReply ? onReply : undefined}
		/>
	)
}

export function ReactionControls({
	target,
	proof,
	reactions,
	onReply,
}: {
	target: string | null
	proof?: string
	reactions: Pill[]
	onReply?: () => void
}) {
	const { user } = useUser()
	const [pills, setPills] = useState(reactions)
	const [open, setOpen] = useState(false)
	const [box, setBox] = useState<DOMRect | null>(null)
	const [all, setAll] = useState(false)
	const [peek, setPeek] = useState<string | null>(null)
	const [error, setError] = useState<string | null>(null)
	const anchor = useRef<HTMLDivElement>(null)
	const timer = useRef<number | null>(null)
	useEffect(() => setPills(reactions), [reactions])

	const canReact = Boolean(user?.id && target)
	const gate = useGate("react")
	const [busy, setBusy] = useState(false)
	const mine = pills.find((p) => p.mine)?.emoji ?? null

	const react = async (emoji: string) => {
		if (!canReact || busy) return
		setBusy(true)
		const before = pills
		setPills(afterPick(pills, emoji))
		setOpen(false)
		setError(null)
		const answer = await sendTalk({
			action: "react",
			proof,
			target,
			emoji: emoji === mine ? null : emoji,
		}).catch(() => null)
		setBusy(false)
		if (!answer) {
			setPills(before)
			setError("That didn't go through. Try again.")
			return
		}
		if (!answer.ok) {
			setPills(before)
			if (gate.check(answer)) return
			setError((answer.data as { error?: string }).error ?? "That didn't go through.")
		} else remember(emoji)
	}

	const hidden = all ? 0 : Math.max(0, pills.length - 3)
	return (
		<>
			{pills.map((p, i) => (
				<span key={p.emoji} className={`relative ${i >= 3 && !all ? "max-sm:hidden" : ""}`}>
					<button
						type="button"
						disabled={!canReact || busy}
						onClick={() => {
							if (peek) return setPeek(null)
							void react(p.emoji)
						}}
						onPointerDown={(e) => {
							if (!p.names.length || e.pointerType !== "touch") return
							timer.current = window.setTimeout(() => setPeek(p.emoji), 450)
						}}
						onPointerUp={() => timer.current && window.clearTimeout(timer.current)}
						onPointerLeave={() => timer.current && window.clearTimeout(timer.current)}
						onContextMenu={(e) => e.preventDefault()}
						title={names(p)}
						aria-pressed={p.mine}
						aria-label={`${p.emoji} ${p.count}${p.names.length ? ": " + names(p) : ""}`}
						className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-xs font-bold tabular-nums ring-1 transition-colors duration-150 select-none disabled:cursor-default ${p.mine ? "bg-amber-400/15 text-amber-200 ring-amber-400/40" : "bg-white/[0.05] text-gray-300 ring-white/10 not-disabled:hover:bg-white/10"}`}
					>
						<span aria-hidden className="text-[14px] leading-none">
							{p.emoji}
						</span>
						{p.count}
					</button>
					{peek === p.emoji && (
						<span className="absolute bottom-full left-0 z-30 mb-1.5 w-max max-w-56 rounded-lg bg-gray-950 px-2.5 py-1.5 text-xs text-gray-200 shadow-xl ring-1 ring-white/15">
							{names(p)}
						</span>
					)}
				</span>
			))}
			{hidden > 0 && (
				<button
					type="button"
					onClick={() => setAll(true)}
					className="inline-flex h-7 cursor-pointer items-center rounded-full bg-white/[0.05] px-2 text-xs font-bold text-gray-400 ring-1 ring-white/10 sm:hidden"
				>
					+{hidden}
				</button>
			)}
			{canReact && (
				<div ref={anchor} className="relative">
					<button
						type="button"
						onClick={() => {
							setBox(anchor.current?.getBoundingClientRect() ?? null)
							setOpen((o) => !o)
						}}
						disabled={busy}
						aria-label="React"
						aria-expanded={open}
						className="inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1 rounded-full px-2 text-xs font-semibold text-gray-400 transition-colors duration-150 hover:bg-white/10 hover:text-white"
					>
						<span className="relative">
							<FaceSmileIcon className="h-4 w-4" />
							<PlusIcon className="absolute -right-1.5 -bottom-1 h-2.5 w-2.5 rounded-full bg-gray-950 stroke-[3]" />
						</span>
						{!pills.length && <span className="ml-1">React</span>}
					</button>
					{open && (
						<EmojiPicker
							mine={mine}
							recents={readRecents()}
							onPick={(e) => void react(e)}
							onClose={() => setOpen(false)}
							anchor={box}
						/>
					)}
				</div>
			)}
			{onReply && (
				<button
					type="button"
					onClick={onReply}
					className="h-7 cursor-pointer rounded-full px-2 text-xs font-semibold text-gray-400 hover:bg-white/10 hover:text-white"
				>
					Reply
				</button>
			)}
			{gate.dialog}
			{error && <span className="basis-full text-xs text-red-300">{error}</span>}
		</>
	)
}

/** The reply box under a post: one level, short is fine, the same check. */
export function ReplyBox({
	card,
	ctx,
	close,
}: {
	card: Card
	ctx: TalkContext
	close: () => void
}) {
	const [text, setText] = useState("")
	const [busy, setBusy] = useState(false)
	const [outcome, setOutcome] = useState<ReturnType<typeof answerOutcome>>(null)
	const gate = useGate()
	const id = useId()
	const field = useRef<HTMLTextAreaElement>(null)
	useEffect(() => field.current?.focus({ preventScroll: true }), [])
	return (
		<form
			className="mt-3"
			onSubmit={async (e) => {
				e.preventDefault()
				if (busy || !text.trim()) return
				setBusy(true)
				const answer = await sendTalk({ action: "post", parent: card.target, text })
				setBusy(false)
				if (gate.check(answer)) return
				const result = answerOutcome(answer, "reply")
				setOutcome(result)
				if (answer.ok) {
					setText("")
					await ctx.refresh()
					if (!result) close()
				}
			}}
		>
			<label htmlFor={id} className="sr-only">
				Reply to {card.author.you ? "yourself" : `@${card.author.handle}`}
			</label>
			<div className="flex items-end gap-2">
				<textarea
					id={id}
					ref={field}
					value={text}
					onChange={(e) => setText(e.target.value)}
					onKeyDown={(e) => e.key === "Escape" && close()}
					rows={1}
					maxLength={500}
					placeholder={card.author.you ? "Add to it" : `Reply to @${card.author.handle}`}
					className="min-h-10 min-w-0 flex-1 resize-none rounded-xl bg-gray-950/60 px-3 py-2 text-[15px] text-white ring-1 ring-white/10 placeholder:text-gray-500 focus:outline-none focus:ring-amber-400/60"
				/>
				<button
					type="submit"
					disabled={busy || !text.trim()}
					className="h-10 shrink-0 cursor-pointer rounded-full bg-amber-400 px-4 text-sm font-bold text-gray-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-gray-400"
				>
					{busy ? "Replying…" : "Reply"}
				</button>
			</div>
			<OutcomeLine outcome={outcome} />
			{gate.dialog}
		</form>
	)
}

const replyEvent = (target: string) => `goodwatch:talk-reply:${target}`
export const openReply = (target: string) => window.dispatchEvent(new Event(replyEvent(target)))

/** Where a post's reply box opens, under its replies, when its Reply is pressed. */
export function ReplySlot({ card, ctx }: { card: Card; ctx: TalkContext }) {
	const [open, setOpen] = useState(false)
	useEffect(() => {
		const show = () => setOpen(true)
		window.addEventListener(replyEvent(card.target), show)
		return () => window.removeEventListener(replyEvent(card.target), show)
	}, [card.target])
	if (!open || !card.canReply) return null
	return <ReplyBox card={card} ctx={ctx} close={() => setOpen(false)} />
}
