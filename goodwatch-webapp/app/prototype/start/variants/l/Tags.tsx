// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant l: the spark's tags, and choosing one by hand.
// Two or three big words in their own colors, each with what kind of thing it is under it.
// - A word opens its choices in the line under the tags (the kit's useTagChoices: only what makes a real spark with
//   the tags that stay, the same kind first). The line's room is always there, so opening it moves nothing. A choice
//   becomes the spark on show, and lands like a roll.
// - The pin beside a tag's kind keeps the tag while rolling: the next rolls all have it.
// - A spark of two can take a third tag; a spark of three can drop the open one.
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, XMarkIcon } from "@heroicons/react/20/solid"
import {
	type CSSProperties,
	Fragment,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react"
import { type Spark, type SparkPart, sparkOfChoice, useTagChoices } from "~/prototype/start/kit"
import { KIND_GROUP, KIND_NAME, reducedMotion } from "./model"
import { type Roll, samePart } from "./useRoll"

/** The tag whose choices are open: its place in the spark's tags, "add" for a third tag, or none. */
export type Slot = number | "add" | null

/** A layout effect in the browser; nothing on the server (where there is no layout to read). */
const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect

const tagKey = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A pushpin, drawn for 13 px: an outline while the tag can be kept, filled once it is. */
function Pin({ on }: { on: boolean }) {
	return (
		<svg viewBox="0 0 16 16" aria-hidden>
			<path
				d="M9.9 1.7 14.3 6.1l-1.5.5-2 2 .2 3.2-1 1-3-3L3 13.9l-.9.1.1-.9 4.1-4-3-3 1-1 3.2.2 2-2z"
				fill={on ? "currentColor" : "none"}
				stroke="currentColor"
				strokeWidth="1.3"
				strokeLinejoin="round"
			/>
		</svg>
	)
}

export function Tags({
	spark,
	roll,
	turn,
	slot,
	onSlot,
	onPick,
}: {
	/** The spark on show. */
	spark: Spark
	roll: Roll
	/** 0 for the server's spark (no motion); later sparks' new tags land. */
	turn: number
	slot: Slot
	onSlot: (slot: Slot) => void
	/** A choice was made: the spark it leads to. */
	onPick: (spark: Spark) => void
}) {
	const box = useRef<HTMLDivElement>(null)
	const open = slot === "add" ? (spark.parts.length < 3 ? "add" : null) : slot !== null && spark.parts[slot] ? slot : null

	// A tag that stays while its neighbors change glides from where it stood (transform only).
	const stood = useRef<{ width: number; at: Map<string, [number, number]> }>({ width: 0, at: new Map() })
	const holdToken = roll.hold?.token
	// biome-ignore lint/correctness/useExhaustiveDependencies: read again whenever the tags or the kept one change
	useLayout(() => {
		const was = stood.current
		const at = new Map<string, [number, number]>()
		for (const el of box.current?.querySelectorAll<HTMLElement>("[data-l-tag]") ?? []) {
			const key = el.dataset.lTag ?? ""
			const rect = el.getBoundingClientRect()
			at.set(key, [rect.left, rect.top])
			const from = was.at.get(key)
			if (!from || was.width !== window.innerWidth || reducedMotion()) continue
			const dx = from[0] - rect.left
			const dy = from[1] - rect.top
			if (Math.abs(dx) > 1 || Math.abs(dy) > 1)
				el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
					duration: 380,
					easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
				})
		}
		stood.current = { width: window.innerWidth, at }
	}, [spark.id, holdToken])

	// The line closes on Escape and on a press anywhere else.
	useEffect(() => {
		if (open === null) return
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return
			onSlot(null)
			box.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus({ preventScroll: true })
		}
		const onPress = (event: PointerEvent) => {
			const target = event.target as Element | null
			if (target?.closest("[data-l-tags], [data-l-chooser]")) return
			onSlot(null)
		}
		document.addEventListener("keydown", onKey)
		document.addEventListener("pointerdown", onPress)
		return () => {
			document.removeEventListener("keydown", onKey)
			document.removeEventListener("pointerdown", onPress)
		}
	}, [open, onSlot])

	return (
		<>
			<div className="l-tags" ref={box} data-l-tags="" data-start-obstacle="">
				{spark.parts.map((part, i) => {
					const kept = !!roll.hold && samePart(roll.hold.part, part)
					const can = kept || roll.canKeep(part)
					const on = open === i
					return (
						<div
							key={tagKey(part)}
							className="l-tag"
							data-l-tag={tagKey(part)}
							style={{ "--l-tag-hue": part.hue ?? undefined, "--i": i } as CSSProperties}
							{...(turn > 0 ? { "data-land": "" } : {})}
						>
							<button
								type="button"
								className="l-tag-word"
								aria-expanded={on}
								aria-controls="l-chooser"
								title={`${part.description ? `${part.description} ` : ""}Press to change it.`}
								data-l-word={i}
								onClick={() => onSlot(on ? null : i)}
							>
								<span className="l-tag-name">{part.name}</span>
								<ChevronDownIcon aria-hidden className="l-tag-chev" />
							</button>
							<span className="l-tag-foot">
								{KIND_NAME[part.kind]}
								<button
									type="button"
									className="l-pin"
									aria-pressed={kept}
									aria-label={kept ? `${part.name} is kept while rolling. Press to let go.` : `Keep ${part.name} while rolling`}
									title={kept ? `Rolls keep ${part.name}. Press to let go.` : `Keep ${part.name}: the next rolls all have it.`}
									data-l-pin={part.key}
									{...(can ? {} : { "data-off": "", tabIndex: -1, "aria-hidden": true })}
									onClick={() => roll.toggleKeep(part)}
								>
									<Pin on={kept} />
									{kept ? "Kept" : null}
								</button>
							</span>
						</div>
					)
				})}
				{spark.parts.length < 3 && (
					<button
						type="button"
						className="l-tag-add"
						aria-expanded={open === "add"}
						aria-controls="l-chooser"
						title="Add a third tag"
						data-l-add=""
						onClick={() => onSlot(open === "add" ? null : "add")}
					>
						<PlusIcon aria-hidden />
						Add
					</button>
				)}
			</div>
			<div className="l-slot">
				{open !== null && (
					<Chooser
						key={`${spark.id}:${open}`}
						spark={spark}
						slot={open}
						tags={box}
						onPick={onPick}
						onClose={() => onSlot(null)}
					/>
				)}
			</div>
		</>
	)
}

