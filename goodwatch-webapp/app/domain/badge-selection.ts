export interface Selection {
	source: string
	at: number
	position?: number
	listId?: string
	entity?: string
	filters: string[]
}
export const selectionSources = [
	"pulse",
	"following",
	"discover",
	"watch-next",
	"recipe",
	"for-you-tropes",
	"pick-up",
	"hot",
	"awards",
	"more",
	"list",
	"landed",
	"newly",
	"new",
	"cast",
	"trope",
	"profile-tropes",
	"best",
	"island",
	"taste",
	"other",
]
export const filterNames = [
	"moods",
	"themes",
	"styles",
	"trope",
	"similar",
	"match",
	"unseen",
	"services",
	"runtime",
	"productionCountries",
	"decade",
	"awards",
	"words",
	"concept",
	"find",
	"close",
	"people",
	"genres",
	"score",
	"taste",
]
export function chosenFilters(params: URLSearchParams, changed: string[]) {
	const filters = filterNames.filter((k) => changed.includes(k) && params.get(k))
	const [start, end] = (params.get("years") ?? "").split("-").map(Number)
	if (changed.includes("years") && start % 10 === 0 && end === start + 9) filters.push("decade")
	return filters.filter((k) => {
		if (k === "unseen") return params.get(k) === "1"
		if (k === "services") return params.get(k) === "mine"
		if (k === "runtime") return /-\d+$/.test(params.get(k) ?? "")
		return true
	})
}
