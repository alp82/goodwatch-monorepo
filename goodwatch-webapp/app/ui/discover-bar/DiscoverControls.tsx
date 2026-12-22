import type { SearchTrigger } from "~/domain/search-attribution"
// Discover's controls above the grid, one page in two modes. Both show the title row: the page heading (screen readers
// only on phones) and the count (FilterMix) at the left, the Easy | Advanced switch (ModeSwitch) at the right; then
// the search field with Ready to watch, and one line with how the search was read and Sort. Advanced (mode=advanced)
// slides the filter bar in under the field, as its lower half, adds For you beside Sort, and opens the panel from the
// bar (desktop) or the sheet (phones). Only the Easy | Advanced switch changes the mode. The page owns the data: it
// binds the filter state (useFilterState) and the bar's state (useDiscoverBar, whose `counts` go into its results
// request), runs the search, and passes the results' counts in.
//
// Keyboard: "/" goes to the search field from anywhere outside a text field. On desktop, Escape or a press outside the
// bar and the panel closes it; Escape in Find clears Find first. Closing returns focus to the bar's segment for the tab
// that was open, except after a press outside, which keeps focus where it landed. The phone sheet returns focus to the
// control that opened it, and closing phone Find returns it to the magnifier.
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid"
import { useSearchParams } from "@remix-run/react"
import { AnimatePresence, MotionConfig, motion } from "framer-motion"
import {
	type ReactNode,
	type RefObject,
	useCallback,
	useEffect,
	useId,
	useRef,
	useState,
} from "react"
import type { SearchScope } from "~/domain/discover-search"
import type { ReadingChip } from "~/server/combined-search/reading-retrieval.server"
import type { TitleCard } from "~/server/title-cards.server"
import type { MoodKey } from "~/domain/moods"
import type { FilterBarCounts, ForYouControl } from "~/ui/filter-bar/types"
import type { FilterStateBinding } from "~/ui/filter-bar/useFilterState"
import type { TitleKey } from "~/utils/title-key"
import { DiscoverBar, PhoneDiscoverBar, SearchButton, SearchInput } from "./DiscoverBar"
import { DiscoverPanel, DiscoverSheet, type PanelTab, SubTabSlot } from "./DiscoverPanel"
import { FilterMix, type OwnRow, type ReadRow } from "./FilterMix"
import { PanelFooter } from "./PanelFooter"
import { ReadingLine } from "./ReadingLine"
import type { BarChip } from "./chips"
import {
	type FindControls,
	FindField,
	type FindKeys,
	FindOpenButton,
	FindOverlay,
} from "./find/FindField"
import { DescribeField } from "./DescribeField"
import { ModeSwitch } from "./ModeSwitch"
import {
	ForYouSwitch,
	ReadySwitch,
	type SortChoice,
	SortInPill,
	isReady,
	readyTo,
} from "./OrderControls"
import { type DiscoverMode, useDiscoverMode } from "./mode"
import { shownSubTab } from "./panel-state"
import { FindComboboxProvider, SearchComboboxProvider } from "./search/combobox"
import {
	MAIN_TABS,
	type MainTab,
	type SubTabId,
	clearAll,
	subTabBadge,
	subTabsOf,
	tabOfSubTab,
	titlesAndPeople,
} from "./tabs"
import { type BarData, useBarData } from "./useBarData"
import {
	type DiscoverBarState,
	useClearAll,
	useDesktop,
	useOutsideClose,
	useSlashKey,
} from "./useDiscoverBar"

/** What the page knows beyond the filter state: where its search looks, what it ranked and shows, whose it is. */
export interface DiscoverPageContext {
	/** The page is one of the member's lists, not the catalog. */
	list?: boolean
	notInterested?: { show: boolean; set: (on: boolean) => void }
	/** Where a search's On my services looks: the viewer's country and saved services. */
	scope: SearchScope
	/** The running search's ranked list, once it ranks; null while browsing. */
	ranked: readonly TitleKey[] | null
	searchSet?: string
	/** With read preferences: the original reading's pool (server/discover-search-set.server.ts). */
	originalSet?: string
	/** With originalSet: the keys of the two pools that are one title. */
	identitySet?: string
	/** The grid's first titles. */
	cards: readonly TitleCard[]
	/** False while the counts are still the previous answer's, or the search hasn't ranked yet. */
	countsFresh: boolean
	/** A guest's progress, sent with POST requests; null for a member. */
	guest: {
		interactions: unknown[]
		country?: string | null
		services?: string | null
	} | null
}

