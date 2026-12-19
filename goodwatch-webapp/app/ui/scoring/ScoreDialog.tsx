// Shared personal-score sheet/dialog. Callers own their watch, quiz and persistence flows.
// Phone: bottom sheet. Tablet/desktop: a progressively larger panel beside its opener,
// or centered when no opener is available. Optional slots preserve contextual next steps.
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from "react"
import { createPortal } from "react-dom"
import type { Score } from "~/server/scores.server"
import { useFloatSurface } from "~/ui/details/tint-surface"
import { NESTED_OVERLAY, useOverlayRoot } from "~/ui/overlay"
import { useAnchoredPanel } from "~/ui/scoring/anchor"
import { ScoreStrip, ScoreStripClear } from "~/ui/scoring/ScoreStrip"
import { blocksRepeat, stripKey } from "~/ui/scoring/score-strip-keys"

const FOCUSABLE =
	"button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex='-1'])"

export default function ScoreDialog({
	title,
	open,
	value,
	busy,
	opener,
	onRate,
	onClear,
	onClose,
	aside,
	step,
	footer,
	pill = false,
	layer = "z-[1100]",
}: {
	/** The score beside Clear in the heading: where nothing right above the dialog's opener shows it. */
	pill?: boolean
	title: string
	/** Its stacking layer: a surface that is itself an overlay (For you) opens it above. */
	layer?: string
	/** In the title's place, at the left of the heading: a movie's Seen switch. */
	aside?: ReactNode
	/** In place of the score picker: the next question after a score. */
	step?: ReactNode
	/** Under the score picker. */
	footer?: ReactNode
	open: boolean
	value: Score | null
	busy: boolean
	/** What opened it: the focus returns there. */
	opener?: RefObject<HTMLElement | null>
	onRate: (score: Score) => void
	/** Without it the score can't be cleared here: no Clear, and Delete does nothing. */
	onClear?: () => void
	onClose: () => void
}) {
	if (!open) return null
	return (
		<Panel
			title={title}
			value={value}
			busy={busy}
			opener={opener}
			onRate={onRate}
			onClear={onClear}
			onClose={onClose}
			aside={aside}
			step={step}
			footer={footer}
			pill={pill}
			layer={layer}
		/>
	)
}

