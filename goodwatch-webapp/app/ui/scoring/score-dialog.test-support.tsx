// Drives ScoreDialog in happy-dom for score-dialog.test.ts: immediate keyboard shortcuts on open,
// focus recovery when Clear unmounts while the dialog stays open, and modal Tab trapping.
import { Window } from "happy-dom"

const win = new Window({ url: "http://localhost/movie/155-the-dark-knight" })
for (const key of [
	"window",
	"document",
	"navigator",
	"HTMLElement",
	"HTMLButtonElement",
	"Element",
	"Node",
	"Event",
	"MouseEvent",
	"KeyboardEvent",
	"getComputedStyle",
	"matchMedia",
	"ResizeObserver",
	"requestAnimationFrame",
	"cancelAnimationFrame",
])
	Object.defineProperty(globalThis, key, {
		configurable: true,
		writable: true,
		value: (win as unknown as Record<string, unknown>)[key],
	})
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
;(win.HTMLElement.prototype as unknown as { animate: () => object }).animate = () => ({
	cancel() {},
	finished: Promise.resolve(),
})
// happy-dom buttons have empty getClientRects by default; give visible elements a rect so Tab trap sees them.
;(win.HTMLElement.prototype as unknown as { getClientRects: () => object[] }).getClientRects =
	() => [{ x: 0, y: 0, width: 40, height: 40, top: 0, left: 0, right: 40, bottom: 40 }]

const { act, createElement, useState } = await import("react")
const { createRoot } = await import("react-dom/client")
const { default: ScoreDialog } = await import("./ScoreDialog")
import type { Score } from "~/server/scores.server"

const host = document.createElement("div")
document.body.append(host)
const root = createRoot(host)

const events: string[] = []
let setVal!: (v: Score | null) => void
let setStep!: (show: boolean) => void
let setFolded!: (show: boolean) => void

function Harness({ initial }: { initial: Score | null }) {
	const [value, _setVal] = useState<Score | null>(initial)
	const [withStep, _setStep] = useState(false)
	const [folded, _setFolded] = useState(false)
	setVal = _setVal
	setStep = _setStep
	setFolded = _setFolded
	return createElement(ScoreDialog, {
		title: "The Dark Knight",
		open: true,
		value,
		busy: false,
		onRate: (s: Score) => {
			events.push(`rate:${s}`)
			_setVal(s)
		},
		onClear: () => {
			events.push("clear")
			_setVal(null)
		},
		onClose: () => events.push("close"),
		step: folded
			? createElement(
					"div",
					null,
					createElement("button", { type: "button", "data-live": "" }, "Edit"),
					// A folded editor (ReviewPreview's after Cancel): its buttons are in the DOM but inert.
					createElement(
						"div",
						{ inert: "" },
						createElement("button", { type: "button", "data-inert": "" }, "Update"),
					),
				)
			: withStep
				? createElement("div", { "data-step": "" }, "How far?")
				: undefined,
	})
}

const panel = () => document.querySelector<HTMLElement>('[role="dialog"]')
const keydown = (el: EventTarget, key: string, more: KeyboardEventInit = {}) =>
	act(async () => {
		el.dispatchEvent(
			new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more }),
		)
	})

// 1. Fresh open with value=null: pressing "8" immediately scores 8 without tabbing first.
await act(async () => root.render(createElement(Harness, { initial: null })))
const initialFocusIsDialog = document.activeElement === panel()
await keydown(document.activeElement!, "8")
const afterDigit8 = [...events]

// 2. With value=8 and focus still on dialog panel: Delete clears immediately.
await keydown(document.activeElement!, "Delete")
const afterDelete = [...events]

// 3. With value=7 and focus on dialog panel: ArrowRight moves focus to key 8 without saving.
await act(async () => setVal(7))
panel()?.focus()
await keydown(document.activeElement!, "ArrowRight")
const afterArrowRight = {
	focusedGive: document.activeElement?.getAttribute("data-give"),
	events: [...events],
}

// 4. Home and End from dialog panel jump focus to 1 and 10 without saving.
panel()?.focus()
await keydown(document.activeElement!, "Home")
const afterHome = document.activeElement?.getAttribute("data-give")
panel()?.focus()
await keydown(document.activeElement!, "End")
const afterEnd = document.activeElement?.getAttribute("data-give")

// 5. While step is showing, digits and Delete on the dialog panel do nothing.
await act(async () => setStep(true))
panel()?.focus()
const beforeStepEvents = events.length
await keydown(document.activeElement!, "5")
await keydown(document.activeElement!, "Delete")
const stepTriggered = events.length - beforeStepEvents
await act(async () => setStep(false))

// 6. Clicking Clear button while dialog stays open keeps focus inside the dialog, and Tab stays trapped.
await act(async () => setVal(8))
const clearBtn = document.querySelector<HTMLButtonElement>("[data-clear-score]")
clearBtn?.focus()
await act(async () => clearBtn?.click())
const activeAfterClear = {
	inDialog: Boolean(panel()?.contains(document.activeElement)),
	isBody: document.activeElement === document.body,
}
// Even if focus somehow fell outside the dialog, Tab on window pulls focus back inside.
document.body.focus()
const tabEvent = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })
await act(async () => {
	window.dispatchEvent(tabEvent)
})
const tabTrappedFromBody = {
	prevented: tabEvent.defaultPrevented,
	inDialog: Boolean(panel()?.contains(document.activeElement)),
}

// 7. A folded (inert) part's buttons are no Tab stops: Tab on the last live one goes round to the first.
await act(async () => setFolded(true))
document.querySelector<HTMLElement>("[data-live]")?.focus()
const tabPastFold = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })
await act(async () => {
	window.dispatchEvent(tabPastFold)
})
const tabSkipsInert = {
	prevented: tabPastFold.defaultPrevented,
	onClose: document.activeElement?.hasAttribute("data-score-dialog-close") ?? false,
}

await act(async () => root.unmount())
process.stdout.write(
	`__SCORE_DIALOG__${JSON.stringify({
		initialFocusIsDialog,
		afterDigit8,
		afterDelete,
		afterArrowRight,
		afterHome,
		afterEnd,
		stepTriggered,
		activeAfterClear,
		tabTrappedFromBody,
		tabSkipsInert,
	})}`,
)
process.exit(0)
