// A roll's tag menu: pressing a tag opens what it can become. A search field, a tab for the first view ("Top": what
// goes best with the tags that stay, tropes among them) and one per kind of tag (genres last), six rows of hued words
// (up to 18 a tab, three to a row), the roll a word makes on the line under them, and "Keep while rolling" /
// "Remove".
// - Where a mouse is: a popover under the tag on the site's menu surface, in a portal, placed in the page so it
//   scrolls with the tag. Nothing scrolls except the trope list (two to a row) and a long search.
// - On a phone: the site's bottom sheet (ui/filter-bar/SnapSheet), the same parts at a thumb's size; the search field
//   doesn't take the focus by itself (no keyboard until asked).
// The page loads this file on the first press of a tag (TagMenuLoader.tsx).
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
import {
	MENU_TAB_MOST,
	type Roll,
	type RollTag,
	type TagChoice,
	rollOfChoice,
} from "~/domain/start-roll/roll"
import { tabItems } from "~/domain/start-roll/tag-menu"
import { SnapSheet } from "~/ui/filter-bar/SnapSheet"
import { Knob, MENU } from "~/ui/filter-bar/motion"
import "./tag-menu.css"
import {
	MENU_TAB_NAME,
	type MenuTab,
	type TagChoices,
	choicesOfTab,
	useTagChoices,
} from "./useTagChoices"

export type TagMenuProps = {
	/** The roll on show. */
	roll: Roll
	/** The tag to change: its place in the roll's tags, or "add" for a third tag (a roll of two). */
	slot: number | "add"
	/** The tag's button: the popover hangs from it, and it takes the focus back. */
	anchorRef: RefObject<HTMLElement | null>
	open: boolean
	/** Asked to close: a press outside, Escape, the sheet dragged away, and after a choice. */
	onClose: () => void
	/**
	 * A word was chosen: the choice, and the roll it makes (without its titles yet). `byKey`: chosen with Enter, so the
	 * focus belongs on the new tag (the old tag's button is usually gone by then).
	 */
	onChoose: (choice: TagChoice, roll: Roll, byKey: boolean) => void
	/** "Keep while rolling" for this tag. */
	kept: boolean
	/** False when no other roll has this tag: the switch is shown, inert. */
	canKeep: boolean
	onToggleKeep: () => void
	/** "Remove" (a roll of three whose other two tags are a roll): the roll that stays. */
	onRemove: (roll: Roll) => void
}

const WIDTH = 432
const SHEET_SNAPS = [0.64, 0.93]
/** Where the sheet takes over from the popover. */
const PHONE = "(max-width: 767.98px)"
/** The popover's height before it is measured, with and without its foot, in px. */
const HEIGHT = { withFoot: 348, plain: 304 }

