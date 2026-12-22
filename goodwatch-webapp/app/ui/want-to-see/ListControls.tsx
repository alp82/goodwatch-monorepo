// The Want to See page's controls: find by name, Movies & Shows, Mood, On my services and Sort, all as My movies has
// them. Desktop shows one line; phones the find field and one quiet line that opens the filters' sheet.
import { useNavigate } from "@remix-run/react"
import { useRef, useState } from "react"
import type { ListSort } from "~/domain/filter-state"
import { MAX_PICKS } from "~/domain/taste-picker"
import { FilterGroup, FilterSheet, FilterSummaryRow } from "~/ui/filter-bar/PhoneFilters"
import { ServicesControl, SortControl } from "~/ui/filter-bar/controls"
import type { SortOption } from "~/ui/filter-bar/labels"
import type { FilterBarCounts } from "~/ui/filter-bar/types"
import { useMyServices } from "~/ui/filter-bar/useFilterData"
import type { FilterStateBinding } from "~/ui/filter-bar/useFilterState"
import { PageTitle } from "~/ui/heading"
import { SERVICES_PATH } from "~/ui/settings/paths"
import { TitleKindControl } from "~/ui/title-kind/TitleKindControl"
import {
	MoodButton,
	MoodGrid,
	MoodPanel,
	PickedMoods,
	useRefusalHint,
} from "~/ui/watch-next/MoodPicker"
import { titleCount } from "~/ui/watch-next/labels"
import { pickName } from "~/ui/watch-next/pick-name"
import { FindInList } from "./FindInList"
import { useMoodPicker } from "./useMoodPicker"

export function ListControls({
	filters,
	counts,
	total,
	query,
	find,
	onFind,
	sort,
}: {
	filters: FilterStateBinding
	counts: FilterBarCounts | null
	/** Titles on the whole list; null until the member's own data is in. */
	total: number | null
	/** The list's results query. */
	query: string
	find: string
	onFind: (text: string) => void
	sort: { options: SortOption<ListSort>[]; value: ListSort }
}) {
	const { state } = filters
	const navigate = useNavigate()
	const mine = useMyServices()
	const moods = useMoodPicker(filters, query)
	const refusal = useRefusalHint(moods)
	const [sheet, setSheet] = useState(false)
	const line = useRef<HTMLDivElement>(null)
	const moodButton = useRef<HTMLButtonElement>(null)
	const { picks } = moods.picker

	const shown = counts?.total ?? null
	const count =
		shown === null
			? ""
			: total !== null && shown < total
				? `${shown.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`
				: titleCount(shown)
	const active = [
		...picks.map((id) => pickName(moods.picker, id)).filter(Boolean),
		...(state.onMyServices ? ["My services"] : []),
	]

	const kinds = (
		<TitleKindControl
			value={state.type}
			counts={counts?.optionCounts.type}
			onChange={(type) => filters.set({ type })}
		/>
	)
	const services = (
		<ServicesControl
			size="sm"
			on={state.onMyServices}
			hasServices={state.onMyServices || mine.ids.length > 0}
			providers={mine.providers}
			onChange={(onMyServices) => filters.set({ onMyServices })}
			onAddServices={() => navigate(SERVICES_PATH)}
			labels={{ mine: "My services" }}
		/>
	)
	const sortMenu = (
		<SortControl
			size="sm"
			align="right"
			portal
			compactOnMobile
			options={sort.options}
			value={sort.value}
			onChange={filters.setSort}
		/>
	)

	return (
		<>
			<div className="flex items-center justify-between gap-4">
				<div className="flex min-w-0 items-baseline gap-4 max-lg:sr-only">
					<PageTitle className="text-[34px] leading-tight text-white">Want to See</PageTitle>
					<span className="text-sm tabular-nums text-gray-400">{count}</span>
				</div>
				{kinds}
				<div className="lg:hidden">{sortMenu}</div>
			</div>

			<div
				ref={line}
				className="mt-4 hidden min-h-14 items-center gap-2 rounded-2xl bg-white/[0.045] py-2 pr-2 pl-4 ring-1 ring-white/10 lg:flex"
			>
				<FindInList value={find} onChange={onFind} />
				{picks.length > 0 && (
					<fieldset aria-label="Picks" className="min-w-0">
						{/* The padding is room for the picks' glow, which a scrolling row would cut. */}
						<div className="-mx-2 -my-3 flex items-center gap-1.5 overflow-x-auto px-2 py-4 [scrollbar-width:none]">
							<PickedMoods control={moods} pinned={false} />
						</div>
					</fieldset>
				)}
				<MoodButton control={moods} buttonRef={moodButton} />
				<MoodPanel control={moods} anchor={line} returnFocus={moodButton} />
				{services}
				{sortMenu}
			</div>

			<div className="lg:hidden">
				<div className="mt-3 rounded-2xl bg-white/[0.045] pl-4 ring-1 ring-white/10 focus-within:bg-white/[0.07]">
					<FindInList value={find} onChange={onFind} />
				</div>
				<FilterSummaryRow
					className="pt-1"
					active={active}
					count={count}
					open={sheet}
					onOpen={() => setSheet(true)}
				/>
				<FilterSheet
					open={sheet}
					setOpen={setSheet}
					canClear={active.length > 0}
					onClear={() =>
						filters.set({
							moods: [],
							themes: [],
							styles: [],
							tasteGroups: [],
							onMyServices: false,
						})
					}
					show={shown ? `Show ${titleCount(shown)}` : "Done"}
				>
					<FilterGroup title="Where to watch">
						<div className="flex px-4 pb-2">{services}</div>
					</FilterGroup>
					<FilterGroup
						title={refusal ? <span className="text-amber-300">{refusal}</span> : "Mood"}
						end={
							<span className="text-sm tabular-nums text-gray-400">
								{picks.length} of {MAX_PICKS}
							</span>
						}
					>
						<div className="px-4">
							<MoodGrid control={moods} dense />
						</div>
					</FilterGroup>
				</FilterSheet>
			</div>
			<output aria-live="polite" className="sr-only">
				{refusal}
			</output>
		</>
	)
}
