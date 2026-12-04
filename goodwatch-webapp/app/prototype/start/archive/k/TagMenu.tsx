// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant k: what a tag can become.
// Pressing a tag of the title card opens its choices (the kit's useTagChoices: only tags that make a real spark with
// the ones that stay), as hued words grouped by kind. Under them: "Keep while rolling" (the next rolls all have this
// tag), and for a spark of three, "Remove". The ghost tag's menu adds a third.
// - Where a mouse is: a small popover under the tag, on the site's menu surface (ui/filter-bar/motion MENU), in a
//   portal (the stage clips), placed in the page so it scrolls with the tag.
// - On a phone: the site's bottom sheet (ui/filter-bar/SnapSheet), with the same words at a thumb's size.
import { XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
	type Spark,
	type SparkPart,
	type SparkPartKind,
	type TagChoice,
	type UseTagChoices,
	sparkOfChoice,
	useTagChoices,
} from "~/prototype/start/kit"
import { SnapSheet } from "~/ui/filter-bar/SnapSheet"
import { Knob, MENU } from "~/ui/filter-bar/motion"
import { KIND_GROUP, KIND_NAME, PHONE_MEDIA } from "./model"
import type { Roll } from "./useRoll"
import { samePart } from "./useRoll"

/** The tag whose choices are open: its place in `spark.parts` (or "add" for a third), and the button it hangs from. */
export type OpenTag = { slot: number | "add"; anchor: HTMLElement }

const SHEET_SNAPS = [0.62, 0.92]
const NO_PEEK = () => {}
const MENU_WIDTH = 372

type Group = { kind: SparkPartKind; choices: TagChoice[] }

function groupsOf(choices: readonly TagChoice[]): Group[] {
	const groups: Group[] = []
	for (const choice of choices) {
		const group = groups.find((g) => g.kind === choice.part.kind)
		if (group) group.choices.push(choice)
		else groups.push({ kind: choice.part.kind, choices: [choice] })
	}
	return groups
}

const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

/** What the menu shows; kept while it closes, so the sheet slides away with its words. */
type View = {
	spark: Spark
	slot: number | "add"
	part: SparkPart | null
	choices: UseTagChoices
}

function Words({
	view,
	sheet,
	onPick,
	onPeek,
}: {
	view: View
	sheet: boolean
	onPick: (spark: Spark, focus: string | null) => void
	onPeek: (label: string | null) => void
}) {
	const { spark, part, choices } = view
	const groups = useMemo(() => groupsOf(choices.choices), [choices.choices])
	const others = spark.parts.filter((p) => p !== part).map((p) => p.name)
	return (
		<div className="k-menu-body" {...(sheet ? { "data-sheet": "" } : {})}>
			{choices.loading ? (
				<div className="k-menu-wait" aria-hidden>
					<i />
					<i />
					<i />
				</div>
			) : choices.failed ? (
				<p className="k-menu-none">Couldn't load these. Close and try again.</p>
			) : groups.length === 0 ? (
				<p className="k-menu-none">
					{part
						? `Nothing else goes with ${joinNames(others)} yet.`
						: `Nothing more goes with ${joinNames(others)} yet.`}
				</p>
			) : (
				groups.map((group) => (
					<section key={group.kind} className="k-menu-group">
						<h3 className="k-menu-kind">{KIND_GROUP[group.kind]}</h3>
						<div className="k-menu-words">
							{group.choices.map((choice) => (
								<button
									key={choice.sparkId}
									type="button"
									className="k-choice"
									style={{ "--k-tag-hue": choice.part.hue ?? undefined } as CSSProperties}
									title={choice.label}
									data-k-choice={choice.sparkId}
									onClick={() => onPick(sparkOfChoice(choice), `${choice.part.kind}:${choice.part.key}`)}
									onPointerEnter={() => onPeek(choice.label)}
									onPointerLeave={() => onPeek(null)}
									// Only a keyboard's focus says what the word makes (the first word takes the focus on opening).
									onFocus={(event) => event.currentTarget.matches(":focus-visible") && onPeek(choice.label)}
									onBlur={() => onPeek(null)}
								>
									{choice.part.name}
								</button>
							))}
						</div>
					</section>
				))
			)}
		</div>
	)
}

