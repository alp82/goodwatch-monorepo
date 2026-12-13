// Report and Hide for me on others' posts (spec, section 6). A report goes to GoodWatch's staff and hides the post for
// you at once; several reports never hide it for anyone else (Q98). A hidden post leaves a slim line with Undo where it
// was, for the rest of the visit.
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { useId, useState } from "react"
import { REPORTED_COPY, REPORT_NOTE_MAX, REPORT_REASONS, type ReportReason } from "~/domain/talk"
import type { TalkContext } from "./TalkStream"
import { type Card, sendTalk } from "./talk-api"

export type HiddenHow = "hidden" | "reported"

const REASONS = Object.entries(REPORT_REASONS) as [ReportReason, string][]

export function ReportDialog({
	card,
	ctx,
	close,
}: {
	card: Card
	ctx: TalkContext
	close: () => void
}) {
	const [reason, setReason] = useState<ReportReason | null>(null)
	const [note, setNote] = useState("")
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const noteId = useId()
	const send = async () => {
		if (!reason || busy) return
		setBusy(true)
		setError(null)
		const answer = await sendTalk({
			action: "report",
			target: card.target,
			reason,
			...(reason === "other" && note.trim() ? { note: note.trim() } : {}),
		})
		setBusy(false)
		if (!answer.ok) {
			setError(
				typeof answer.data.error === "string" ? answer.data.error : "That didn't send. Try again.",
			)
			return
		}
		ctx.hideHere(card.target, "reported")
		close()
	}
	return (
		<Dialog open onClose={close} className="relative z-[100]">
			<div className="fixed inset-0 grid place-items-center bg-black/60 p-4">
				<DialogPanel className="w-full max-w-md rounded-2xl bg-gray-900 p-5 shadow-xl ring-1 ring-white/15">
					<DialogTitle className="text-lg font-bold text-white">What's wrong with it?</DialogTitle>
					<fieldset className="mt-3 grid gap-1 sm:grid-cols-2">
						<legend className="sr-only">Reason</legend>
						{REASONS.map(([value, label]) => (
							<label
								key={value}
								className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm text-gray-200 hover:bg-white/5"
							>
								<input
									type="radio"
									name="talk-report-reason"
									checked={reason === value}
									onChange={() => setReason(value)}
									className="accent-amber-400"
								/>
								{label}
							</label>
						))}
					</fieldset>
					{reason === "other" && (
						<div className="mt-2">
							<label htmlFor={noteId} className="text-xs font-semibold text-gray-400">
								What's wrong? (optional)
							</label>
							<input
								id={noteId}
								value={note}
								onChange={(e) => setNote(e.target.value)}
								maxLength={REPORT_NOTE_MAX}
								className="mt-1 block h-10 w-full rounded-xl bg-gray-950/60 px-3 text-sm text-white ring-1 ring-white/10 focus:ring-amber-400/60 focus:outline-none"
							/>
						</div>
					)}
					<p className="mt-3 text-xs text-gray-400">
						It disappears for you now. GoodWatch reads every report.
					</p>
					{error && (
						<p role="alert" className="mt-2 text-sm text-red-300">
							{error}
						</p>
					)}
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
							disabled={!reason || busy}
							onClick={() => void send()}
							className="h-10 cursor-pointer rounded-full bg-white px-5 text-sm font-bold text-gray-950 hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40"
						>
							{busy ? "Sending…" : "Send report"}
						</button>
					</div>
				</DialogPanel>
			</div>
		</Dialog>
	)
}

/** Where a post you hid or reported was: "Hidden for you" (or the report's thanks) and Undo, which unhides it. */
export function HiddenLine({
	target,
	how,
	ctx,
}: {
	target: string
	how: HiddenHow
	ctx: TalkContext
}) {
	const [busy, setBusy] = useState(false)
	return (
		<div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.025] px-3 py-2.5 text-sm text-gray-400 ring-1 ring-white/[0.07]">
			<output>{how === "reported" ? REPORTED_COPY : "Hidden for you"}</output>
			<button
				type="button"
				disabled={busy}
				onClick={async () => {
					setBusy(true)
					const answer = await sendTalk({ action: "hide", target, on: false })
					setBusy(false)
					if (answer.ok) ctx.unhideHere(target)
				}}
				className="-my-1 h-8 shrink-0 cursor-pointer rounded-full px-2 font-semibold text-amber-300 hover:text-amber-200 disabled:cursor-wait"
			>
				Undo
			</button>
		</div>
	)
}
