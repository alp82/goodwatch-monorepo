// The bell's short list: the latest 15 lines by day, with Mark all read, the gear and See all. A panel under the bell
// on desktop, a sheet from the bottom on phones. Focus stays inside while it's open; Escape, a press outside or opening
// a line closes it. It fades and slides with transform and opacity only, and holds still under reduced motion.
import { Link } from "@remix-run/react"
import { type RefObject, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { INBOX_BELL_LINES } from "~/domain/inbox"
import { INBOX_PATH } from "~/domain/member-paths"
import { WeeklyChoice } from "./WeeklyChoice"
import { DayGroups, GearLink, InboxEmpty, MarkAllRead } from "./InboxList"
import { ViewingProvider, useBellLines, useInboxCount, useViewingState } from "./useInbox"

const FOCUSABLE = 'a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])'

function useTrap(
	box: RefObject<HTMLDialogElement | null>,
	bell: RefObject<HTMLButtonElement | null>,
	onClose: () => void,
) {
	const close = useRef(onClose)
	close.current = onClose
	useEffect(() => {
		const el = box.current
		if (!el) return
		const onClose = () => close.current()
		el.focus({ preventScroll: true })
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.stopPropagation()
				onClose()
				return
			}
			if (event.key !== "Tab") return
			const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)]
			if (!items.length) return
			const first = items[0]
			const last = items[items.length - 1]
			if (event.shiftKey && (document.activeElement === first || document.activeElement === el)) {
				event.preventDefault()
				last.focus()
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault()
				first.focus()
			}
		}
		const onDown = (event: PointerEvent) => {
			const target = event.target as Node
			if (!el.contains(target) && !bell.current?.contains(target)) onClose()
		}
		document.addEventListener("keydown", onKey, true)
		document.addEventListener("pointerdown", onDown, true)
		return () => {
			document.removeEventListener("keydown", onKey, true)
			document.removeEventListener("pointerdown", onDown, true)
		}
	}, [box, bell])
}

function ShortList({ onClose }: { onClose: () => void }) {
	const { data, isError, refetch } = useBellLines(INBOX_BELL_LINES)
	const count = useInboxCount()?.count ?? 0
	const lines = data?.lines ?? []
	const viewing = useViewingState(lines, "bell")
	const [now] = useState(() => Date.now())
	return (
		<ViewingProvider value={viewing}>
			<div className="flex items-center gap-1 border-b border-white/[0.07] py-2.5 pr-2 pl-4">
				<h2 id="inbox-panel-title" className="flex-1 text-lg font-bold text-white">
					Inbox
				</h2>
				<MarkAllRead count={count} />
				<GearLink onOpen={onClose} />
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 pb-2">
				{isError ? (
					<p className="px-4 py-6 text-gray-300">
						Couldn't load your Inbox.{" "}
						<button
							type="button"
							onClick={() => void refetch()}
							className="cursor-pointer font-semibold text-white underline underline-offset-2"
						>
							Try again
						</button>
					</p>
				) : !data ? (
					<div aria-busy="true" className="space-y-2 p-3">
						{[0, 1, 2].map((i) => (
							<div key={i} className="h-14 rounded-xl bg-white/[0.04]" />
						))}
					</div>
				) : lines.length ? (
					<DayGroups lines={lines} now={now} compact onOpen={onClose} />
				) : (
					<InboxEmpty compact onOpen={onClose} />
				)}
			</div>
			{lines.length > 0 && (
				<Link
					to={INBOX_PATH}
					onClick={onClose}
					className="border-t border-white/[0.07] py-3 text-center text-sm font-bold text-gray-100 hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-amber-400"
				>
					See all
				</Link>
			)}
			<div className="shrink-0 border-t border-white/[0.07] px-4 py-3 text-sm text-gray-400">
				<WeeklyChoice onClose={onClose} />
			</div>
		</ViewingProvider>
	)
}

/** Fades and slides in on the frame after it mounts. */
function useShown() {
	const [shown, setShown] = useState(false)
	useEffect(() => {
		const frame = requestAnimationFrame(() => setShown(true))
		return () => cancelAnimationFrame(frame)
	}, [])
	return shown
}

export default function InboxPanel({
	kind,
	onClose,
	bell,
}: {
	kind: "panel" | "sheet"
	onClose: () => void
	bell: RefObject<HTMLButtonElement | null>
}) {
	const box = useRef<HTMLDialogElement>(null)
	useTrap(box, bell, onClose)
	const shown = useShown()
	const motion = "transition duration-200 ease-out motion-reduce:transition-none"
	if (kind === "panel")
		return (
			<dialog
				open
				ref={box}
				aria-labelledby="inbox-panel-title"
				tabIndex={-1}
				className={`absolute top-[calc(100%+12px)] right-0 left-auto m-0 flex border-0 p-0 text-gray-100 max-h-[min(42rem,calc(100vh-6rem))] w-[27rem] flex-col overflow-hidden rounded-2xl bg-gray-950 shadow-2xl ring-1 ring-white/15 outline-none ${motion} ${
					shown
						? "translate-y-0 opacity-100"
						: "-translate-y-1 opacity-0 motion-reduce:translate-y-0"
				}`}
			>
				<ShortList onClose={onClose} />
			</dialog>
		)
	// The phone bar slides with a transform, which would hold a fixed child inside the bar: the sheet goes to the body.
	return createPortal(
		<div className="fixed inset-0 z-[1050] text-gray-100 lg:hidden">
			<div
				aria-hidden
				className={`absolute inset-0 bg-black/60 ${motion} ${shown ? "opacity-100" : "opacity-0"}`}
			/>
			<dialog
				open
				ref={box}
				aria-modal="true"
				aria-labelledby="inbox-panel-title"
				tabIndex={-1}
				className={`absolute inset-x-0 top-auto bottom-0 m-0 flex w-full max-w-none border-0 p-0 text-gray-100 max-h-[86vh] flex-col overflow-hidden rounded-t-3xl bg-gray-950 pb-[env(safe-area-inset-bottom)] ring-1 ring-white/15 outline-none ${motion} ${
					shown
						? "translate-y-0 opacity-100"
						: "translate-y-6 opacity-0 motion-reduce:translate-y-0"
				}`}
			>
				<span aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-white/20" />
				<ShortList onClose={onClose} />
			</dialog>
		</div>,
		document.body,
	)
}
