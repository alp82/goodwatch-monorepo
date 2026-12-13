// A card's menu (spec, section 7): Edit and Delete on your own posts; Report and Hide for me on others' (sign-in only,
// not the gate), then any items other parts add. Edits run the check again and show "edited".
import {
	Dialog,
	DialogPanel,
	DialogTitle,
	Menu,
	MenuButton,
	MenuItem,
	MenuItems,
} from "@headlessui/react"
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline"
import { type ReactNode, useId, useState } from "react"
import { MIN_WORDS, countWords } from "~/domain/talk"
import { OPEN_REVIEW_EVENT, OutcomeLine, SpoilerToggle, answerOutcome, useGate } from "./Composer"
import { ReportDialog } from "./Report"
import type { TalkContext } from "./TalkStream"
import { type Card, sendTalk } from "./talk-api"

export interface MenuEntry {
	label: string
	run: () => void
	danger?: boolean
}

export function CardMenu({
	card,
	ctx,
	more = [],
}: {
	card: Card
	ctx: TalkContext
	more?: MenuEntry[]
}) {
	const [editing, setEditing] = useState(false)
	const [confirm, setConfirm] = useState(false)
	const [audience, setAudience] = useState(false)
	const [reporting, setReporting] = useState(false)
	if (card.deleted) return null
	const others: MenuEntry[] = ctx.signedIn
		? [
				{ label: "Report", run: () => setReporting(true) },
				{
					label: "Hide for me",
					run: async () => {
						ctx.hideHere(card.target, "hidden")
						const answer = await sendTalk({ action: "hide", target: card.target, on: true })
						if (!answer.ok) ctx.unhideHere(card.target)
					},
				},
			]
		: []
	const entries: MenuEntry[] = card.author.you
		? [
				{
					label: "Edit",
					run: () =>
						card.kind === "review"
							? window.dispatchEvent(new Event(OPEN_REVIEW_EVENT))
							: setEditing(true),
				},
				...(card.kind !== "reply"
					? [{ label: "Who can reply", run: () => setAudience(true) }]
					: []),
				{ label: "Delete", run: () => setConfirm(true), danger: true },
			]
		: [...others, ...more]
	if (!entries.length) return null
	return (
		<>
			<Menu as="div" className="relative -mt-1 -mr-1.5 shrink-0">
				<MenuButton
					aria-label="More"
					className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-white/10 hover:text-white"
				>
					<EllipsisHorizontalIcon className="h-5 w-5" />
				</MenuButton>
				<MenuItems
					anchor="bottom end"
					className="z-50 mt-1 min-w-40 rounded-xl bg-gray-900 p-1 shadow-xl ring-1 ring-white/15 focus:outline-none"
				>
					{entries.map((entry) => (
						<MenuItem key={entry.label}>
							<button
								type="button"
								onClick={entry.run}
								className={`block w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-semibold data-[focus]:bg-white/10 ${entry.danger ? "text-red-300" : "text-gray-200"}`}
							>
								{entry.label}
							</button>
						</MenuItem>
					))}
				</MenuItems>
			</Menu>
			{editing && <EditDialog card={card} ctx={ctx} close={() => setEditing(false)} />}
			{audience && <RepliesDialog ctx={ctx} close={() => setAudience(false)} />}
			{reporting && <ReportDialog card={card} ctx={ctx} close={() => setReporting(false)} />}
			{confirm && (
				<Confirm
					title={card.kind === "review" ? "Delete your review?" : "Delete this?"}
					body={
						card.kind === "review"
							? "Your score stays. The review leaves this page and your profile."
							: card.replyCount
								? "Replies stay under “Deleted comment”."
								: null
					}
					action="Delete"
					close={() => setConfirm(false)}
					run={async () => {
						await sendTalk({ action: "delete", target: card.target })
						await ctx.refresh()
					}}
				/>
			)}
		</>
	)
}