function Panel({
	title,
	value,
	busy,
	opener,
	onRate,
	onClear,
	onClose,
	aside,
	step,
	footer,
	pill,
	layer,
}: Omit<Parameters<typeof ScoreDialog>[0], "open">) {
	const panel = useRef<HTMLDivElement>(null)
	const shade = useRef<HTMLDivElement>(null)
	// Over the surface that opened it, in full screen too.
	const root = useOverlayRoot()
	// From md up it opens beside the control that opened it: the whole Seen and score control, when it is that.
	const at = useAnchoredPanel(
		panel,
		() => opener?.current?.closest("[data-seen-score]") ?? opener?.current,
	)
	const closeRef = useRef(onClose)
	closeRef.current = onClose
	const stripRef = useRef({ value, busy, step: Boolean(step), onRate, onClear })
	stripRef.current = { value, busy, step: Boolean(step), onRate, onClear }

	// It comes up from the bottom edge on a phone and fades in from md up; neither with "reduce motion".
	useLayoutEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
		const sheet = !window.matchMedia("(min-width: 768px)").matches
		shade.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: 180,
			easing: "ease-out",
		})
		panel.current?.animate(
			sheet
				? [{ transform: "translateY(100%)" }, { transform: "none" }]
				: [{ opacity: 0 }, { opacity: 1 }],
			{
				duration: sheet ? 240 : 160,
				easing: "cubic-bezier(.2,.8,.2,1)",
			},
		)
	}, [])

	useEffect(() => {
		const from =
			opener?.current ??
			(document.activeElement instanceof HTMLElement ? document.activeElement : null)
		const scroll = document.body.style.overflow
		document.body.style.overflow = "hidden"
		panel.current?.focus({ preventScroll: true })
		const onKey = (event: KeyboardEvent) => {
			if (event.defaultPrevented) return
			// A confirmation or sign-in dialog above this one owns its keyboard events.
			const dialogs = [
				...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
			]
			if (dialogs.at(-1) !== panel.current) return
			if (event.key === "Escape") {
				event.preventDefault()
				return closeRef.current()
			}
			if (
				!stripRef.current.step &&
				!stripRef.current.busy &&
				document.activeElement === panel.current
			) {
				if (blocksRepeat(event)) {
					event.preventDefault()
					return
				}
				const intent = stripKey(
					event,
					stripRef.current.value,
					null,
					stripRef.current.onClear != null,
				)
				if (intent) {
					event.preventDefault()
					if (intent.type === "clear") stripRef.current.onClear?.()
					else if (intent.type === "pick") stripRef.current.onRate(intent.score)
					else
						panel.current
							?.querySelector<HTMLButtonElement>(`[data-score-strip] [data-give="${intent.score}"]`)
							?.focus()
					return
				}
			}
			if (event.key !== "Tab") return
			// The focus stays in the dialog while it is up, on what can take it: nothing inside a folded (inert) part.
			const stops = [...(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
				(el) => !el.closest("[inert]") && el.getClientRects().length > 0,
			)
			if (!stops.length) return
			const first = stops[0]
			const last = stops[stops.length - 1]
			const at = document.activeElement
			const outside = !panel.current?.contains(at)
			if (
				outside ||
				(event.shiftKey
					? at === first || at === panel.current
					: at === last || at === panel.current)
			) {
				event.preventDefault()
				;(event.shiftKey ? last : first).focus()
			}
		}
		window.addEventListener("keydown", onKey)
		return () => {
			window.removeEventListener("keydown", onKey)
			document.body.style.overflow = scroll
			if (from?.isConnected) from.focus({ preventScroll: true })
		}
	}, [opener])

	// When Clear unmounts after taking a score back and the dialog stays open, keep focus inside the modal.
	const hadValue = useRef(value != null)
	useEffect(() => {
		const cleared = hadValue.current && value == null
		hadValue.current = value != null
		if (!cleared || !panel.current || panel.current.contains(document.activeElement)) return
		const dialogs = [
			...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'),
		]
		if (dialogs.at(-1) === panel.current) panel.current.focus({ preventScroll: true })
	}, [value])

	const surface = useFloatSurface("bg-stone-900")
	if (!root) return null
	return createPortal(
		<div
			data-score-dialog
			{...NESTED_OVERLAY}
			className={`fixed inset-0 ${layer} flex items-end justify-center md:items-center md:p-4`}
		>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes it, and the Close button is the keyboard's way. */}
			<div ref={shade} onClick={onClose} className="absolute inset-0 bg-black/70 md:bg-black/40" />
			<div
				ref={panel}
				// biome-ignore lint/a11y/useSemanticElements: a <dialog> can't be a sheet that comes up from the bottom edge.
				role="dialog"
				aria-modal="true"
				aria-label={`Your score for ${title}`}
				tabIndex={-1}
				style={at ? { position: "absolute", top: at.top, left: at.left } : undefined}
				className={`relative max-h-[calc(100dvh-1rem)] w-full overflow-y-auto overscroll-contain rounded-t-3xl border-t border-white/15 ${surface} px-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-3 text-white shadow-[0_-12px_48px_rgba(0,0,0,.6)] outline-none md:w-[36rem] lg:w-[42.5rem] md:max-w-[calc(100vw-2rem)] md:rounded-2xl md:border md:p-5 md:shadow-2xl`}
			>
				<div
					className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 md:hidden"
					aria-hidden="true"
				/>
				<div className="mb-3 flex items-center justify-between gap-3">
					{/* The Seen switch, where there is one, takes the title's place: the opener already names the title. */}
					<h2 className={aside ? "sr-only" : "min-w-0 flex-1 text-base font-bold md:text-xl"}>
						{title}
					</h2>
					{aside && <div className="flex min-w-0 flex-1 items-center">{aside}</div>}
					{!step && onClear && (
						<ScoreStripClear value={value} onClear={onClear} pill={pill} busy={busy} />
					)}
					<button
						type="button"
						data-score-dialog-close
						onClick={onClose}
						aria-label="Close"
						className="-mr-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
					>
						<svg
							viewBox="0 0 20 20"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							className="h-5 w-5"
							aria-hidden="true"
						>
							<path d="M5 5l10 10M15 5L5 15" />
						</svg>
					</button>
				</div>
				{step ?? (
					<>
						<ScoreStrip
							value={value}
							busy={busy}
							onPick={onRate}
							onClear={onClear}
							label={`Your score for ${title}`}
						/>
						{footer}
					</>
				)}
			</div>
		</div>,
		root,
	)
}
