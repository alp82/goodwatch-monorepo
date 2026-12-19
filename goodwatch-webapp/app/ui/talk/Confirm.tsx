// A yes-or-no question before something goes for good: a post deleted from its card's menu, a review deleted from the
// score picker, a score cleared there. It portals where the score picker does (useOverlayRoot), so it shows over the
// picker in full screen too (the related map), on a layer above every picker's (up to z-[1300]). It carries the
// nested-overlay mark, so a surface underneath (the quick view, For you) leaves it alone, and it is the last modal
// dialog in the document, so the picker leaves the keyboard to it.
//
// While the action runs it can't be dismissed: Cancel, Escape and the dim wait for it, so nothing typed meanwhile is
// lost to what it does.
import { type ReactNode, useEffect, useId, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { NESTED_OVERLAY, useOverlayRoot } from "~/ui/overlay"

const STOPS = "button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled])"

export function Confirm({
	title,
	body,
	action,
	busyAction = action,
	close,
	run,
}: {
	title: string
	body?: ReactNode
	action: string
	/** The action's words while it runs ("Deleting…"). */
	busyAction?: string
	close: () => void
	run: () => Promise<void>
}) {
	const [busy, setBusy] = useState(false)
	const root = useOverlayRoot()
	const panel = useRef<HTMLDivElement>(null)
	const cancel = useRef<HTMLButtonElement>(null)
	const id = useId()
	const live = useRef({ busy, close })
	live.current = { busy, close }

	useEffect(() => {
		const box = panel.current
		const from = document.activeElement instanceof HTMLElement ? document.activeElement : null
		const scroll = document.body.style.overflow
		document.body.style.overflow = "hidden"
		const take = () => {
			if (!panel.current?.contains(document.activeElement))
				cancel.current?.focus({ preventScroll: true })
		}
		take()
		// A menu that opened it (Talk's card menu) gives the focus back to its button as it closes: take it again.
		const frame = requestAnimationFrame(take)
		// In the capture phase, so the picker or a surface under it doesn't take the Escape or the Tab too.
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault()
				event.stopImmediatePropagation()
				if (!live.current.busy) live.current.close()
				return
			}
			if (event.key !== "Tab") return
			event.preventDefault()
			event.stopImmediatePropagation()
			const stops = [...(panel.current?.querySelectorAll<HTMLElement>(STOPS) ?? [])]
			if (!stops.length) return panel.current?.focus({ preventScroll: true })
			const at = stops.indexOf(document.activeElement as HTMLElement)
			const next =
				at === -1 ? (event.shiftKey ? stops.length - 1 : 0) : at + (event.shiftKey ? -1 : 1)
			stops[(next + stops.length) % stops.length]?.focus()
		}
		window.addEventListener("keydown", onKey, true)
		return () => {
			cancelAnimationFrame(frame)
			window.removeEventListener("keydown", onKey, true)
			document.body.style.overflow = scroll
			// Back where it was, unless the action moved the focus on (the review field after a delete). What asked may
			// be gone (Clear, Delete review): then to the dialog under it, if there is one.
			const active = document.activeElement
			if (active && active !== document.body && !box?.contains(active)) return
			if (from?.isConnected) return from.focus({ preventScroll: true })
			const under = [
				...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
			].filter((dialog) => dialog !== box)
			under.at(-1)?.focus({ preventScroll: true })
		}
	}, [])

	const dismiss = () => {
		if (!busy) close()
	}

	if (!root) return null
	return createPortal(
		<div {...NESTED_OVERLAY} className="fixed inset-0 z-[1400] grid place-items-center p-4">
			{/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the dim; Escape and Cancel are the keyboard's way out */}
			<div onClick={dismiss} className="absolute inset-0 bg-black/60" />
			<div
				ref={panel}
				// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a modal <dialog> sits in the top layer, over toasts too
				role="dialog"
				aria-modal="true"
				aria-labelledby={`${id}-title`}
				aria-describedby={body ? `${id}-body` : undefined}
				aria-busy={busy || undefined}
				tabIndex={-1}
				data-confirm
				className="relative w-full max-w-sm rounded-2xl bg-gray-900 p-5 shadow-xl ring-1 ring-white/15 outline-none"
			>
				<h2 id={`${id}-title`} className="text-lg font-bold text-white">
					{title}
				</h2>
				{body && (
					<p id={`${id}-body`} className="mt-2 text-sm text-gray-400">
						{body}
					</p>
				)}
				<div className="mt-4 flex justify-end gap-2">
					<button
						ref={cancel}
						type="button"
						disabled={busy}
						onClick={dismiss}
						className="h-10 cursor-pointer rounded-full px-4 text-sm font-semibold text-gray-300 hover:bg-white/10 disabled:cursor-wait disabled:opacity-50"
					>
						Cancel
					</button>
					<button
						type="button"
						disabled={busy}
						onClick={async () => {
							setBusy(true)
							try {
								await run()
							} finally {
								setBusy(false)
								close()
							}
						}}
						className="h-10 cursor-pointer rounded-full bg-red-500/90 px-5 text-sm font-bold text-white hover:bg-red-500 disabled:cursor-wait disabled:opacity-50"
					>
						{busy ? busyAction : action}
					</button>
				</div>
			</div>
		</div>,
		root,
	)
}
