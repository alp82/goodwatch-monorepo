import { useSearchParams } from "@remix-run/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	type FilterDefaults,
	type FilterName,
	type FilterState,
	type ListSort,
	type SortKey,
	resolveFilterChange,
	clearSecondaryFilters,
	dropFilter,
	filterQuery,
	filterStateFromParams,
	filterStateToParams,
	listSortFromParams,
	listStateFromParams,
	secondaryFilterCount,
	sortFromParams,
} from "~/domain/filter-state"
import { filterChangeState } from "~/ui/search/search-attribution"

export interface FilterStateBinding {
	state: FilterState
	sort: ListSort
	defaults: FilterDefaults
	searching: boolean
	/** The sort an address without `sort` names. */
	plainSort: SortKey
	/** How many of the Filters sheet's filters are active. */
	secondaryCount: number
	/** The filter and sort parameters alone, for fetching counts and results. */
	query: string
	update: (change: (state: FilterState) => FilterState) => void
	set: (patch: Partial<FilterState>) => void
	/**
	 * `also` changes other URL parameters in the same step (For you's `foryou`): two URL writes in one tick would lose
	 * the first.
	 */
	setSort: (sort: ListSort, also?: (params: URLSearchParams) => void) => void
	/** A one-tap recovery: the group back at its widest. */
	drop: (name: FilterName) => void
	clearSecondary: () => void
}

/**
 * The filter bar's state, bound to the URL (`services`, `unseen`, `type`, `moods`, `genres`, `score`, `match`, `released`,
 * `similar`, `people`, `sort`, and the legacy filters). Defaults are omitted from the URL; other parameters (`q`,
 * `foryou`) are kept. A change shows at once: the hook holds it until the URL catches up, so a toggle doesn't wait
 * for the navigation. URL changes replace the history entry and keep the scroll position.
 *
 * The route that uses it should skip revalidating its loader when only these parameters change, since the counts and
 * results come from the results endpoint, not the loader.
 */
export function useFilterState({
	defaults,
	member,
	searching = false,
	listed = false,
}: {
	defaults: FilterDefaults
	member: boolean
	searching?: boolean
	/** The page shows one of the member's lists: its few filters, with its own order as the default sort. */
	listed?: boolean
}): FilterStateBinding {
	const [params, setParams] = useSearchParams()
	const urlKey = params.toString()
	// Read at write time, so the setters stay the same across URL changes.
	const latestParams = useRef(params)
	latestParams.current = params
	const { onMyServices, notSeenYet } = defaults

	// Parsed again only when the URL or the defaults change.
	const fromUrl = useMemo(() => {
		const query = new URLSearchParams(urlKey)
		return {
			state: listed
				? listStateFromParams(query, { onMyServices, notSeenYet })
				: filterStateFromParams(query, { onMyServices, notSeenYet }, member),
			sort: listed ? listSortFromParams(query) : sortFromParams(query, searching),
		}
	}, [urlKey, onMyServices, notSeenYet, member, searching, listed])

	const plainSort = searching || listed ? "relevance" : "popular"

	// The change the URL hasn't caught up with yet. Any URL change (ours arriving, or back and forward) ends it.
	const [pending, setPending] = useState<typeof fromUrl | null>(null)
	const latest = useRef(fromUrl)
	useEffect(() => {
		setPending(null)
	}, [urlKey])
	const current = pending ?? fromUrl
	latest.current = current

	const write = useCallback(
		(next: { state: FilterState; sort: ListSort }, also?: (params: URLSearchParams) => void) => {
			latest.current = next
			setPending(next)
			setParams(
				(previous) => {
					const out = filterStateToParams(next.state, defaults, new URLSearchParams(previous))
					if (next.sort === plainSort) out.delete("sort")
					else out.set("sort", next.sort)
					// A new filter starts the list from its first page.
					out.delete("page")
					also?.(out)
					return out
				},
				// The person changed a filter: a search it starts is a "filter_change" (search-attribution.ts).
				{ replace: true, preventScrollReset: true, state: filterChangeState(latestParams.current) },
			)
		},
		[setParams, defaults, plainSort],
	)

	const update = useCallback(
		(change: (state: FilterState) => FilterState) =>
			write({
				...latest.current,
				state: resolveFilterChange(latest.current.state, change(latest.current.state)),
			}),
		[write],
	)

	return {
		state: current.state,
		sort: current.sort,
		defaults,
		searching,
		plainSort,
		secondaryCount: secondaryFilterCount(current.state),
		query: useMemo(() => filterQuery(current.state, current.sort, defaults), [current, defaults]),
		update,
		set: useCallback(
			(patch: Partial<FilterState>) => update((s) => ({ ...s, ...patch })),
			[update],
		),
		setSort: useCallback(
			(sort: ListSort, also?: (params: URLSearchParams) => void) =>
				write({ ...latest.current, sort }, also),
			[write],
		),
		drop: useCallback((name: FilterName) => update((s) => dropFilter(s, name)), [update]),
		clearSecondary: useCallback(() => update(clearSecondaryFilters), [update]),
	}
}
