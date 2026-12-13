// Inclusion is explicit and scoped to one result set. Never read a saved browser preference.
export function showsNotInterested(params: URLSearchParams) {
	return params.get("showNotInterested") === "1"
}

export function visibleTitles<T>(
	items: readonly T[],
	dismissed: ReadonlySet<number>,
	key: (item: T) => number,
) {
	return items.filter((item) => !dismissed.has(key(item)))
}

// Dropped shows remain searchable. Browse excludes them independently of explicit dismissals.
export function discoveryVisibility(
	viewer: { notInterested: ReadonlySet<number>; hidden: ReadonlySet<number> },
	searching: boolean,
	show = false,
) {
	const include = show && viewer.notInterested.size > 0
	return {
		includeNotInterested: searching || include,
		keep: searching
			? !include && viewer.notInterested.size
				? (key: number) => !viewer.notInterested.has(key)
				: undefined
			: include
				? (key: number) => !viewer.hidden.has(key) || viewer.notInterested.has(key)
				: undefined,
	}
}

export function withNotInterested(query: string, show: boolean) {
	return show ? `${query}${query ? "&" : ""}showNotInterested=1` : query
}
