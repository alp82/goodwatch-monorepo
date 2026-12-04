// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3, "Row, taste, row": the band.
// The taste, as one slim band between the two rows: the kit's sentence (round 7's read: always two or three diverse
// traits) on a single line (two or three on a phone), its trait words large, in their own colors. The threads of
// Weave.tsx come down into these words from the loved posters above and fall from them to the recommendations below.
// Its right-hand cap is the sign-up moment, attached to the sentence like a signature line: it counts the hearts up
// to three, then turns into "Keep this taste" with the site's light button. It is there from the start, so nothing
// moves when it lights.
// The band's height never changes: the sentence is set a size down until it fits its room (the last size may take
// two lines on a wide screen). Empty: a dashed place with one line that says what will stand here.
// A trait word can be pointed at and tabbed to: it lights its threads and its recommendations.
import { ArrowRightIcon, FingerPrintIcon, HeartIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { Fragment, useEffect, useMemo, useRef, useState } from "react"
import type { TastePart } from "~/prototype/start/kit"
import { LOVED_ENOUGH } from "./loved"
import { reducedMotion, useLayout } from "./model"

/** A piece of the sentence: plain words, or a trait's words with the comma or the full stop that follows them. */
export type Piece = { id: string; text: string; trait?: string; tail?: string }

/** The kit's sentence as pieces that move as one each: "You go for" · "dark," · "witty" · "stories" · "about war." */
export function piecesOf(parts: readonly TastePart[]): Piece[] {
	const out: Piece[] = []
	// The sentence's plain stretches, whole.
	const joined: TastePart[] = []
	for (const part of parts) {
		const last = joined[joined.length - 1]
		if (!part.trait && last && !last.trait) last.text += part.text
		else joined.push({ ...part })
	}
	for (const part of joined) {
		if (part.trait) {
			out.push({ id: `w:${part.trait}`, text: part.text, trait: part.trait, tail: "" })
			continue
		}
		let text = part.text
		const last = out[out.length - 1]
		if (last?.trait) {
			const mark = /^[,.]+/.exec(text)
			if (mark) {
				last.tail = mark[0]
				text = text.slice(mark[0].length)
			}
		}
		text = text.trim()
		if (text) out.push({ id: `p:${out.length}:${text}`, text })
	}
	return out
}

/** The sentence's sizes, largest first (z3.css `[data-z3-size]`): it is set a size down until it fits its room. */
const SIZES = ["full", "small", "tiny", "wrap"] as const

export type BandTaste = {
	parts: readonly TastePart[]
	text: string
	/** Each trait's color, by its key. */
	inks: ReadonlyMap<string, string>
	/** A loved title's facts are still on their way. */
	reading: boolean
}

function Say({
	taste,
	some,
	lit,
	onHot,
}: {
	taste: BandTaste
	/** Something is loved (the read may still be on its way). */
	some: boolean
	/** The words to light. */
	lit: readonly string[]
	onHot: (word: string | null) => void
}) {
	const read = taste.text
	const pieces = useMemo(() => piecesOf(taste.parts), [taste.parts])
	const box = useRef<HTMLParagraphElement>(null)
	const was = useRef(new Map<string, { x: number; y: number }>())
	const [fit, setFit] = useState({ read, size: 0 })
	const size = fit.read === read ? fit.size : 0
	// The sentence re-forms: a piece that stays glides to its new place, a new one comes up (transform and opacity).
	// biome-ignore lint/correctness/useExhaustiveDependencies: `read` is what the pieces say
	useLayout(() => {
		const el = box.current
		// Too wide or too tall for its room: a size down, before anything is drawn or moved.
		const room = el?.parentElement
		if (el && room && size < SIZES.length - 1) {
			if (el.scrollWidth > el.clientWidth + 1 || el.offsetHeight > room.clientHeight + 1) return setFit({ read, size: size + 1 })
		}
		const now = new Map<string, { x: number; y: number }>()
		const move = !reducedMotion() && was.current.size > 0
		for (const piece of el?.querySelectorAll<HTMLElement>("[data-z3-line]") ?? []) {
			const id = piece.dataset.z3Line ?? ""
			const at = { x: piece.offsetLeft, y: piece.offsetTop }
			now.set(id, at)
			if (!move || typeof piece.animate !== "function") continue
			const before = was.current.get(id)
			if (before && (before.x !== at.x || before.y !== at.y))
				piece.animate([{ transform: `translate(${before.x - at.x}px, ${before.y - at.y}px)` }, { transform: "none" }], {
					duration: 460,
					easing: "cubic-bezier(0.3, 0.75, 0.2, 1)",
				})
			else if (!before)
				piece.animate(
					[
						{ opacity: 0, transform: "translateY(8px)" },
						{ opacity: 1, transform: "none" },
					],
					{ duration: 380, delay: 90, fill: "backwards", easing: "cubic-bezier(0.2, 0.75, 0.25, 1)" },
				)
		}
		was.current = now
	}, [read, size])
	// A new width: the sentence is fitted again from its largest size.
	useEffect(() => {
		const room = box.current?.parentElement
		if (!room || typeof ResizeObserver === "undefined") return
		let width = room.clientWidth
		const watch = new ResizeObserver(() => {
			if (room.clientWidth === width) return
			width = room.clientWidth
			setFit((now) => (now.size ? { read: now.read, size: 0 } : now))
		})
		watch.observe(room)
		return () => watch.disconnect()
	}, [read])

	if (!read)
		return some ? (
			// A loved title whose facts are still on their way (or that the snapshot doesn't know).
			<div aria-hidden className="z3-say-wait">
				<i />
			</div>
		) : (
			<p className="z3-say-empty">
				<FingerPrintIcon aria-hidden />
				<span>
					Tap what you loved. <b>This is where your taste shows up.</b>
				</span>
			</p>
		)
	return (
		<p ref={box} className="z3-say" data-z3-size={SIZES[size]} data-z3-say={read}>
			<FingerPrintIcon aria-hidden className="z3-say-mark" />
			{pieces.map((piece) => (
				<Fragment key={piece.id}>
					{piece.trait ? (
						<span className="z3-ln z3-ln-word" data-z3-line={piece.id} data-z3-word={piece.trait}>
							{/* A word can be pointed at and tabbed to: it lights its threads and its recommendations. */}
							<b
								className="z3-q font-display"
								style={{ color: taste.inks.get(piece.trait) }}
								// biome-ignore lint/a11y/noNoninteractiveTabindex: lights what the word is tied to
								tabIndex={0}
								data-z3-q={piece.trait}
								{...(lit.includes(piece.trait) ? { "data-z3-lit": "" } : {})}
								onPointerEnter={(event) => event.pointerType === "mouse" && onHot(piece.trait ?? null)}
								onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
								onFocus={() => onHot(piece.trait ?? null)}
								onBlur={() => onHot(null)}
							>
								{piece.text}
							</b>
							{piece.tail ? <i>{piece.tail}</i> : null}
						</span>
					) : (
						<span className="z3-ln" data-z3-line={piece.id}>
							{piece.text}
						</span>
					)}{" "}
				</Fragment>
			))}
		</p>
	)
}

/** The band's right-hand cap: the hearts up to three, then the sign-up moment. Both are there; one shows. */
export function Cap({ count }: { count: number }) {
	const on = count >= LOVED_ENOUGH
	const left = LOVED_ENOUGH - count
	return (
		<div className="z3-cap" data-z3-cap={on ? "on" : count ? "count" : "empty"}>
			<p className="z3-cap-count" aria-hidden={on || undefined}>
				<span className="z3-hearts" aria-hidden>
					{Array.from({ length: LOVED_ENOUGH }, (_, i) =>
						// biome-ignore lint/suspicious/noArrayIndexKey: one heart per loved title
						i < count ? <HeartIcon key={i} data-on="" /> : <HeartOutline key={i} />,
					)}
				</span>
				{count > 0 && !on ? (
					<span className="z3-cap-left">
						<b>{left === 1 ? "One more" : "Two more"}</b>
						<span className="z3-cap-long"> {left === 1 ? "makes" : "make"} a taste worth keeping</span>
					</span>
				) : null}
			</p>
			<div className="z3-cap-on" aria-hidden={!on || undefined}>
				<span className="z3-cap-seal" aria-hidden>
					<HeartIcon />
				</span>
				<span className="z3-cap-words">
					<b>Keep this taste</b>
					<small>An account remembers it.</small>
				</span>
				<Link to="/sign-up" discover="none" className="z3-keep-btn" tabIndex={on ? undefined : -1} data-z3-signup>
					<span className="z3-keep-long">Create an account</span>
					<span className="z3-keep-short">Keep this taste</span>
					<ArrowRightIcon aria-hidden />
				</Link>
			</div>
		</div>
	)
}

export function Band({
	taste,
	count,
	lit,
	onHot,
}: {
	taste: BandTaste
	/** How many titles are loved. */
	count: number
	lit: readonly string[]
	onHot: (word: string | null) => void
}) {
	return (
		<div className="z3-taste" data-z3-taste={count ? "loved" : "empty"}>
			<i aria-hidden className="z3-taste-bg" />
			<div className="z3-taste-in">
				<div className="z3-say-box" aria-live="polite" data-z3-read>
					<Say taste={taste} some={count > 0} lit={lit} onHot={onHot} />
				</div>
				<Cap count={count} />
			</div>
		</div>
	)
}