/** What a sub-tab's content gets from the panel. */
export interface SubTabView {
	phone: boolean
	filters: FilterStateBinding
	/** What the title filter counted; null while the first answer is on its way. */
	counts: FilterBarCounts | null
	/** Names, services, the tab context (ladder, viewer country) and chips the bar already holds. */
	data: BarData
	member: boolean
	/** The running search, or null. */
	query: string | null
	page: DiscoverPageContext
	/** The bar's search text as typed (not yet run). */
	text: string
	setText: (text: string) => void
	/** Runs the search and closes the panel. */
	runSearch: (text: string) => void
	open: (tab: MainTab, sub?: SubTabId) => void
	close: () => void
	/** The page's For you switch, for You's Order block; without it the block shows only Best match first. */
	forYou?: ForYouControl
}

export interface DiscoverControlsProps {
	bar: DiscoverBarState
	filters: FilterStateBinding
	/** What the title filter counted; null while the first answer is on its way. */
	counts: FilterBarCounts | null
	member: boolean
	/** The running search, or null. */
	query: string | null
	/** How the search read the query. */
	reading?: ReadingChip[]
	/** Runs a search; empty text clears it. */
	onSearch: (text: string, trigger?: SearchTrigger) => void
	onClearSearch: () => void
	sort: SortChoice
	page: DiscoverPageContext
	/** The page's For you switch, for You's Order block. */
	forYou?: ForYouControl
	/** A sub-tab's content; an empty area of its final height until its step fills it. */
	renderSubTab?: (id: SubTabId, view: SubTabView) => ReactNode
	/** Find's results in place of the content, while Find has text. */
	renderFind?: (text: string, view: SubTabView, controls: FindControls) => ReactNode
	/** The page's title; the count sits at its right. */
	heading?: ReactNode
	className?: string
	/**
	 * While searching, the read strip (ui/discover/search-reading) in place of the reading line: what the search read,
	 * with the bar's own chips.
	 */
	readStrip?: (bar: {
		chips: readonly BarChip[]
		onRemove: (chip: BarChip) => void
		onOpen?: (chip: BarChip) => void
	}) => ReactNode
	/** While searching: the Matches popout's read parts, which chips keep rows of their own, and the read filters' rows. */
	matchesRead?: (counts: ReadonlyMap<string, number>, own: OwnRow[]) => ReactNode
	keepChip?: (chip: BarChip) => boolean
	readRows?: ReadRow[]
	/** The words as typed, for the search field; `query` otherwise. */
	typedQuery?: string | null
	/** For the search field: a search is running, and the words its typing pause will send (ui/discover/search-pending.ts). */
	searchPending?: boolean
	onUnsentWords?: (words: string | null) => void
	/** A list page's own field in place of the search field. The filter bar then always shows. */
	field?: (inputRef: RefObject<HTMLInputElement>) => ReactNode
	/** At the title row's end in place of Easy | Advanced. */
	headingEnd?: ReactNode
}

export function DiscoverControls(props: DiscoverControlsProps) {
	return (
		<SearchComboboxProvider>
			<FindComboboxProvider>
				<DiscoverControlsContent {...props} />
			</FindComboboxProvider>
		</SearchComboboxProvider>
	)
}