/** Under the words: keep this tag for the next rolls, and (a spark of three) take it away. */
function Foot({
	view,
	roll,
	sheet,
	onPick,
}: {
	view: View
	roll: Roll
	sheet: boolean
	onPick: (spark: Spark, focus: string | null) => void
}) {
	const { part, choices } = view
	if (!part) return null
	const kept = !!roll.hold && samePart(roll.hold.part, part)
	const can = kept || roll.canKeep(part)
	const remove = choices.remove
	return (
		<div className="k-menu-foot" {...(sheet ? { "data-sheet": "" } : {})}>
			<button
				type="button"
				// biome-ignore lint/a11y/useSemanticElements: the site's switch look (Knob) on a button
				role="switch"
				aria-checked={kept}
				className="k-keep"
				disabled={!can}
				data-k-keep={part.key}
				title={
					can ? `The next rolls all have ${part.name}.` : roll.ready ? `No other roll has ${part.name}.` : undefined
				}
				onClick={() => roll.toggleKeep(part)}
			>
				<Knob on={kept} />
				<span>Keep while rolling</span>
			</button>
			{remove && (
				<button
					type="button"
					className="k-remove"
					data-k-remove
					title={remove.label}
					onClick={() => onPick(sparkOfChoice(remove), null)}
				>
					<XMarkIcon aria-hidden />
					Remove
				</button>
			)}
		</div>
	)
}

function Head({ view, peek }: { view: View; peek: string | null }) {
	const { part } = view
	return (
		<div className="k-menu-head">
			{peek ? (
				<p className="k-menu-peek">{peek}</p>
			) : part ? (
				<p className="k-menu-title">
					Swap{" "}
					<b style={{ "--k-tag-hue": part.hue ?? undefined } as CSSProperties}>{part.name}</b>
					<span>{KIND_NAME[part.kind]}</span>
				</p>
			) : (
				<p className="k-menu-title">Add a third</p>
			)}
		</div>
	)
}

type Box = { left: number; top: number; width: number; maxHeight: number; arrow: number }

/** Where the popover hangs: under the tag, centered on it, inside the window. In the page's own coordinates. */
function boxOf(anchor: HTMLElement): Box {
	const rect = anchor.getBoundingClientRect()
	const page = document.documentElement.clientWidth
	const width = Math.min(MENU_WIDTH, page - 24)
	const mid = rect.left + rect.width / 2
	const left = Math.max(12, Math.min(mid - width / 2, page - width - 12))
	const below = window.innerHeight - rect.bottom - 26
	return {
		left: left + window.scrollX,
		top: rect.bottom + 10 + window.scrollY,
		width,
		maxHeight: Math.max(260, Math.min(470, below)),
		arrow: Math.max(22, Math.min(mid - left, width - 22)),
	}
}

