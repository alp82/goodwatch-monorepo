// The admin controls: one sender for all pages, the answer with its Undo at the bottom of the screen, and the button
// that asks first when an action can't be taken back.
import { useFetcher } from "@remix-run/react"
import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import type { ActionAnswer } from "~/routes/admin.action"

const PILL =
	"h-9 cursor-pointer rounded-full px-3.5 text-sm font-semibold transition-colors disabled:cursor-default disabled:opacity-40"
const BUTTON = `${PILL} bg-white/10 text-gray-100 hover:bg-white/20`
const CONFIRM = `${PILL} bg-white text-gray-950 hover:bg-gray-200`
const SHOWN_MS = 8000

type Fields = Record<string, string>
const Sender = createContext<{ send: (fields: Fields) => void; busy: boolean }>({
	send: () => {},
	busy: false,
})
export const useControls = () => useContext(Sender)

export function Controls({ children }: { children: ReactNode }) {
	const fetcher = useFetcher<ActionAnswer>()
	const [shown, setShown] = useState<ActionAnswer | null>(null)
	const { state, data } = fetcher
	useEffect(() => {
		if (state !== "idle" || !data) return
		setShown(data)
		const timer = setTimeout(() => setShown(null), SHOWN_MS)
		return () => clearTimeout(timer)
	}, [state, data])
	const send = (fields: Fields) => {
		setShown(null)
		fetcher.submit(fields, { method: "post", action: "/admin/action" })
	}
	const undo = shown?.undo
	return (
		<Sender.Provider value={{ send, busy: state !== "idle" }}>
			{children}
			{shown &&
				createPortal(
					<output className="fixed bottom-28 left-1/2 z-[10020] flex w-max max-w-[92vw] -translate-x-1/2 items-center gap-4 rounded-full bg-gray-950 px-5 py-3 text-sm text-white ring-1 ring-white/20 sm:bottom-10">
						<span className={shown.failed ? "text-red-300" : ""}>{shown.message}</span>
						{undo && (
							<button
								type="button"
								onClick={() => send({ intent: "undo", line: undo })}
								className="cursor-pointer font-bold text-amber-300"
							>
								Undo
							</button>
						)}
					</output>,
					document.body,
				)}
		</Sender.Provider>
	)
}

/** One action. With `ask`, the button asks first. */
export function Act({ label, fields, ask }: { label: string; fields: Fields; ask?: string }) {
	const { send, busy } = useControls()
	const [asking, setAsking] = useState(false)
	if (!asking)
		return (
			<button
				type="button"
				disabled={busy}
				className={BUTTON}
				onClick={() => (ask ? setAsking(true) : send(fields))}
			>
				{label}
			</button>
		)
	return (
		<span className="flex flex-wrap items-center gap-2 text-sm text-white">
			{ask}
			<button
				type="button"
				disabled={busy}
				className={CONFIRM}
				onClick={() => {
					setAsking(false)
					send(fields)
				}}
			>
				{label}
			</button>
			<button type="button" className={BUTTON} onClick={() => setAsking(false)}>
				Cancel
			</button>
		</span>
	)
}

/** Writing an answer to a report's sender. What was typed stays until the report leaves the list. */
export function Reply({ id }: { id: string }) {
	const { send, busy } = useControls()
	const [text, setText] = useState<string | null>(null)
	const field = useRef<HTMLTextAreaElement>(null)
	const open = text !== null
	useEffect(() => {
		if (open) field.current?.focus()
	}, [open])
	if (text === null)
		return (
			<button type="button" className={BUTTON} onClick={() => setText("")}>
				Reply by email
			</button>
		)
	return (
		<form
			className="flex w-full flex-col gap-2"
			onSubmit={(event) => {
				event.preventDefault()
				send({ intent: "reply", id, text })
			}}
		>
			<textarea
				ref={field}
				aria-label="Your reply"
				placeholder="Your reply"
				rows={4}
				maxLength={5000}
				value={text}
				onChange={(event) => setText(event.target.value)}
				className="w-full rounded-lg bg-gray-900 p-3 text-sm text-white ring-1 ring-white/15"
			/>
			<span className="flex gap-2">
				<button type="submit" disabled={busy || !text.trim()} className={BUTTON}>
					Send and close
				</button>
				<button type="button" className={BUTTON} onClick={() => setText(null)}>
					Cancel
				</button>
			</span>
		</form>
	)
}

/** A title's address, to fetch its details again. */
export function RefreshTitle() {
	const { send, busy } = useControls()
	const [title, setTitle] = useState("")
	return (
		<form
			className="flex flex-wrap gap-2"
			onSubmit={(event) => {
				event.preventDefault()
				send({ intent: "refresh", title })
			}}
		>
			<input
				aria-label="The title's address"
				placeholder="https://goodwatch.app/movie/550"
				value={title}
				onChange={(event) => setTitle(event.target.value)}
				className="h-9 min-w-0 flex-1 rounded-full bg-white/5 px-4 text-sm text-white ring-1 ring-white/15"
			/>
			<button type="submit" disabled={busy || !title.trim()} className={BUTTON}>
				Refresh
			</button>
		</form>
	)
}
