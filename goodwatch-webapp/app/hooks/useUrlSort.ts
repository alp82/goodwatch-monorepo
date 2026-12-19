// A sort the browser does itself, kept in the page's address so a reload, a shared link and Back keep it. The address
// changes in place, without a navigation: no loader runs. Lists the server sorts use useSearchParams instead.
import { useLocation } from "@remix-run/react"
import { useCallback, useState } from "react"

/** Puts values in the page's address, in place; null takes one out. */
export function replaceUrlParams(values: Record<string, string | null>) {
	const url = new URL(window.location.href)
	for (const [name, value] of Object.entries(values))
		if (value === null) url.searchParams.delete(name)
		else url.searchParams.set(name, value)
	window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`)
}

/** The page's address as it is now: the router doesn't hear of `replaceUrlParams`. */
export function useUrlParams() {
	const { search } = useLocation()
	return () => new URLSearchParams(typeof window === "undefined" ? search : window.location.search)
}

export function useUrlSort<K extends string>(keys: readonly K[], initial: K, param = "sort") {
	const read = useUrlParams()
	const [sort, set] = useState<K>(() => {
		const value = read().get(param)
		return keys.find((key) => key === value) ?? initial
	})
	const setSort = useCallback(
		(next: K) => {
			set(next)
			replaceUrlParams({ [param]: next })
		},
		[param],
	)
	return [sort, setSort] as const
}
