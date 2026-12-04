// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n: a reel's list.
// Everything a reel can show with the other reels as they are (the kit's tag choices: only what makes a real spark),
// grouped by what kind of tag it is, for people who would rather pick from a list than turn the reel. On a wide
// screen it is a menu under the reel; on a phone a sheet from the bottom. A spark of three can lose the reel here.
// It is drawn in a portal: the stage is a size container, which would hold a fixed sheet inside itself.
import { CheckIcon, MinusCircleIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, Fragment, useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
	type Spark,
	type SparkPart,
	type TagChoice,
	type TagPart,
	sparkOfChoice,
	useTagChoices,
} from "~/prototype/start/kit"
import { KIND_GROUP, LIST_STOPS, partKey } from "./model"

export function Chooser({
	spark,
	slot,
	part,
	anchor,
	onPick,
	onDrop,
	onClose,
}: {
	/** The spark on show. */
	spark: Spark
	/** The tag's place in the spark's tags, or "add" for a third tag. */
	slot: number | "add"
	/** The tag the reel shows now; null when adding. */
	part: SparkPart | null
	/** The reel (or the add button) the list belongs to: the menu opens under it, and focus returns to it. */
	anchor: () => HTMLElement | null
	onPick: (spark: Spark, part: TagPart) => void
	/** Takes the reel away (a spark of three). */
	onDrop: (spark: Spark) => void
	onClose: () => void
}) {
	const { choices, remove, loading, failed } = useTagChoices(spark.id, slot, { limit: LIST_STOPS })
	const box = useRef<HTMLDivElement>(null)
	const [at, setAt] = useState<{ x: number; y: number } | null>(null)
	const latest = useRef({ anchor, onClose })
	latest.current = { anchor, onClose }

	// Where the menu opens on a wide screen: under its reel, inside the page's width.
	useLayoutEffect(() => {
		const place = () => {
			const el = latest.current.anchor()
			if (!el) return
			const rect = el.getBoundingClientRect()
			const half = Math.min(404, window.innerWidth - 24) / 2
			const page = document.documentElement.clientWidth
			setAt({
				x: Math.min(page - 12 - half, Math.max(12 + half, rect.left + rect.width / 2)) + window.scrollX,
				y: rect.bottom + window.scrollY + 10,
			})
		}
		place()
		window.addEventListener("resize", place)
		return () => window.removeEventListener("resize", place)
	}, [])

	// It takes the focus, closes on Escape and on a press anywhere else, and hands the focus back.
	const placed = at !== null
	useEffect(() => {
		if (placed) box.current?.focus({ preventScroll: true })
	}, [placed])
	useEffect(() => {
		const opener = latest.current.anchor()
		const back = () =>
			(opener?.querySelector<HTMLElement>("[data-n-win]") ?? opener)?.focus({ preventScroll: true })
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return
			event.preventDefault()
			latest.current.onClose()
			back()
		}
		const onPress = (event: PointerEvent) => {
			const target = event.target as Element | null
			if (target?.closest("[data-n-chooser]") || (opener && target && opener.contains(target))) return
			latest.current.onClose()
		}
		document.addEventListener("keydown", onKey)
		document.addEventListener("pointerdown", onPress)
		return () => {
			document.removeEventListener("keydown", onKey)
			document.removeEventListener("pointerdown", onPress)
		}
	}, [])

	if (typeof document === "undefined" || !at) return null

	const groups: { kind: SparkPart["kind"]; choices: TagChoice[] }[] = []
	for (const choice of choices) {
		const last = groups[groups.length - 1]
		if (last?.kind === choice.part.kind) last.choices.push(choice)
		else groups.push({ kind: choice.part.kind, choices: [choice] })
	}
	const hue = (value: string | null) => ({ "--n-stop-hue": value ?? undefined }) as CSSProperties

	return createPortal(
		<>
			<div className="n-sheet-back" aria-hidden onPointerDown={onClose} />
			<div
				ref={box}
				className="n-chooser"
				role="dialog"
				aria-label={part ? `Instead of ${part.name}` : "Add a third tag"}
				tabIndex={-1}
				data-n-chooser=""
				style={{ "--n-x": `${at.x}px`, "--n-y": `${at.y}px` } as CSSProperties}
			>
				<div className="n-chooser-head">
					<p className="n-chooser-title" style={hue(part?.hue ?? null)}>
						{part ? (
							<>
								Instead of <b>{part.name}</b>
							</>
						) : (
							"Add a third tag"
						)}
					</p>
					<button type="button" className="n-chooser-close" aria-label="Close the list" onClick={onClose}>
						<XMarkIcon aria-hidden />
					</button>
				</div>
				<div className="n-chooser-body">
					{loading ? (
						<div className="n-chooser-list" aria-hidden style={{ paddingTop: 10 }}>
							{Array.from({ length: 8 }, (_, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: placeholders
								<span key={i} className="n-pick-wait" />
							))}
						</div>
					) : failed ? (
						<p className="n-chooser-note">The list didn't load. Close it and try again.</p>
					) : groups.length === 0 ? (
						<p className="n-chooser-note">
							{part
								? `Nothing else goes with the other ${spark.parts.length > 2 ? "tags" : "tag"}. Turn another reel first.`
								: "Nothing more goes with these two."}
						</p>
					) : (
						groups.map((group, g) => (
							<Fragment key={group.kind}>
								<p className="n-chooser-kind">{KIND_GROUP[group.kind]}</p>
								<ul className="n-chooser-list">
									{/* The tag on show leads its own kind: marked, so the list says where the reel stands. */}
									{g === 0 && part && part.kind === group.kind ? (
										<li>
											<span className="n-pick" aria-current="true" style={hue(part.hue)}>
												<i aria-hidden />
												{part.name}
												<CheckIcon aria-hidden />
											</span>
										</li>
									) : null}
									{group.choices.map((choice) => (
										<li key={choice.sparkId}>
											<button
												type="button"
												className="n-pick"
												style={hue(choice.part.hue)}
												title={choice.label}
												data-n-pick={partKey(choice.part)}
												onClick={() => onPick(sparkOfChoice(choice), choice.part)}
											>
												<i aria-hidden />
												{choice.part.name}
											</button>
										</li>
									))}
								</ul>
							</Fragment>
						))
					)}
					{!loading && remove && part ? (
						<button
							type="button"
							className="n-pick n-pick-quiet"
							title={remove.label}
							data-n-remove=""
							onClick={() => onDrop(sparkOfChoice(remove))}
						>
							<MinusCircleIcon aria-hidden />
							Take {part.name} away
						</button>
					) : null}
				</div>
			</div>
		</>,
		document.body,
	)
}
