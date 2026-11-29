// Trope names wherever the site shows them. A crude one (domain/tropes/crude.ts says which) is held back like a
// spoiler: the first press shows it; inside a link or a button, the next press does what that does. Any other name is
// plain text, without hooks, so a list can hold hundreds.
import { type KeyboardEvent, type MouseEvent, type ReactNode, useRef, useState } from "react"
import type { PlaceRef } from "~/domain/browse/types"
import { crudeRanges, isCrudeTrope } from "~/domain/tropes/crude"
import { segments } from "~/domain/tropes/ranges"
import { useSpecks } from "./useSpecks"

interface CoverProps {
	/**
	 * For a listbox option, a menu item or a label that takes no press of its own: the name has no button, and shows
	 * while this is true (the option is the active one).
	 */
	shown?: boolean
}

/** A trope's name. */
export function TropeName({
	of,
	label,
	shown,
	children,
}: CoverProps & {
	/** What names the trope: its TV Tropes address, its page name or our address segment. The label when unknown. */
	of?: string | null
	label: string
	/** The label as a list draws it (found words marked); a covered name is plain. */
	children?: ReactNode
}) {
	return isCrudeTrope(of || label) ? (
		// Keyed: another trope in the same spot starts covered.
		<CoveredName key={of || label} label={label} shown={shown} />
	) : (
		<>{children ?? label}</>
	)
}

/** A Browse place's name: a trope's is covered when crude. `children`: the name as this spot says it. */
export function PlaceName({
	place,
	label = place.label,
	shown,
}: CoverProps & { place: Pick<PlaceRef, "family" | "slug" | "label">; label?: string }) {
	return place.family === "trope" ? (
		<TropeName of={place.slug} label={label} shown={shown} />
	) : (
		<>{label}</>
	)
}

/** A line that names tropes ("Big Bad, Rich Bitch", "Trope: Rich Bitch"), with the crude names in it held back. */
export function TropeNames({ text, shown }: CoverProps & { text: string }) {
	const spoilers = crudeRanges(text)
	if (!spoilers.length) return <>{text}</>
	return (
		<>
			{segments({ text, spoilers }).map((s) =>
				s.spoiler ? (
					<CoveredName key={`${s.at}:${s.text}`} label={s.text} shown={shown} />
				) : (
					<span key={s.at}>{s.text}</span>
				),
			)}
		</>
	)
}

/** A text about a trope, such as its description: when the trope's name is crude, the text doesn't say it either. */
export function TropeText({
	of,
	text,
	shown,
	children,
}: CoverProps & {
	of: string
	text: string
	children?: ReactNode
}) {
	return isCrudeTrope(of) ? <TropeNames text={text} shown={shown} /> : <>{children ?? text}</>
}

const COVERED = "Covered name"

function CoveredName({ label, shown: held }: { label: string } & CoverProps) {
	const [pressed, setPressed] = useState(false)
	const host = useRef<HTMLSpanElement>(null)
	const canvas = useRef<HTMLCanvasElement>(null)
	useSpecks(true, host, canvas)
	const inItem = held !== undefined
	const shown = held ?? pressed
	const show = (ev: MouseEvent | KeyboardEvent) => {
		ev.preventDefault()
		ev.stopPropagation()
		setPressed(true)
	}
	const onKeyDown = (ev: KeyboardEvent<HTMLElement>) => {
		if (ev.key !== "Enter" && ev.key !== " ") return
		show(ev)
		// The name is a button no more: the focus goes to what the next press is for.
		const name = ev.currentTarget
		const outer =
			name.parentElement?.closest<HTMLElement>("a[href], button") ??
			name.closest("[data-flip]")?.querySelector<HTMLElement>("[data-card-press]")
		outer?.focus()
	}
	return (
		<span ref={host} className="relative inline-block max-w-full">
			<span
				{...(inItem
					? { "data-in-item": "" }
					: shown
						? { tabIndex: -1 }
						: {
								role: "button",
								tabIndex: 0,
								"aria-label": `${COVERED}. Press to show it.`,
								onClick: show,
								onKeyDown,
							})}
				data-spoil=""
				data-shown={shown ? "" : undefined}
				className="gw-sp gw-sp-name"
			>
				{inItem && !shown && <span className="sr-only">{COVERED}</span>}
				<span aria-hidden={!shown}>{label}</span>
			</span>
			<canvas
				ref={canvas}
				aria-hidden
				className="pointer-events-none absolute top-0 left-0 block h-full w-full"
			/>
		</span>
	)
}