function Chooser({
	spark,
	slot,
	tags,
	onPick,
	onClose,
}: {
	spark: Spark
	slot: number | "add"
	tags: RefObject<HTMLDivElement | null>
	onPick: (spark: Spark) => void
	onClose: () => void
}) {
	const { choices, remove, loading, failed } = useTagChoices(spark.id, slot, { limit: 30 })
	const part = slot === "add" ? null : spark.parts[slot]
	const bar = useRef<HTMLDivElement>(null)
	const line = useRef<HTMLDivElement>(null)
	const [notch, setNotch] = useState<number | null>(null)
	const [ends, setEnds] = useState({ atStart: true, atEnd: true })

	const read = useCallback(() => {
		const el = line.current
		if (!el) return
		const max = el.scrollWidth - el.clientWidth
		const atStart = el.scrollLeft <= 4
		const atEnd = el.scrollLeft >= max - 4
		setEnds((was) => (was.atStart === atStart && was.atEnd === atEnd ? was : { atStart, atEnd }))
	}, [])

	// The notch points at the open tag; the line's ends are read when its choices arrive and as it scrolls.
	const count = choices.length
	// biome-ignore lint/correctness/useExhaustiveDependencies: measured again when the choices arrive
	useLayout(() => {
		const opener = tags.current?.querySelector<HTMLElement>('[aria-expanded="true"]')
		const el = bar.current
		if (opener && el) {
			const from = opener.getBoundingClientRect()
			const to = el.getBoundingClientRect()
			setNotch(from.left + from.width / 2 - to.left)
		}
		read()
	}, [count, loading, read, tags])
	useEffect(() => {
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [read])

	const step = (dir: 1 | -1) => {
		const el = line.current
		if (!el) return
		el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: reducedMotion() ? "auto" : "smooth" })
	}

	const says = part ? `Instead of ${part.name}` : "A third tag"
	let last: SparkPart["kind"] | null = null
	return (
		<div
			ref={bar}
			id="l-chooser"
			className="l-chooser"
			role="group"
			aria-label={part ? `Change ${part.name}` : "Add a third tag"}
			data-l-chooser=""
			data-start-obstacle=""
			style={notch === null ? undefined : ({ "--l-notch": `${notch}px` } as CSSProperties)}
		>
			<button
				type="button"
				className="l-chooser-btn l-chooser-step"
				aria-label="Earlier choices"
				disabled={ends.atStart}
				{...(ends.atStart && ends.atEnd ? { "data-off": "" } : {})}
				onClick={() => step(-1)}
			>
				<ChevronLeftIcon aria-hidden />
			</button>
			<div ref={line} className="l-chooser-line" onScroll={read}>
				<span className="l-chooser-kind">{says}</span>
				{loading ? (
					Array.from({ length: 5 }, (_, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: placeholders
						<span key={i} aria-hidden className="l-choice-wait" />
					))
				) : failed ? (
					<span className="l-chooser-note">The choices didn't load. Close this and try again.</span>
				) : choices.length === 0 && !remove ? (
					<span className="l-chooser-note">
						{part ? "Nothing else goes with the other tags." : "Nothing more goes with these two."}
					</span>
				) : (
					<>
						{remove && part ? (
							<button
								type="button"
								className="l-choice l-choice-quiet"
								title={remove.label}
								data-l-remove=""
								onClick={() => onPick(sparkOfChoice(remove))}
							>
								Nothing
							</button>
						) : null}
						{choices.map((choice, i) => {
							// The first group is the tag's own kind, which the line's first words already say.
							const head = choice.part.kind !== last && (i > 0 || !part || choice.part.kind !== part.kind)
							last = choice.part.kind
							return (
								<Fragment key={choice.sparkId}>
									{head ? <span className="l-chooser-kind">{KIND_GROUP[choice.part.kind]}</span> : null}
									<button
										type="button"
										className="l-choice"
										style={{ "--l-tag-hue": choice.part.hue ?? undefined } as CSSProperties}
										title={choice.label}
										data-l-choice={choice.sparkId}
										onClick={() => onPick(sparkOfChoice(choice))}
									>
										{choice.part.name}
									</button>
								</Fragment>
							)
						})}
					</>
				)}
			</div>
			<button
				type="button"
				className="l-chooser-btn l-chooser-step"
				aria-label="More choices"
				disabled={ends.atEnd}
				{...(ends.atStart && ends.atEnd ? { "data-off": "" } : {})}
				onClick={() => step(1)}
			>
				<ChevronRightIcon aria-hidden />
			</button>
			<button type="button" className="l-chooser-btn" aria-label="Close the choices" onClick={onClose}>
				<XMarkIcon aria-hidden />
			</button>
		</div>
	)
}