function DiscoverControlsContent({
	bar,
	filters: bound,
	counts,
	member,
	query,
	reading,
	onSearch,
	onClearSearch,
	sort,
	page,
	forYou,
	renderSubTab,
	renderFind,
	heading,
	className = "",
	readStrip,
	matchesRead,
	keepChip,
	readRows,
	typedQuery,
	searchPending,
	onUnsentWords,
	field: listField,
	headingEnd,
}: DiscoverControlsProps) {
	// All chip actions use the same binding, including the count popover's temporary off/on switches.
	const inclusion = page.notInterested
	const state = inclusion?.show ? { ...bound.state, showNotInterested: true } : bound.state
	const filters: FilterStateBinding = inclusion
		? {
				...bound,
				state,
				update(change) {
					const next = change(state)
					if (Boolean(next.showNotInterested) !== inclusion.show)
						inclusion.set(Boolean(next.showNotInterested))
					bound.update(change)
				},
			}
		: bound
	const data = useBarData({ filters, counts, member, query })
	const desktop = useDesktop()
	const panelId = useId()
	const { panel } = bar
	const open = panel.open
	const searching = Boolean(query?.trim())

	// The text of the field that finds titles and people; it starts empty each time the panel opens.
	const [params] = useSearchParams()
	const asked = typedQuery ?? params.get("asked") ?? query ?? ""
	const [text, setText] = useState("")
	const field = useRef<HTMLInputElement>(null)
	const sheetField = useRef<HTMLInputElement>(null)
	const barRef = useRef<HTMLDivElement>(null)
	const panelRef = useRef<HTMLDivElement>(null)
	const openTab = useCallback(
		(tab: MainTab, sub?: SubTabId) => {
			if (!open) setText("")
			bar.open(tab, sub)
		},
		[open, bar.open],
	)
	// Desktop: once the panel has closed, focus goes back to the bar's segment for the tab that was open.
	const [refocus, setRefocus] = useState<MainTab | null>(null)
	const close = useCallback(() => {
		if (open) setRefocus(open)
		bar.close()
	}, [open, bar.close])
	useEffect(() => {
		if (!refocus || open) return
		setRefocus(null)
		if (!desktop) return
		barRef.current
			?.querySelector<HTMLElement>(`[data-tab="${refocus}"] button`)
			?.focus({ preventScroll: true })
	}, [refocus, open, desktop])
	const runSearch = (value: string, trigger: SearchTrigger = "selection") => {
		const trimmed = value.trim()
		if (trimmed) onSearch(trimmed, trigger)
		close()
	}
	// Clear all, the Filters list's Clear, the field's clear button and emptying the field: the search and its filters
	// go (On my services and Not seen yet stay), so no filter left from an earlier search narrows the next one.
	const clearAllNow = useClearAll({
		query: asked || query,
		clearSearch: onClearSearch,
		clearFilters: () => filters.update(clearAll),
	})
	const openChip = (chip: BarChip) => chip.opens && openTab(tabOfSubTab(chip.opens), chip.opens)
	const { mode, setMode } = useDiscoverMode()
	const advanced = mode === "advanced" || Boolean(listField)
	const changeMode = (next: DiscoverMode) => {
		if (next === "easy") bar.close()
		setMode(next)
	}

	// "/" goes to the search field.
	const describeField = useRef<HTMLInputElement>(null)
	useSlashKey(() => describeField.current?.focus({ preventScroll: true }))
	const finding = panel.find.trim() !== ""
	useEffect(() => {
		if (open !== "search" || finding) return
		if (desktop) field.current?.focus({ preventScroll: true })
	}, [open, desktop])
	useOutsideClose(
		desktop && open !== null,
		(how) => (how === "escape" ? close() : bar.close()),
		panelRef,
		barRef,
	)

	// The phone sheet keeps showing its last tab while it closes.
	const [lastTab, setLastTab] = useState<MainTab>("search")
	useEffect(() => {
		if (open) setLastTab(open)
	}, [open])
	const tab = open ?? lastTab
	const subTabs = subTabsOf(tab, state, data.context)
	const active = shownSubTab(panel, tab, state, data.context)
	const badges = Object.fromEntries(
		subTabs.map((sub) => [sub.id, subTabBadge(sub.id, state, data.context)]),
	) as Partial<Record<SubTabId, number>>

	const view = (phone: boolean): SubTabView => ({
		phone,
		filters,
		counts,
		data,
		member,
		query,
		page,
		text,
		setText,
		runSearch,
		open: openTab,
		close,
		forYou,
	})
	// Find's results take the field's arrow keys and Enter; a handoff ends Find in the sub-tab it opens.
	const findKeys = useRef<FindKeys | null>(null)
	const findControls: FindControls = {
		keys: findKeys,
		openSub: (id) => {
			bar.pickSub(id)
			setPhoneFind(false)
		},
	}
	const panelTab = (phone: boolean): PanelTab => ({
		tab,
		dir: panel.dir,
		subTabs,
		active,
		badges,
		onPickSub: bar.pickSub,
		finding,
		content: finding
			? (renderFind?.(panel.find, view(phone), findControls) ?? null)
			: (renderSubTab?.(active, view(phone)) ?? <SubTabSlot id={active} phone={phone} />),
	})
	const footer = (phone: boolean) => (
		<PanelFooter
			counts={counts}
			searching={searching}
			chips={data.chips}
			clearCount={data.clearCount}
			onChange={filters.update}
			onClearAll={clearAllNow}
			onShow={close}
			phone={phone}
		/>
	)
	const readyOn = isReady(state, member)
	const setReady = (on: boolean) => filters.update(readyTo(on, member))
	const removeChip = (chip: BarChip) => (chip.remove ? filters.update(chip.remove) : clearAllNow())
	const values = {
		...data.values,
		search: titlesAndPeople(data.values.search, data.chips, desktop),
	}
	const providers = { mine: data.myProviders, country: data.countryProviders }
	const typed = text.trim()
	// Typing or focusing the bar's field on another tab moves to Search, Titles.
	const toSearch = () => {
		if (open !== "search") openTab("search", "titles")
	}

	// Phones: Find opens over the sub-tabs; Cancel or Escape on an empty field closes Find, not the sheet.
	const [phoneFind, setPhoneFind] = useState(false)
	useEffect(() => {
		if (!open) setPhoneFind(false)
	}, [open])
	const findButton = useRef<HTMLButtonElement>(null)
	const phoneFindField = useRef<HTMLInputElement>(null)
	// Focuses the field each time Find opens, also while the field from the last time is still leaving.
	useEffect(() => {
		if (phoneFind) phoneFindField.current?.focus({ preventScroll: true })
	}, [phoneFind])
	const endPhoneFind = () => {
		bar.setFind("")
		setPhoneFind(false)
		findButton.current?.focus({ preventScroll: true })
	}

	return (
		<MotionConfig reducedMotion="user">
			{heading && (
				<div className="flex items-center justify-between gap-4">
					<div className="flex min-w-0 items-center gap-8">
						{/* Phones: the nav bar already names the page, so the title is only for screen readers. */}
						<div className="max-lg:sr-only">{heading}</div>
						<FilterMix
							counts={counts}
							searching={searching}
							state={state}
							chips={data.chips}
							update={filters.update}
							phone={!desktop}
							readSection={matchesRead}
							onClearAll={clearAllNow}
							keepChip={keepChip}
							readRows={readRows}
						/>
					</div>
					{headingEnd ?? <ModeSwitch mode={mode} onChange={changeMode} large={desktop} />}
				</div>
			)}
			<div className={className}>
				{listField ? (
					<div className="flex items-stretch rounded-t-[22px] bg-white/[0.045] pl-4 shadow-[inset_0_1px_0_rgba(255,255,255,.05)] ring-1 ring-white/10 transition focus-within:bg-white/[0.07] lg:rounded-t-[32px] lg:pl-8">
						{listField(describeField)}
						<span className="hidden w-px shrink-0 self-stretch bg-white/10 lg:block" aria-hidden />
						<div className="hidden items-center pr-3 pl-1.5 lg:flex">
							<ReadySwitch on={readyOn} onChange={setReady} member={member} field />
						</div>
					</div>
				) : (
					<DescribeField
						typed={asked}
						searchParams={params}
						onSearch={onSearch}
						onClear={clearAllNow}
						flatBottom={advanced}
						ready={<ReadySwitch on={readyOn} onChange={setReady} member={member} field />}
						inputRef={describeField}
						pending={searchPending}
						onUnsent={onUnsentWords}
					/>
				)}
				<AnimatePresence initial={false}>
					{advanced && (
						<motion.div
							key="filters"
							initial={{ height: 0, opacity: 0, overflow: "hidden" }}
							animate={{
								height: "auto",
								opacity: 1,
								transitionEnd: { overflow: "visible" },
							}}
							exit={{ height: 0, opacity: 0, overflow: "hidden" }}
							transition={{ duration: 0.32, ease: [0.2, 0.7, 0.2, 1] }}
						>
							<div className="hidden lg:block">
								<div className="relative">
									<DiscoverBar
										values={values}
										active={desktop ? open : null}
										onPick={(next) => (next === open ? close() : openTab(next))}
										providers={providers}
										barRef={barRef}
										panelId={panelId}
										search={
											desktop && open ? (
												<div className="flex items-center gap-2">
													<SearchInput
														value={text}
														onChange={(value) => {
															setText(value)
															toSearch()
														}}
														onFocus={toSearch}
														onEnter={() => runSearch(text, "enter")}
														onEscape={close}
														inputRef={field}
													/>
													<SearchButton
														onClick={() => runSearch(text, "search_button")}
														empty={!typed}
													/>
												</div>
											) : undefined
										}
									/>
									<AnimatePresence>
										{desktop && open !== null && (
											<DiscoverPanel
												key="panel"
												id={panelId}
												tab={panelTab(false)}
												panelRef={panelRef}
												find={
													<FindField
														value={panel.find}
														onChange={bar.setFind}
														onEmptyEscape={close}
														keys={findKeys}
													/>
												}
												footer={footer(false)}
											/>
										)}
									</AnimatePresence>
								</div>
							</div>
							<div className="lg:hidden">
								<PhoneDiscoverBar values={values} onPick={openTab} providers={providers} />
								{!desktop && (
									<DiscoverSheet
										open={open !== null}
										tab={panelTab(true)}
										badges={
											Object.fromEntries(MAIN_TABS.map((t) => [t, data.values[t].badge])) as Record<
												MainTab,
												number
											>
										}
										onPickTab={openTab}
										onClose={close}
										find={
											<FindOpenButton onClick={() => setPhoneFind(true)} buttonRef={findButton} />
										}
										findOverlay={
											<FindOverlay shown={phoneFind || panel.find !== ""} onCancel={endPhoneFind}>
												<FindField
													value={panel.find}
													onChange={bar.setFind}
													onEmptyEscape={endPhoneFind}
													inputRef={phoneFindField}
													keys={findKeys}
												/>
											</FindOverlay>
										}
										top={
											tab === "search" &&
											!finding && (
												<div className="mb-5 flex h-14 items-center gap-2.5 rounded-[14px] bg-white/[0.07] pr-2 pl-4 shadow-[inset_0_0_0_1.5px_rgba(251,191,36,0.6)]">
													<MagnifyingGlassIcon
														className="h-5 w-5 shrink-0 text-gray-300"
														aria-hidden
													/>
													<SearchInput
														value={text}
														onChange={setText}
														onEnter={() => runSearch(text, "enter")}
														inputRef={sheetField}
														size="md"
													/>
													<SearchButton
														onClick={() => runSearch(text, "search_button")}
														empty={!typed}
														small
													/>
												</div>
											)
										}
										footer={footer(true)}
									/>
								)}
							</div>
						</motion.div>
					)}
				</AnimatePresence>
				<div className="mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 lg:flex-nowrap lg:gap-x-5">
					<div className="flex h-10 items-center rounded-full ring-1 ring-white/10 lg:hidden">
						<ReadySwitch on={readyOn} onChange={setReady} member={member} />
					</div>
					<div className="order-last flex min-w-0 basis-full lg:order-none lg:flex-1 lg:basis-auto">
						{readStrip ? (
							readStrip({
								chips: data.chips,
								onRemove: removeChip,
								onOpen: advanced ? openChip : undefined,
							})
						) : (
							<ReadingLine
								state={state}
								chips={data.chips}
								reading={reading}
								member={member}
								onOpen={advanced ? openChip : undefined}
								onRemove={removeChip}
								onType={listField ? undefined : (type) => filters.set({ type })}
								onMood={(mood) => filters.set({ moods: [mood as MoodKey] })}
							/>
						)}
					</div>
					<div className="flex h-10 shrink-0 items-center rounded-full ring-1 ring-white/10">
						{forYou && (
							<ForYouSwitch
								forYou={forYou}
								locked={!member}
								onLocked={() => openTab("you", "taste")}
								shown={advanced}
							/>
						)}
						<SortInPill sort={sort} />
					</div>
				</div>
			</div>
		</MotionConfig>
	)
}