export function TagMenu({
	spark,
	open,
	roll,
	onPick,
	onClose,
}: {
	spark: Spark | null
	open: OpenTag | null
	roll: Roll
	/** A choice: the spark it makes, and the tag to hand the focus to once it has landed. */
	onPick: (spark: Spark, focus: string | null) => void
	/** `refocus`: the menu was left by the keyboard, and the tag takes the focus back. */
	onClose: (refocus: boolean) => void
}) {
	const choices = useTagChoices(open && spark ? spark.id : null, open?.slot ?? null, { limit: 30 })
	const live: View | null =
		open && spark
			? {
					spark,
					slot: open.slot,
					part: open.slot === "add" ? null : (spark.parts[open.slot] ?? null),
					choices,
				}
			: null
	const last = useRef<View | null>(live)
	if (live) last.current = live
	const view = live ?? last.current

	// A sheet on a phone, a popover elsewhere: decided when a tag opens.
	const [phone, setPhone] = useState(false)
	const [box, setBox] = useState<Box | null>(null)
	const [peek, setPeek] = useState<string | null>(null)
	const [snap, setSnap] = useState(0)
	const anchor = open?.anchor ?? null
	useLayoutEffect(() => {
		setPeek(null)
		setSnap(0)
		if (!anchor) {
			setBox(null)
			return
		}
		const narrow = window.matchMedia(PHONE_MEDIA).matches
		setPhone(narrow)
		if (narrow) {
			setBox(null)
			return
		}
		const place = () => setBox(boxOf(anchor))
		place()
		window.addEventListener("resize", place)
		return () => window.removeEventListener("resize", place)
	}, [anchor])

	// The popover: a press outside closes it, Escape hands the focus back to the tag, and its first word takes the
	// focus once the words are there.
	const menu = useRef<HTMLDivElement>(null)
	const close = useRef(onClose)
	close.current = onClose
	const popover = !!anchor && !phone && !!box
	useEffect(() => {
		if (!popover) return
		const down = (event: PointerEvent) => {
			const target = event.target as HTMLElement
			if (menu.current?.contains(target) || target.closest("[data-k-slot]")) return
			close.current(false)
		}
		const key = (event: globalThis.KeyboardEvent) => {
			if (event.key !== "Escape") return
			event.stopPropagation()
			close.current(true)
		}
		document.addEventListener("pointerdown", down)
		document.addEventListener("keydown", key, true)
		return () => {
			document.removeEventListener("pointerdown", down)
			document.removeEventListener("keydown", key, true)
		}
	}, [popover])
	const ready = popover && !choices.loading
	useEffect(() => {
		if (!ready) return
		const frame = requestAnimationFrame(() => {
			if (menu.current?.contains(document.activeElement)) return
			const first =
				menu.current?.querySelector<HTMLElement>("[data-k-choice]") ??
				menu.current?.querySelector<HTMLElement>("button:not(:disabled)")
			first?.focus({ preventScroll: true })
		})
		return () => cancelAnimationFrame(frame)
	}, [ready])

	// The arrow keys walk the words (and never reach the prototype's switcher).
	const onKeys = (event: KeyboardEvent<HTMLDivElement>) => {
		const step =
			event.key === "ArrowRight" || event.key === "ArrowDown"
				? 1
				: event.key === "ArrowLeft" || event.key === "ArrowUp"
					? -1
					: 0
		if (!step) return
		event.preventDefault()
		const words = [...(menu.current?.querySelectorAll<HTMLElement>("[data-k-choice]") ?? [])]
		if (!words.length) return
		const from = words.indexOf(document.activeElement as HTMLElement)
		words[(from + step + words.length) % words.length]?.focus()
	}

	if (typeof document === "undefined" || !view) return null
	const label = view.part ? `Change ${view.part.name}` : "Add a third tag"
	return createPortal(
		<>
			{popover && box && (
				<div
					ref={menu}
					// biome-ignore lint/a11y/useSemanticElements: a non-modal popover under the tag
					role="dialog"
					aria-label={label}
					className={`k-menu ${MENU}`}
					data-k-menu=""
					style={
						{
							left: box.left,
							top: box.top,
							width: box.width,
							maxHeight: box.maxHeight,
							"--k-arrow": `${box.arrow}px`,
						} as CSSProperties
					}
					onKeyDown={onKeys}
					onBlur={(event) => {
						const to = event.relatedTarget as HTMLElement | null
						if (to && !event.currentTarget.contains(to) && !to.closest("[data-k-slot]")) onClose(false)
					}}
				>
					<i aria-hidden className="k-menu-arrow" />
					<Head view={view} peek={peek} />
					<Words view={view} sheet={false} onPick={onPick} onPeek={setPeek} />
					<Foot view={view} roll={roll} sheet={false} onPick={onPick} />
				</div>
			)}
			<SnapSheet
				index={open && phone ? snap : -1}
				onIndex={(index) => {
					if (index < 0) onClose(false)
					else setSnap(index)
				}}
				label={label}
				snaps={SHEET_SNAPS}
				header={phone ? <Head view={view} peek={null} /> : undefined}
				footer={phone ? <Foot view={view} roll={roll} sheet onPick={onPick} /> : undefined}
			>
				{phone && <Words view={view} sheet onPick={onPick} onPeek={NO_PEEK} />}
			</SnapSheet>
		</>,
		document.body,
	)
}
