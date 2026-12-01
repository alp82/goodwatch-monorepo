// Words held back until pressed because they give a story away, with the site's spoiler look (`.gw-sp` in main.css, the
// specks of specks.ts), as a write-up's spoilers and crude names have it. One press shows everything of the same
// subject wherever the page says it, for the visit. A covered word is never inside a link: until the page's scripts
// run, a press would open the page that says what it covers.
import {
	type CSSProperties,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	useRef,
	useSyncExternalStore,
} from "react"
import { useSpecks } from "./useSpecks"

// What has been pressed open. Only the browser adds to it.
const open = new Set<string>()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
	listeners.add(fn)
	return () => listeners.delete(fn)
}
/** The subject the keyboard showed last: what takes its place takes the focus. */
let refocus: string | null = null

export function uncover(of: string, keyboard = false) {
	open.add(of)
	refocus = keyboard ? of : null
	for (const fn of listeners) fn()
}

export const useUncovered = (of: string) =>
	useSyncExternalStore(
		subscribe,
		() => open.has(of),
		() => false,
	)

/** `ref` for the link or button that takes a covered one's place: it takes the focus the covered one had. */
export const focusOnceShown = (of: string) => (el: HTMLElement | null) => {
	if (!el || refocus !== of) return
	refocus = null
	el.focus()
}

/** A keyboard's press comes as a click without a pointer. */
export const isKeyPress = (ev: MouseEvent) => ev.detail === 0

/** The element whose covered runs get the specks: one per row or block, however many runs it holds. */
export function CoverHost({
	on,
	as: Tag = "span",
	children,
	className = "",
}: {
	/** Something inside may be covered (the specks' code only loads then). */
	on: boolean
	as?: "span" | "div"
	children: ReactNode
	className?: string
}) {
	const host = useRef<HTMLElement>(null)
	const canvas = useRef<HTMLCanvasElement>(null)
	useSpecks(on, host, canvas)
	if (!on) return <Tag className={className}>{children}</Tag>
	return (
		<Tag ref={host as never} className={`relative ${Tag === "span" ? "block" : ""} ${className}`}>
			{children}
			<canvas
				ref={canvas}
				aria-hidden
				className="pointer-events-none absolute top-0 left-0 block h-full w-full"
			/>
		</Tag>
	)
}

/**
 * A covered run of plain text (it's hidden by its color), inside a `CoverHost`. `press` is who takes the press: the
 * run as a button ("button"), the run for a pointer only, beside a button of the same subject ("also"), or the button
 * around it ("none").
 */
export function Covered({
	of,
	on,
	tint,
	what = "trope",
	press = "button",
	children,
}: {
	/** The subject: a trope's id (its titles have a key of their own). */
	of: string
	on: boolean
	tint: string
	/** "Covered trope. Press to show it." */
	what?: string
	press?: "button" | "also" | "none"
	children: ReactNode
}) {
	const shown = useUncovered(of)
	if (!on) return <>{children}</>
	const show = (ev: MouseEvent | KeyboardEvent, keyboard: boolean) => {
		ev.preventDefault()
		ev.stopPropagation()
		uncover(of, keyboard)
	}
	const takes = !shown && press !== "none"
	return (
		<span
			{...(takes ? { onClick: (ev: MouseEvent) => show(ev, isKeyPress(ev)) } : {})}
			{...(takes && press === "button"
				? {
						role: "button",
						tabIndex: 0,
						"aria-label": coveredLabel(what),
						onKeyDown: (ev: KeyboardEvent) => {
							if (ev.key === "Enter" || ev.key === " ") show(ev, true)
						},
					}
				: {})}
			data-spoil=""
			data-shown={shown ? "" : undefined}
			className="gw-sp gw-sp-name"
			style={{ "--tint": tint } as CSSProperties}
		>
			<span aria-hidden={!shown}>{children}</span>
		</span>
	)
}

export const coveredLabel = (what: string) => `Covered ${what}. Press to show it.`