const joinNames = (names: readonly string[]) =>
	names.length < 2
		? names.join("")
		: `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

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
	tag: RollTag | null
	others: string[]
	choices: TagChoices
	q: string
	tab: MenuTab
	items: TagChoice[]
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
	onPick: (choice: TagChoice) => void
	onPeek: (label: string | null) => void
}) {
	const { choices, q, tab, items, tag, others } = model
	const rows = !!q
	return (
		<div className="tag-menu-body" {...(sheet ? { "data-sheet": "" } : {})}>
			{choices.loading ? (
				<div className="tag-menu-wait" aria-hidden>
					{Array.from({ length: 12 }, (_, i) => (
						// oxlint-disable-next-line react/no-array-index-key -- twelve identical placeholders
						<i key={i} />
					))}
				</div>
			) : choices.failed ? (
				<p className="tag-menu-none">Couldn't load these. Close and try again.</p>
			) : items.length === 0 ? (
				<p className="tag-menu-none">
					{q
						? choices.searching
							? "Looking…"
							: `Nothing like "${q.trim()}" goes with ${joinNames(others)}.`
						: tag
							? `Nothing else goes with ${joinNames(others)} yet.`
							: `Nothing more goes with ${joinNames(others)} yet.`}
				</p>
			) : (
				<>
					<div
						className="tag-menu-grid"
						// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the ARIA combobox pattern: a grid of options driven from the search field
						role="listbox"
						id={`${uid}-list`}
						aria-label={q ? "Matching tags" : MENU_TAB_NAME[tab]}
						style={{ "--tag-menu-cols": model.cols } as CSSProperties}
						{...(rows ? { "data-rows": "" } : {})}
					>
						{items.map((choice, i) => (
							<button
								key={choice.rollId}
								type="button"
								// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an option of the listbox above, styled as a button
								role="option"
								id={`${uid}-${i}`}
								aria-selected={i === active}
								className="tag-menu-word"
								style={{ "--tag-menu-hue": choice.tag.hue ?? undefined } as CSSProperties}
								title={rows ? (choice.about ?? choice.label) : choice.label}
								{...(i === active ? { "data-active": "" } : {})}
								onClick={() => onPick(choice)}
								onPointerEnter={() => onPeek(choice.label)}
								onPointerLeave={() => onPeek(null)}
							>
								<b>{choice.tag.name}</b>
								{rows || tab === "best" ? <small>{MENU_TAB_NAME[choice.tag.kind]}</small> : null}
								{rows && choice.about ? <em>{choice.about}</em> : null}
							</button>
						))}
					</div>
					{model.more > 0 ? (
						<p className="tag-menu-more">Many more tropes: search for one.</p>
					) : null}
				</>
			)}
		</div>
	)
}

export function TagMenu({
	roll,
	slot,
	anchorRef,
	open,
	onClose,
	onChoose,
	kept,
	canKeep,
	onToggleKeep,
	onRemove,
}: TagMenuProps) {
	const uid = useId()
	const [q, setQ] = useState("")
	const [tab, setTab] = useState<MenuTab>("best")
	const [active, setActive] = useState(-1)
	const [peek, setPeek] = useState<string | null>(null)
	const [phone, setPhone] = useState(false)
	const [box, setBox] = useState<Box | null>(null)
	const [snap, setSnap] = useState(0)
	const choices = useTagChoices(open ? roll.id : null, open ? slot : null, q)
	const tag = slot === "add" ? null : (roll.tags[slot] ?? null)

	const tabs: MenuTab[] = useMemo(() => ["best", ...(choices.data?.kinds ?? [])], [choices.data])
	const shownTab = tabs.includes(tab) ? tab : "best"
	const model: Model = useMemo(() => {
		const all = q.trim() ? (choices.results ?? []) : choicesOfTab(choices.data, shownTab)
		// A tab lists its best MENU_TAB_MOST; the rest are a search away (the tropes say so: there are hundreds).
		const cut = !q.trim() && shownTab !== "best" && all.length > MENU_TAB_MOST
		return {
			tag,
			others: roll.tags.filter((other) => other !== tag).map((other) => other.name),
			choices,
			q: q.trim() ? q : "",
			tab: shownTab,
			items: cut ? tabItems(all) : all,
			more: cut && shownTab === "trope" ? all.length - MENU_TAB_MOST : 0,
			cols: q.trim() ? 1 : shownTab === "best" || shownTab === "trope" ? 2 : 3,
		}
	}, [choices, q, shownTab, tag, roll.tags])
	// What shows stays while the sheet slides away.
	const last = useRef(model)
	if (open) last.current = model
	const view = open ? model : last.current

	// Opening: a fresh search and the first view; a sheet on a phone, a popover elsewhere.
	const menu = useRef<HTMLDivElement>(null)
	const input = useRef<HTMLInputElement>(null)
	const firstTab = useRef<HTMLButtonElement>(null)
	const remove = choices.data?.remove ?? null
	const hasFoot = !!tag
	// Another tag (or roll) opening starts over: `roll.id` and `slot` are what is open.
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
		const narrow = window.matchMedia(PHONE).matches
		setPhone(narrow)
		if (narrow) {
			setBox(null)
			return
		}
		const anchor = anchorRef.current
		if (!anchor) return
		const place = () =>
			setBox(
				boxOf(anchor, menu.current?.offsetHeight ?? (hasFoot ? HEIGHT.withFoot : HEIGHT.plain)),
			)
		place()
		window.addEventListener("resize", place)
		return () => window.removeEventListener("resize", place)
	}, [open, roll.id, slot, anchorRef, hasFoot])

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

	const pick = (choice: TagChoice, byKey = false) => {
		onChoose(choice, rollOfChoice(choice), byKey)
		onClose()
		if (byKey) refocus()
	}
	const goTab = (next: MenuTab) => {
		setQ("")
		setTab(next)
		setActive(-1)
		menu.current?.querySelector(".tag-menu-body")?.scrollTo({ top: 0 })
	}

	// Arrows walk the words from the search field; with no word marked and nothing typed, left and right change the
	// tab. Enter chooses the marked word, or a search's first.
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

	const label = tag ? `Change ${tag.name}` : "Add a third tag"
	const others = joinNames(view.others)
	// A roll holds one genre, era, place, theme and style: on such a tab a choice may also take the place of the
	// roll's tag of that kind.
	const firstChoice =
		view.tab !== "best" && view.tab !== "mood" && view.tab !== "trope" ? view.items[0] : undefined
	const replaced = firstChoice
		? roll.tags.filter(
				(old) => !firstChoice.tags.some((next) => next.kind === old.kind && next.key === old.key),
			)
		: []
	const marked = active >= 0 ? view.items[active]?.label : null
	const peekLine =
		peek ??
		marked ??
		(view.q
			? choices.searching
				? "Looking through every trope…"
				: `Tags that go with ${others}`
			: view.tab === "best"
				? `Good with ${others}`
				: replaced.some((old) => old !== tag)
					? `${MENU_TAB_NAME[view.tab]}s in place of ${joinNames(replaced.map((old) => old.name))}`
					: `${MENU_TAB_NAME[view.tab]}s that go with ${others}`)

	const search = (sheet: boolean) => (
		<label className="tag-menu-search">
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
				role="combobox"
				aria-expanded
				aria-controls={`${uid}-list`}
				aria-autocomplete="list"
				aria-activedescendant={active >= 0 ? `${uid}-${active}` : undefined}
				aria-label={tag ? `Search a tag to swap ${tag.name} for` : "Search a tag to add"}
				placeholder={
					tag ? `Swap ${tag.name}: any mood, trope, genre…` : "Add a tag: any mood, trope, genre…"
				}
				onChange={(event) => {
					setQ(event.target.value)
					setActive(-1)
				}}
				onFocus={() => sheet && setSnap(SHEET_SNAPS.length - 1)}
			/>
			{choices.searching && q.trim() ? <i className="tag-menu-search-busy" aria-hidden /> : null}
			{q ? (
				<button
					type="button"
					className="tag-menu-search-clear"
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
		<div className="tag-menu-tabs" role="tablist" aria-label="Kinds of tags">
			{tabs.map((id, i) => (
				<button
					key={id}
					ref={sheet && i === 0 ? firstTab : undefined}
					type="button"
					role="tab"
					aria-selected={!view.q && view.tab === id}
					className="tag-menu-tab"
					onClick={() => goTab(id)}
				>
					{MENU_TAB_NAME[id]}
				</button>
			))}
		</div>
	)
	const foot = (sheet: boolean) =>
		tag ? (
			<div className="tag-menu-foot" {...(sheet ? { "data-sheet": "" } : {})}>
				<button
					type="button"
					role="switch"
					aria-checked={kept}
					className="tag-menu-keep"
					disabled={!kept && !canKeep}
					title={
						kept || canKeep
							? `The next rolls all have ${tag.name}.`
							: `No other roll has ${tag.name}.`
					}
					onClick={onToggleKeep}
				>
					<Knob on={kept} />
					<span>Keep while rolling</span>
				</button>
				{remove ? (
					<button
						type="button"
						className="tag-menu-remove"
						title={remove.label}
						onPointerEnter={() => setPeek(remove.label)}
						onPointerLeave={() => setPeek(null)}
						onClick={() => {
							onRemove(rollOfChoice(remove))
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
				// oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the popover's keys arrive from the search field and the tabs inside it
				<div
					ref={menu}
					// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a non-modal popover under the tag; a <dialog> would trap the page
					role="dialog"
					aria-label={label}
					className={`tag-menu ${MENU}`}
					{...(box.above ? { "data-above": "" } : {})}
					style={
						{
							left: box.left,
							top: box.top,
							width: box.width,
							"--tag-menu-arrow": `${box.arrow}px`,
						} as CSSProperties
					}
					onKeyDown={onKeys}
				>
					<i aria-hidden className="tag-menu-arrow" />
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
					<p className="tag-menu-peek" {...(peek || marked ? { "data-on": "" } : {})}>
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
						<div className="tag-menu-sheet-head">
							{search(true)}
							{tabRow(true)}
						</div>
					) : undefined
				}
				footer={phone ? foot(true) : undefined}
			>
				{phone ? (
					<Words
						model={view}
						sheet
						uid={uid}
						active={-1}
						onPick={(choice) => pick(choice)}
						onPeek={() => {}}
					/>
				) : null}
			</SnapSheet>
		</>,
		document.body,
	)
}
