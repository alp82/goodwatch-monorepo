// A roll's list, growing: it starts with the titles the roll carries and reads its whole list a page at a time
// (api.ts `fetchRollPage`) when more are asked for. A roll shown before its titles are known (one made by changing a
// tag) reads its first page at once, and with it the roll as the server knows it (its tags' descriptions).
import { useCallback, useEffect, useRef, useState } from "react"
import { type Roll, type RollTitle, titleRef } from "~/domain/start-roll/roll"
import useLocale from "~/utils/locale"
import { fetchRollPage } from "./api"

export interface RollTitles {
	/** Everything loaded so far, in order, no title twice. */
	titles: RollTitle[]
	/** The roll as the server knows it, once a page of it has arrived. */
	roll: Roll | null
	hasMore: boolean
	/** A page is on its way. */
	loading: boolean
	failed: boolean
	/** Loads the next page; does nothing while one is loading or when there is no more. */
	loadMore(): void
}

type State = {
	id: string | null
	titles: RollTitle[]
	roll: Roll | null
	/** The last page read; 0 while only the roll's own titles show. */
	page: number
	hasMore: boolean
	loading: boolean
	failed: boolean
}

const start = (roll: Pick<Roll, "id" | "titles"> | null): State => ({
	id: roll?.id ?? null,
	// The render before the reset effect and the reset itself share the same cards.
	titles: roll?.titles ?? [],
	roll: null,
	page: 0,
	hasMore: roll !== null,
	loading: false,
	failed: false,
})

export function useRollTitles(roll: Pick<Roll, "id" | "titles"> | null): RollTitles {
	const id = roll?.id ?? null
	const { language } = useLocale().locale
	const [state, setState] = useState<State>(() => start(roll))
	const initialized = useRef({ id, language })
	const request = useRef<AbortController | null>(null)
	const latest = useRef(state)
	latest.current = state
	const given = useRef(roll)
	given.current = roll

	const load = useCallback(
		(rollId: string, page: number) => {
			request.current?.abort()
			const controller = new AbortController()
			request.current = controller
			setState((was) => (was.id === rollId ? { ...was, loading: true, failed: false } : was))
			fetchRollPage(rollId, page, language, controller.signal)
				.then((data) => {
					if (controller.signal.aborted) return
					if (!data.roll) throw new Error("no such roll")
					setState((was) => {
						if (was.id !== rollId) return was
						// Page 1 is the whole start of the list (it begins with the roll's own titles): it replaces them.
						const base = page === 1 ? [] : was.titles
						const seen = new Set(base.map(titleRef))
						const fresh = data.titles.filter((title) => {
							const ref = titleRef(title)
							if (seen.has(ref)) return false
							seen.add(ref)
							return true
						})
						return {
							...was,
							titles: [...base, ...fresh],
							roll: data.roll ?? was.roll,
							page,
							hasMore: data.hasMore,
							loading: false,
						}
					})
				})
				.catch((error) => {
					if (controller.signal.aborted) return
					console.error("Start page: reading a roll's titles failed", error)
					setState((was) => (was.id === rollId ? { ...was, loading: false, failed: true } : was))
				})
		},
		[language],
	)

	useEffect(() => {
		request.current?.abort()
		const now = given.current
		// Mount already has the server's titles. Keep that array and its rendered cards through hydration.
		if (initialized.current.id !== id || initialized.current.language !== language) {
			initialized.current = { id, language }
			setState(start(now))
		}
		if (now && now.titles.length === 0) load(now.id, 1)
		return () => request.current?.abort()
	}, [id, language, load])

	const loadMore = useCallback(() => {
		const now = latest.current
		if (!now.id || now.loading || !now.hasMore) return
		load(now.id, now.page + 1)
	}, [load])

	// While the id changes, the old list never shows under the new id.
	const shown = state.id === id ? state : start(roll)
	return {
		titles: shown.titles,
		roll: shown.roll,
		hasMore: shown.hasMore,
		loading:
			shown.loading ||
			(id !== null && shown.page === 0 && shown.titles.length === 0 && !shown.failed),
		failed: shown.failed,
		loadMore,
	}
}
