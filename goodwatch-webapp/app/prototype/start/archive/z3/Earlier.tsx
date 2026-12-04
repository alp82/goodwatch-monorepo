// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3: "Loved earlier".
// The loved titles are marked where they are, in the top row (amber ring, heart). A title loved in an earlier roll is
// no longer in the row, so it stands at the row's left instead: a small stack of keepsakes on the row's floor, a
// heart on each, so every loved title is always in this one line, and its threads start from the same line.
// They overlap like a hand of snapshots; each keeps a strip of its foot free, where its threads leave. A pointer on
// one lifts it and turns its heart into a cross: a press takes it back. On a touch screen the first tap lifts it,
// the second takes it back.
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useRef, useState } from "react"
import { type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"
import { tmdbImageUrl } from "~/utils/tmdb-image"

/** A keepsake's width in px by how many stand there (z3.css gives a phone its own). */
const WIDTH = [0, 112, 96, 82, 70, 62]

export function Earlier({
	titles,
	onRemove,
	onHot,
}: {
	/** Loved in an earlier roll, oldest first. */
	titles: readonly SparkTitle[]
	onRemove: (title: SparkTitle) => void
	/** A pointer or the focus is on one (its threads light up). */
	onHot: (key: RecKey | null) => void
}) {
	const [armed, setArmed] = useState<RecKey | null>(null)
	const touch = useRef(false)
	useEffect(() => {
		if (!armed) return
		const off = (event: PointerEvent) => {
			if (!(event.target as Element | null)?.closest?.(`[data-z3-keep="${armed}"]`)) setArmed(null)
		}
		document.addEventListener("pointerdown", off)
		return () => document.removeEventListener("pointerdown", off)
	}, [armed])

	const box = useRef<HTMLUListElement>(null)
	// Where each one's threads leave: the middle of the strip of its foot that the next one leaves free.
	const [strip, setStrip] = useState<{ step: number; width: number } | null>(null)
	const count = titles.length
	useEffect(() => {
		const el = box.current
		if (!el) return
		const read = () => {
			const one = el.querySelector<HTMLElement>("[data-z3-keep]")
			if (!one) return
			const width = one.offsetWidth
			const step = count > 1 ? Math.min(width + 8, (el.clientWidth - width) / (count - 1)) : 0
			setStrip((was) => (was && was.step === step && was.width === width ? was : { step, width }))
		}
		read()
		const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(read)
		watch?.observe(el)
		return () => watch?.disconnect()
	}, [count])

	if (!count) return null
	return (
		<div className="z3-earlier" data-z3-earlier={count}>
			<p className="z3-earlier-title">
				<HeartIcon aria-hidden />
				Loved earlier
			</p>
			<ul
				ref={box}
				className="z3-keeps"
				aria-label="Titles you loved in earlier rolls"
				style={{ "--z3-kn": Math.max(1, count - 1), "--z3-kw": `${WIDTH[Math.min(count, WIDTH.length - 1)]}px` } as CSSProperties}
			>
				{titles.map((title, at) => {
					const id = recKey(title)
					const last = at === count - 1
					const ax = strip ? (last || strip.step >= strip.width ? strip.width / 2 : strip.step / 2) : undefined
					return (
						<li
							key={id}
							className="z3-keep"
							style={{ "--z3-p": at, zIndex: at + 1 } as CSSProperties}
							data-z3-keep={id}
							data-z3-from={id}
							data-z3-ax={ax}
							{...(armed === id ? { "data-z3-armed": "" } : {})}
							onPointerEnter={(event) => event.pointerType === "mouse" && onHot(id)}
							onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
						>
							<button
								type="button"
								className="z3-keep-one"
								aria-label={`${title.title}, loved. Take it back`}
								title={`Take back ${title.title}`}
								onPointerDown={(event) => {
									touch.current = event.pointerType === "touch"
								}}
								onFocus={() => onHot(id)}
								onBlur={() => onHot(null)}
								onClick={() => {
									const byTouch = touch.current
									touch.current = false
									if (byTouch && armed !== id) return setArmed(id)
									setArmed(null)
									onHot(null)
									onRemove(title)
								}}
							>
								<img src={tmdbImageUrl(title.poster_path, "w154")} alt="" draggable={false} />
								<span aria-hidden className="z3-keep-mark">
									<HeartIcon className="z3-keep-heart" />
									<XMarkIcon className="z3-keep-x" />
								</span>
							</button>
						</li>
					)
				})}
			</ul>
		</div>
	)
}
