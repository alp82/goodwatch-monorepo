// The pages of a row of recommendations that holds more than it shows: which one is on show, and the two pills' ends.
import { useState } from "react"

/** `order`: what the row holds, as one string. A new ranking starts at its first page. */
export function usePages(order: string, total: number, size: number) {
	const [state, setState] = useState({ order, page: 0 })
	if (state.order !== order) setState({ order, page: 0 })
	const pages = Math.max(1, Math.ceil(total / size))
	const page = state.order === order ? Math.min(state.page, pages - 1) : 0
	return {
		page,
		pages,
		atStart: page === 0,
		atEnd: page >= pages - 1,
		step: (dir: 1 | -1) => setState({ order, page: Math.max(0, Math.min(pages - 1, page + dir)) }),
	}
}
