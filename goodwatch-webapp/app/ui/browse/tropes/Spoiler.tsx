// How a trope write-up holds its spoilers back. A hidden run stays as the real words in the real line with their
// color taken away (`.gw-sp`, main.css), so it keeps exactly their width, line breaks and the paragraph's height. Over
// it, a canvas draws drifting light specks (ui/tropes/specks.ts). A shown run keeps a faint dotted underline and tint,
// and another click (or Enter) hides it again. The page switch shows or hides them all; a run can still be flipped on
// its own. A crude trope name is covered the same way (ui/tropes/TropeName.tsx). Links to other tropes' pages live in
// the plain runs and in shown ones; under a cover there is nothing to press but the cover.
import {
	type CSSProperties,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	createContext,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react"
import type { Kind } from "~/domain/browse/address"
import type { Example } from "~/domain/tropes/pages"
import { segments } from "~/domain/tropes/ranges"
import { linksWithin } from "~/domain/tropes/text-links"
import { LinkedText } from "~/ui/tropes/LinkedText"
import { useSpecks } from "~/ui/tropes/useSpecks"

const SpoilerContext = createContext<{ shown: boolean; set: (v: boolean) => void }>({
	shown: false,
	set: () => {},
})

/** The page holds the switch's state; the write-ups and the switch read it. */
export function SpoilerScope({ children }: { children: ReactNode }) {
	const [shown, set] = useState(false)
	return <SpoilerContext.Provider value={{ shown, set }}>{children}</SpoilerContext.Provider>
}

/** A write-up with its spoilers held back. A click on a hidden run flips it; the page switch flips them all. */
export function WriteUp({
	e,
	tint,
	kind,
	className = "",
}: {
	e: Pick<Example, "text" | "spoilers" | "links">
	tint: string
	/** The page's kind: the links go to trope pages of that kind. */
	kind: Kind
	className?: string
}) {
	const { shown: all } = useContext(SpoilerContext)
	// Runs flipped against the page switch; the switch clears them.
	const [flip, setFlip] = useState<Set<number>>(() => new Set())
	useEffect(() => setFlip(new Set()), [all])
	const segs = segments(e)
	const has = segs.some((s) => s.spoiler)
	const p = useRef<HTMLParagraphElement>(null)
	const canvas = useRef<HTMLCanvasElement>(null)
	useSpecks(has, p, canvas)
	const toggle = (at: number) =>
		setFlip((f) => {
			const n = new Set(f)
			if (n.has(at)) n.delete(at)
			else n.add(at)
			return n
		})
	// A link is whole inside one run, or it is left out.
	const words = (s: (typeof segs)[number], live: boolean) => (
		<LinkedText
			of=""
			text={s.text}
			links={linksWithin(e.links, s.at, s.at + s.text.length)}
			kind={kind}
			live={live}
		/>
	)
	return (
		<p ref={p} className={`relative ${className}`}>
			{segs.map((s) => {
				if (!s.spoiler) return <span key={s.at}>{words(s, true)}</span>
				const shown = all !== flip.has(s.at)
				return (
					<span
						key={s.at}
						// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an inline run of text that acts as a button
						role="button"
						tabIndex={0}
						aria-pressed={shown}
						aria-label={shown ? undefined : "Spoiler. Press to show it."}
						title={shown ? "Spoiler. Click to hide it again." : undefined}
						data-spoil=""
						data-shown={shown ? "" : undefined}
						className="gw-sp"
						style={{ "--tint": tint } as CSSProperties}
						onClick={(ev: MouseEvent) => {
							ev.preventDefault()
							ev.stopPropagation()
							toggle(s.at)
						}}
						onKeyDown={(k: KeyboardEvent) => {
							// Enter on a link inside a shown spoiler follows the link.
							if (k.target !== k.currentTarget) return
							if (k.key === "Enter" || k.key === " ") {
								k.preventDefault()
								toggle(s.at)
							}
						}}
					>
						<span aria-hidden={!shown}>{words(s, shown)}</span>
					</span>
				)
			})}
			{has && (
				<canvas
					ref={canvas}
					aria-hidden
					className="pointer-events-none absolute top-0 left-0 block h-full w-full"
				/>
			)}
		</p>
	)
}

/** The page-level switch above the examples. Both labels share one cell, so it keeps one width when it flips. */
export function SpoilerSwitch({ tint }: { tint: string }) {
	const { shown, set } = useContext(SpoilerContext)
	return (
		<button
			type="button"
			// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the ARIA switch pattern on a styled button
			role="switch"
			aria-checked={shown}
			aria-label="Show spoilers"
			onClick={() => set(!shown)}
			className="inline-flex items-center gap-2.5 rounded-full py-1 pr-3 pl-1 text-sm font-semibold text-gray-200 ring-1 ring-white/10 transition-[background-color] duration-[160ms] ease-[cubic-bezier(0.22,1,0.36,1)] outline-none hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-amber-400"
			style={{ "--tint": tint } as CSSProperties}
		>
			<span
				aria-hidden
				className={`relative h-5 w-9 rounded-full transition-[background-color] duration-[320ms] ${shown ? "bg-[color-mix(in_oklab,var(--tint)_70%,#1b2232)]" : "bg-white/15"}`}
			>
				<span
					className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-[translate] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${shown ? "translate-x-4" : ""}`}
				/>
			</span>
			<span className="grid">
				<span
					aria-hidden={!shown}
					className={`col-start-1 row-start-1 ${shown ? "" : "invisible"}`}
				>
					Spoilers shown
				</span>
				<span aria-hidden={shown} className={`col-start-1 row-start-1 ${shown ? "invisible" : ""}`}>
					Spoilers hidden
				</span>
			</span>
		</button>
	)
}
