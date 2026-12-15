export const REVIEWS_PER_PAGE = 25
export const REVIEW_SORTS = {
	newest: "Newest",
	oldest: "Oldest",
	highest: "Highest score",
	title: "Title A–Z",
}
type Sort = keyof typeof REVIEW_SORTS

export function reviewFilters(params: URLSearchParams) {
	const type = params.get("type")
	const sort = params.get("sort") ?? ""
	return {
		type: type === "movie" || type === "show" ? type : "all",
		sort: (Object.keys(REVIEW_SORTS).includes(sort) ? sort : "newest") as Sort,
		q: (params.get("q") ?? "").trim().slice(0, 200),
		page: Math.max(1, Math.trunc(Number(params.get("page")) || 1)),
	}
}

type Entry = { title: string; mediaType: string; score: number | null; at: number }
export function reviewPage<T extends Entry>(
	entries: T[],
	filters: ReturnType<typeof reviewFilters>,
) {
	const term = filters.q.toLowerCase()
	const matches = entries.filter(
		(r) =>
			(filters.type === "all" || r.mediaType === filters.type) &&
			r.title.toLowerCase().includes(term),
	)
	matches.sort((a, b) => {
		if (filters.sort === "title") return a.title.localeCompare(b.title, "en") || b.at - a.at
		if (filters.sort === "highest") return (b.score ?? 0) - (a.score ?? 0) || b.at - a.at
		return filters.sort === "oldest" ? a.at - b.at : b.at - a.at
	})
	const pages = Math.max(1, Math.ceil(matches.length / REVIEWS_PER_PAGE))
	const page = Math.min(filters.page, pages)
	return {
		total: entries.length,
		count: matches.length,
		page,
		pages,
		items: matches.slice((page - 1) * REVIEWS_PER_PAGE, page * REVIEWS_PER_PAGE),
	}
}
