// PROTOTYPE (start page, round 4) - throwaway, never merge. The kit's one tag picker (README.md, "Round 4").
// Pressing a spark's tag opens it: a search field, a tab for the first view ("Top": what goes best with the tags that
// stay, tropes among them) and one per kind of tag (Mood, Trope, Genre, Era, Place, Theme, Style), six rows of hued
// words, the spark a word makes on the line under them, and "Keep while rolling" / "Remove".
// - Where a mouse is: a popover under the tag on the site's menu surface (ui/filter-bar/motion MENU), in a portal,
//   placed in the page so it scrolls with the tag. About 345 px tall; nothing scrolls except the trope list and a
//   long search.
// - On a phone: the site's bottom sheet (ui/filter-bar/SnapSheet), the same parts at a thumb's size; the search field
//   doesn't take the focus by itself (no keyboard until asked).
// Only choices that make a real spark with the tags that stay are ever shown (useTagPicker).
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/20/solid"
import {
	type CSSProperties,
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import { createPortal } from "react-dom"
import { SnapSheet } from "~/ui/filter-bar/SnapSheet"
import { Knob, MENU } from "~/ui/filter-bar/motion"
import "./tag-picker.css"
import { type PickerChoice, type Spark, type SparkPart, sparkOfChoice } from "./types"
import { PICKER_TAB_NAME, type PickerTab, type UseTagPicker, choicesOfTab, useTagPicker } from "./useTagPicker"

export type TagPickerProps = {
	/** The spark on show. */
	spark: Spark
	/** The tag to change: its place in `spark.parts`, or "add" for a third tag (a spark of two). */
	slot: number | "add"
	/** The tag's button: the popover hangs from it, and it takes the focus back. */
	anchorRef: RefObject<HTMLElement | null>
	open: boolean
	/** Asked to close: a press outside, Escape, the sheet dragged away, and after a choice. */
	onClose: () => void
	/**
	 * A word was chosen: the choice, and the spark it makes (no titles yet: `useSparkResults(spark.id, …)`). `byKey`:
	 * chosen with Enter, so the focus belongs on the new tag (the old tag's button is usually gone by then: when
	 * `anchorRef.current` is still in the page the picker focuses it, otherwise focus the new tag yourself).
	 */
	onChoose: (choice: PickerChoice, spark: Spark, byKey: boolean) => void
	/** "Keep while rolling" for this tag. Without `onToggleKeep` the switch isn't shown. */
	kept?: boolean
	/** False when no other roll has this tag: the switch is shown, inert. */
	canKeep?: boolean
	onToggleKeep?: () => void
	/** "Remove" (a spark of three whose other two tags are a spark): the spark that stays. Without it, no button. */
	onRemove?: (spark: Spark) => void
	/** Where phones start (the sheet instead of the popover). */
	phoneMedia?: string
}

const WIDTH = 432
const SHEET_SNAPS = [0.64, 0.93]
/** The trope tab lists this many (the best first); the rest are a search away. */
const TROPES_SHOWN = 36
const PHONE = "(max-width: 767.98px)"

const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

type Box = { left: number; top: number; width: number; arrow: number; above: boolean }

/** Under the tag, centered on it, inside the window; above it when there is no room below. Page coordinates. */
function boxOf(anchor: HTMLElement, height: number): Box {
	const rect = anchor.getBoundingClientRect()
	const page = document.documentElement.clientWidth
	const width = Math.min(WIDTH, page - 24)
	const mid = rect.left + rect.width / 2
	const left = Math.max(12, Math.min(mid - width / 2, page - width - 12))
	const below = window.innerHeight - rect.bottom - 16
	// Above only when the whole popover fits between the site's header and the tag; else below (the page scrolls).
	const above = below < height + 10 && rect.top - 76 >= height + 10
	return {
		left: left + window.scrollX,
		top: (above ? rect.top - 10 - height : rect.bottom + 10) + window.scrollY,
		width,
		arrow: Math.max(22, Math.min(mid - left, width - 22)),
		above,
	}
}

type Model = {
	part: SparkPart | null
	others: string[]
	picker: UseTagPicker
	q: string
	tab: PickerTab
	items: PickerChoice[]
	/** Tropes the tab leaves to the search. */
	more: number
	cols: number
}

function Words({
	model,
	sheet,
	uid,
	active,
	onPick,
	onPeek,
}: {
	model: Model
	sheet: boolean
	uid: string
	active: number
	onPick: (choice: PickerChoice) => void
	onPeek: (label: string | null) => void
}) {
	const { picker, q, tab, items, part, others } = model
	const rows = !!q
	return (
		<div className="sk-body" data-sk-body="" {...(sheet ? { "data-sheet": "" } : {})}>
			{picker.loading ? (
				<div className="sk-wait" aria-hidden>
					{Array.from({ length: 12 }, (_, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: twelve identical placeholders
						<i key={i} />
					))}
				</div>
			) : picker.failed ? (
				<p className="sk-none">Couldn't load these. Close and try again.</p>
			) : items.length === 0 ? (
				<p className="sk-none">
					{q
						? picker.searching
							? "Looking…"
							: `Nothing like "${q.trim()}" goes with ${joinNames(others)}.`
						: part
							? `Nothing else goes with ${joinNames(others)} yet.`
							: `Nothing more goes with ${joinNames(others)} yet.`}
				</p>
			) : (
				<>
					{/* biome-ignore lint/a11y/useSemanticElements: a grid of options driven from the search field */}
					<div
						className="sk-grid"
						role="listbox"
						id={`${uid}-list`}
						aria-label={q ? "Matching tags" : PICKER_TAB_NAME[tab]}
						style={{ "--sk-cols": model.cols } as CSSProperties}
						{...(rows ? { "data-rows": "" } : {})}
					>
						{items.map((choice, i) => (
							<button
								key={choice.sparkId}
								type="button"
								// biome-ignore lint/a11y/useSemanticElements: see the listbox above
								role="option"
								id={`${uid}-${i}`}
								aria-selected={i === active}
								className="sk-word"
								style={{ "--sk-hue": choice.part.hue ?? undefined } as CSSProperties}
								title={rows ? (choice.about ?? choice.label) : choice.label}
								data-sk-choice={choice.sparkId}
								data-sk-kind={choice.part.kind}
								{...(i === active ? { "data-active": "" } : {})}
								onClick={() => onPick(choice)}
								onPointerEnter={() => onPeek(choice.label)}
								onPointerLeave={() => onPeek(null)}
							>
								<b>{choice.part.name}</b>
								{rows || tab === "best" ? <small>{PICKER_TAB_NAME[choice.part.kind]}</small> : null}
								{rows && choice.about ? <em>{choice.about}</em> : null}
							</button>
						))}
					</div>
					{model.more > 0 ? <p className="sk-more">Many more tropes: search for one.</p> : null}
				</>
			)}
		</div>
	)
}

export function TagPicker({
	spark,
	slot,
	anchorRef,
	open,
	onClose,
	onChoose,
	kept = false,
	canKeep = true,
	onToggleKeep,
	onRemove,
	phoneMedia = PHONE,
}: TagPickerProps) {
	const uid = useId()
	// Nothing on the server or in the first client render: the portal starts after hydration.
	const [mounted, setMounted] = useState(false)
	useEffect(() => setMounted(true), [])
	const [q, setQ] = useState("")
	const [tab, setTab] = useState<PickerTab>("best")
	const [active, setActive] = useState(-1)
	const [peek, setPeek] = useState<string | null>(null)
	const [phone, setPhone] = useState(false)
	const [box, setBox] = useState<Box | null>(null)
	const [snap, setSnap] = useState(0)
	const picker = useTagPicker(open ? spark.id : null, open ? slot : null, q)
	const part = slot === "add" ? null : (spark.parts[slot] ?? null)

	const tabs: PickerTab[] = useMemo(() => ["best", ...(picker.data?.kinds ?? [])], [picker.data])
	const shownTab = tabs.includes(tab) ? tab : "best"
	const model: Model = useMemo(() => {
		const all = q.trim() ? (picker.results ?? []) : choicesOfTab(picker.data, shownTab)
		const cut = !q.trim() && shownTab === "trope" && all.length > TROPES_SHOWN
		return {
			part,
			others: spark.parts.filter((p) => p !== part).map((p) => p.name),
			picker,
			q: q.trim() ? q : "",
			tab: shownTab,
			items: cut ? all.slice(0, TROPES_SHOWN) : all,
			more: cut ? all.length - TROPES_SHOWN : 0,
			cols: q.trim() ? 1 : shownTab === "best" || shownTab === "trope" ? 2 : 3,
		}
	}, [picker, q, shownTab, part, spark.parts])
	// What shows stays while the sheet slides away.
	const last = useRef(model)
	if (open) last.current = model
	const view = open ? model : last.current

	// Opening: a fresh search and the first view; a sheet on a phone, a popover elsewhere.
	const menu = useRef<HTMLDivElement>(null)
	const input = useRef<HTMLInputElement>(null)
	const firstTab = useRef<HTMLButtonElement>(null)
	const hasFoot = !!part && (!!onToggleKeep || !!(onRemove && picker.data?.remove))
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset when another tag (or spark) opens
	useLayoutEffect(() => {
		if (!open) {
			setBox(null)
			return
		}
		setQ("")
		setTab("best")
		setActive(-1)
		setPeek(null)
		setSnap(0)
		const narrow = window.matchMedia(phoneMedia).matches
		setPhone(narrow)
		if (narrow) {
			setBox(null)
			return
		}
		const anchor = anchorRef.current
		if (!anchor) return
		const place = () => setBox(boxOf(anchor, menu.current?.offsetHeight ?? (hasFoot ? 348 : 304)))
		place()
		window.addEventListener("resize", place)
		return () => window.removeEventListener("resize", place)
	}, [open, spark.id, slot, phoneMedia, anchorRef, hasFoot])

	const popover = open && !phone && !!box
	const close = useRef(onClose)
	close.current = onClose
	const text = useRef(q)
	text.current = q
	const refocus = () =>
		requestAnimationFrame(() => {
			if (anchorRef.current?.isConnected) anchorRef.current.focus({ preventScroll: true })
		})
	useEffect(() => {
		if (!popover) return
		input.current?.focus({ preventScroll: true })
		const down = (event: PointerEvent) => {
			const target = event.target as Node
			if (menu.current?.contains(target) || anchorRef.current?.contains(target)) return
			close.current()
		}
		// Escape empties the search first, then closes and hands the focus back to the tag.
		const key = (event: globalThis.KeyboardEvent) => {
			if (event.key !== "Escape") return
			event.stopPropagation()
			event.preventDefault()
			if (text.current) {
				setQ("")
				setActive(-1)
				input.current?.focus({ preventScroll: true })
				return
			}
			close.current()
			requestAnimationFrame(() => anchorRef.current?.focus({ preventScroll: true }))
		}
		document.addEventListener("pointerdown", down)
		document.addEventListener("keydown", key, true)
		return () => {
			document.removeEventListener("pointerdown", down)
			document.removeEventListener("keydown", key, true)
		}
	}, [popover, anchorRef])

	// The word the keys are on stays in sight.
	useEffect(() => {
		if (active < 0 || !popover) return
		document.getElementById(`${uid}-${active}`)?.scrollIntoView({ block: "nearest" })
	}, [active, popover, uid])

	const pick = (choice: PickerChoice, byKey = false) => {
		onChoose(choice, sparkOfChoice(choice), byKey)
		onClose()
		if (byKey) refocus()
	}
	const goTab = (next: PickerTab) => {
		setQ("")
		setTab(next)
		setActive(-1)
		menu.current?.querySelector("[data-sk-body]")?.scrollTo({ top: 0 })
	}

	// Arrows walk the words from the search field (and never reach the prototype's switcher); with no word marked and
	// nothing typed, left and right change the tab. Enter chooses the marked word, or a search's first.
	const onKeys = (event: KeyboardEvent<HTMLDivElement>) => {
		const count = view.items.length
		const cols = view.cols
		const typing = event.target === input.current
		const key = event.key
		if (key === "ArrowDown" || key === "ArrowUp") {
			event.preventDefault()
			if (!count) return
			setActive((at) =>
				key === "ArrowDown"
					? at < 0
						? 0
						: at + cols < count
							? at + cols
							: at
					: at - cols < 0
						? -1
						: at - cols,
			)
			if (!typing) input.current?.focus({ preventScroll: true })
			return
		}
		if (key === "ArrowRight" || key === "ArrowLeft") {
			const step = key === "ArrowRight" ? 1 : -1
			if (active >= 0) {
				event.preventDefault()
				setActive((at) => Math.max(0, Math.min(count - 1, at + step)))
			} else if (!q) {
				event.preventDefault()
				const at = tabs.indexOf(view.tab)
				goTab(tabs[(at + step + tabs.length) % tabs.length])
			}
			return
		}
		if (key === "Enter" && typing) {
			event.preventDefault()
			const choice = view.items[active >= 0 ? active : q.trim() ? 0 : -1]
			if (choice) pick(choice, true)
		}
	}

	if (!mounted) return null
	const label = part ? `Change ${part.name}` : "Add a third tag"
	const others = joinNames(view.others)
	const marked = active >= 0 ? view.items[active]?.label : null
	const peekLine =
		peek ??
		marked ??
		(view.q
			? picker.searching
				? "Looking through every trope…"
				: `Tags that go with ${others}`
			: view.tab === "best"
				? `Good with ${others}`
				: `${PICKER_TAB_NAME[view.tab]}s that go with ${others}`)

	const search = (sheet: boolean) => (
		<label className="sk-search">
			<MagnifyingGlassIcon aria-hidden />
			<input
				ref={sheet ? undefined : input}
				type="search"
				value={q}
				maxLength={60}
				autoComplete="off"
				autoCorrect="off"
				spellCheck={false}
				enterKeyHint="search"
				// biome-ignore lint/a11y/useSemanticElements: the search field drives the list of options under it
				role="combobox"
				aria-expanded
				aria-controls={`${uid}-list`}
				aria-autocomplete="list"
				aria-activedescendant={active >= 0 ? `${uid}-${active}` : undefined}
				aria-label={part ? `Search a tag to swap ${part.name} for` : "Search a tag to add"}
				placeholder={part ? `Swap ${part.name}: any mood, trope, genre…` : "Add a tag: any mood, trope, genre…"}
				data-sk-search=""
				onChange={(event) => {
					setQ(event.target.value)
					setActive(-1)
				}}
				onFocus={() => sheet && setSnap(SHEET_SNAPS.length - 1)}
			/>
			{picker.searching && q.trim() ? <i className="sk-search-busy" aria-hidden /> : null}
			{q ? (
				<button
					type="button"
					className="sk-search-clear"
					aria-label="Clear the search"
					onClick={() => {
						setQ("")
						setActive(-1)
						if (!sheet) input.current?.focus({ preventScroll: true })
					}}
				>
					<XMarkIcon aria-hidden />
				</button>
			) : null}
		</label>
	)
	const tabRow = (sheet: boolean) => (
		<div className="sk-tabs" role="tablist" aria-label="Kinds of tags">
			{tabs.map((id, i) => (
				<button
					key={id}
					ref={sheet && i === 0 ? firstTab : undefined}
					type="button"
					role="tab"
					aria-selected={!view.q && view.tab === id}
					className="sk-tab"
					data-sk-tab={id}
					onClick={() => goTab(id)}
				>
					{PICKER_TAB_NAME[id]}
				</button>
			))}
		</div>
	)
	const remove = picker.data?.remove ?? null
	const foot = (sheet: boolean) =>
		hasFoot && part ? (
			<div className="sk-foot" {...(sheet ? { "data-sheet": "" } : {})}>
				{onToggleKeep ? (
					<button
						type="button"
						// biome-ignore lint/a11y/useSemanticElements: the site's switch look (Knob) on a button
						role="switch"
						aria-checked={kept}
						className="sk-keep"
						disabled={!kept && !canKeep}
						data-sk-keep={part.key}
						title={kept || canKeep ? `The next rolls all have ${part.name}.` : `No other roll has ${part.name}.`}
						onClick={onToggleKeep}
					>
						<Knob on={kept} />
						<span>Keep while rolling</span>
					</button>
				) : null}
				{remove && onRemove ? (
					<button
						type="button"
						className="sk-remove"
						data-sk-remove=""
						title={remove.label}
						onPointerEnter={() => setPeek(remove.label)}
						onPointerLeave={() => setPeek(null)}
						onClick={() => {
							onRemove(sparkOfChoice(remove))
							onClose()
						}}
					>
						<XMarkIcon aria-hidden />
						Remove
					</button>
				) : null}
			</div>
		) : null

	return createPortal(
		<>
			{popover && box ? (
				<div
					ref={menu}
					// biome-ignore lint/a11y/useSemanticElements: a non-modal popover under the tag
					role="dialog"
					aria-label={label}
					className={`sk-pick ${MENU}`}
					data-sk-picker=""
					{...(box.above ? { "data-above": "" } : {})}
					style={{ left: box.left, top: box.top, width: box.width, "--sk-arrow": `${box.arrow}px` } as CSSProperties}
					onKeyDown={onKeys}
				>
					<i aria-hidden className="sk-pick-arrow" />
					{search(false)}
					{tabRow(false)}
					<Words
						model={view}
						sheet={false}
						uid={uid}
						active={active}
						onPick={(choice) => pick(choice)}
						onPeek={setPeek}
					/>
					<p className="sk-peek" data-sk-peek="" {...(peek || marked ? { "data-on": "" } : {})}>
						{peekLine}
					</p>
					{foot(false)}
				</div>
			) : null}
			<SnapSheet
				index={open && phone ? snap : -1}
				onIndex={(index) => {
					if (index < 0) onClose()
					else setSnap(index)
				}}
				label={label}
				snaps={SHEET_SNAPS}
				initialFocus={firstTab}
				header={
					phone ? (
						<div className="sk-sheet-head" data-sk-picker="sheet">
							{search(true)}
							{tabRow(true)}
						</div>
					) : undefined
				}
				footer={phone ? foot(true) : undefined}
			>
				{phone ? (
					<Words model={view} sheet uid={uid} active={-1} onPick={(choice) => pick(choice)} onPeek={() => {}} />
				) : null}
			</SnapSheet>
		</>,
		document.body,
	)
}