function EditDialog({ card, ctx, close }: { card: Card; ctx: TalkContext; close: () => void }) {
	const [text, setText] = useState(card.text ?? "")
	const [spoiler, setSpoiler] = useState(card.spoiler)
	const [busy, setBusy] = useState(false)
	const [outcome, setOutcome] = useState<ReturnType<typeof answerOutcome>>(null)
	const gate = useGate()
	const id = useId()
	const isReply = card.kind === "reply"
	const more = isReply ? 0 : Math.max(0, MIN_WORDS - countWords(text))
	return (
		<Dialog open onClose={close} className="relative z-[100]">
			<div className="fixed inset-0 grid place-items-center bg-black/60 p-4">
				<DialogPanel className="w-full max-w-lg rounded-2xl bg-gray-900 p-5 shadow-xl ring-1 ring-white/15">
					<DialogTitle className="text-lg font-bold text-white">
						Edit your {isReply ? "reply" : "comment"}
					</DialogTitle>
					<form
						className="mt-3"
						onSubmit={async (e) => {
							e.preventDefault()
							if (busy || more > 0 || !text.trim()) return
							setBusy(true)
							const answer = await sendTalk({
								action: "edit",
								id: card.target.slice(5),
								text,
								spoiler,
							})
							setBusy(false)
							if (gate.check(answer)) return
							const result = answerOutcome(answer, isReply ? "reply" : "comment")
							await ctx.refresh()
							if (answer.ok && !result) close()
							else setOutcome(result)
						}}
					>
						<label htmlFor={id} className="sr-only">
							Text
						</label>
						<textarea
							id={id}
							value={text}
							onChange={(e) => setText(e.target.value)}
							rows={4}
							maxLength={isReply ? 500 : 1000}
							className="block w-full resize-none rounded-xl bg-gray-950/60 px-3 py-2.5 text-[15px] text-white ring-1 ring-white/10 focus:outline-none focus:ring-amber-400/60"
						/>
						<div className="mt-3 flex flex-wrap items-center justify-between gap-3">
							<SpoilerToggle on={spoiler} onChange={setSpoiler} />
							<div className="flex gap-2">
								<button
									type="button"
									onClick={close}
									className="h-10 cursor-pointer rounded-full px-4 text-sm font-semibold text-gray-300 hover:bg-white/10"
								>
									Cancel
								</button>
								<button
									type="submit"
									disabled={busy || more > 0 || !text.trim()}
									className="h-10 cursor-pointer rounded-full bg-amber-400 px-5 text-sm font-bold text-gray-950 hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
								>
									{busy ? "Saving…" : "Save"}
								</button>
							</div>
						</div>
						<OutcomeLine outcome={outcome} />
						{gate.dialog}
					</form>
				</DialogPanel>
			</div>
		</Dialog>
	)
}

export function Confirm({
	title,
	body,
	action,
	close,
	run,
}: {
	title: string
	body?: ReactNode
	action: string
	close: () => void
	run: () => Promise<void>
}) {
	const [busy, setBusy] = useState(false)
	return (
		<Dialog open onClose={close} className="relative z-[100]">
			<div className="fixed inset-0 grid place-items-center bg-black/60 p-4">
				<DialogPanel className="w-full max-w-sm rounded-2xl bg-gray-900 p-5 shadow-xl ring-1 ring-white/15">
					<DialogTitle className="text-lg font-bold text-white">{title}</DialogTitle>
					{body && <p className="mt-2 text-sm text-gray-400">{body}</p>}
					<div className="mt-4 flex justify-end gap-2">
						<button
							type="button"
							onClick={close}
							className="h-10 cursor-pointer rounded-full px-4 text-sm font-semibold text-gray-300 hover:bg-white/10"
						>
							Cancel
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={async () => {
								setBusy(true)
								await run()
								setBusy(false)
								close()
							}}
							className="h-10 cursor-pointer rounded-full bg-red-500/90 px-5 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-50"
						>
							{action}
						</button>
					</div>
				</DialogPanel>
			</div>
		</Dialog>
	)
}

const REPLY_CHOICES = [
	{ value: "everyone", label: "Everyone" },
	{ value: "following", label: "People I follow", note: "Others can still react." },
	{
		value: "off",
		label: "Off",
		note: "Replies already there are hidden, not deleted, and come back when you turn it on.",
	},
] as const

/** Who can reply to your reviews and comments (T13): one setting for all your posts. */
export function RepliesDialog({ ctx, close }: { ctx: TalkContext; close: () => void }) {
	const [value, setValue] = useState(ctx.stream?.replies ?? "everyone")
	const [busy, setBusy] = useState(false)
	return (
		<Dialog open onClose={close} className="relative z-[100]">
			<div className="fixed inset-0 grid place-items-center bg-black/60 p-4">
				<DialogPanel className="w-full max-w-sm rounded-2xl bg-gray-900 p-5 shadow-xl ring-1 ring-white/15">
					<DialogTitle className="text-lg font-bold text-white">
						Who can reply to your reviews and comments
					</DialogTitle>
					<fieldset className="mt-4 flex flex-col gap-2">
						<legend className="sr-only">Who can reply</legend>
						{REPLY_CHOICES.map((choice) => (
							<label
								key={choice.value}
								className={`flex cursor-pointer gap-3 rounded-xl p-3 ring-1 ${value === choice.value ? "bg-white/[0.08] ring-amber-400/50" : "ring-white/10 hover:bg-white/[0.04]"}`}
							>
								<input
									type="radio"
									name="talk-replies"
									checked={value === choice.value}
									onChange={() => setValue(choice.value)}
									className="mt-1 accent-amber-400"
								/>
								<span>
									<span className="block text-sm font-semibold text-white">{choice.label}</span>
									{"note" in choice && (
										<span className="block text-xs text-gray-400">{choice.note}</span>
									)}
								</span>
							</label>
						))}
					</fieldset>
					<div className="mt-4 flex justify-end gap-2">
						<button
							type="button"
							onClick={close}
							className="h-10 cursor-pointer rounded-full px-4 text-sm font-semibold text-gray-300 hover:bg-white/10"
						>
							Cancel
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={async () => {
								setBusy(true)
								await sendTalk({ action: "replies", value })
								await ctx.refresh()
								setBusy(false)
								close()
							}}
							className="h-10 cursor-pointer rounded-full bg-amber-400 px-5 text-sm font-bold text-gray-950 hover:bg-amber-300 disabled:opacity-50"
						>
							Save
						</button>
					</div>
				</DialogPanel>
			</div>
		</Dialog>
	)
}
