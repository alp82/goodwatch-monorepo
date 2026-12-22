// Discover's results: pages of /api/discover/results for the filter bar's query and the For you switch, loaded by
// infinite scroll; in search mode, over the search's ranked list. Members GET; a guest's progress lives in their
// browser, so guests POST it with every request.
import { useSearchParams } from "@remix-run/react"
import { type InfiniteData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useState } from "react"
import { useSetUserSettings } from "~/routes/api.user-settings.set"
import type { DiscoverResults } from "~/server/discover-results.server"
import type { TasteInteraction } from "~/ui/taste/types"
import { useUser } from "~/utils/auth"
import { DISCOVER_MAX_PAGE, DISCOVER_PAGE_SIZE } from "~/utils/constants"
import { useGuestInteractions } from "~/utils/guest-progress"
import useLocale from "~/utils/locale"
import { MEMBER_LIST_KEY } from "~/utils/query-client"
import { discoverFetch } from "./discover-fetch"
import { mediaLanguageUrl } from "~/utils/media-presentation"
import type { TitleKey } from "~/utils/title-key"
import { guestSignature } from "./guest-signature"
import { nextListStart } from "./list-paging"

/** What a guest's browser sends: its guest progress and the country and services the guest chose. */
export interface GuestBody {
	interactions: TasteInteraction[]
	country: string | null
	services: string | null
}

/** The first pages the Discover loader computed, for the query they answer. */
export interface InitialBrowse {
	/** The API query the pages answer (filter bar query plus `foryou`). */
	key: string
	pages: DiscoverResults[]
}

/** The results endpoint's query for a filter bar query and the For you switch, and a search's ranked list. */
export const browseKey = (
	query: string,
	forYou: boolean,
	ranked?: readonly TitleKey[],
	language?: string,
	searchSet?: string,
) =>
	`${query}${query ? "&" : ""}foryou=${forYou ? 1 : 0}${searchSet ? `&searchSet=${searchSet}` : ranked ? `&ranked=${ranked.join(",")}` : ""}${language ? `&displayLanguage=${encodeURIComponent(language)}` : ""}`

/**
 * A guest's progress and chosen country and services, read after hydration (the server can't see them); null for a
 * member, undefined until read.
 */
export function useGuestBody(member: boolean): GuestBody | null | undefined {
	const interactions = useGuestInteractions()
	const [chosen, setChosen] = useState<{
		country: string | null
		services: string | null
	}>()
	useEffect(() => {
		if (member) return
		let country: string | null = null
		let services: string | null = null
		try {
			country = localStorage.getItem("country")
			services = localStorage.getItem("withStreamingProviders")
		} catch {}
		setChosen({ country, services })
	}, [member])
	if (member) return null
	if (!chosen) return undefined
	return { interactions, ...chosen }
}

async function fetchPage(
	key: string,
	/** `page=3`; for a member's own list also `from=78`, the place it starts at. */
	page: string,
	guest: GuestBody | null,
	signal: AbortSignal,
	fallbackRanked?: readonly TitleKey[],
): Promise<DiscoverResults> {
	const url = `/api/discover/results?${key}&${page}`
	const response = await discoverFetch(url, guest, signal)
	if (response.status === 410 && fallbackRanked) {
		const params = new URLSearchParams(key)
		params.delete("searchSet")
		params.set("ranked", fallbackRanked.join(","))
		return fetchPage(params.toString(), page, guest, signal)
	}
	if (!response.ok) throw new Error(`Discover results failed: ${response.status}`)
	return response.json()
}

/** A guest the server can answer without their progress: nothing rated, nothing chosen. */
const PLAIN_GUEST = "guest:0:::"

export function useDiscoverBrowse({
	query,
	forYou,
	member,
	guest,
	initial,
	ranked,
	searchSet,
	provisional = false,
	onList,
}: {
	query: string
	forYou: boolean
	member: boolean
	/** From useGuestBody. */
	guest: GuestBody | null | undefined
	initial: InitialBrowse | null
	/**
	 * Search mode: the search's ranked list, or null while it loads (the last results stay meanwhile). Undefined while
	 * browsing.
	 */
	ranked?: readonly TitleKey[] | null
	searchSet?: string
	/** Partial search results get a disposable cache, never the completed list cache. */
	provisional?: boolean
	/**
	 * The results are one of the member's own lists: whether a title is still on it. Every save makes the list's pages
	 * stale (utils/query-client.ts).
	 */
	onList?: (title: TitleKey) => boolean
}) {
	const { locale } = useLocale()
	const key = browseKey(query, forYou, ranked ?? undefined, locale.language, searchSet)
	const { user } = useUser()
	const signature = guestSignature(guest)
	// The answer is this member's alone: the next one in the same browser starts without it.
	const viewer = member ? `member:${user?.id}` : signature
	const client = useQueryClient()
	const queryKey = [
		onList ? MEMBER_LIST_KEY : "discover-browse",
		viewer,
		key,
		...(provisional ? ["provisional"] : []),
	]
	// The loader's pages answer a member, or a guest who hasn't rated or chosen anything (the server's view of any guest).
	const initialFits =
		initial?.key === key && (member || guest === undefined || signature === PLAIN_GUEST)
	const result = useInfiniteQuery<
		DiscoverResults,
		Error,
		InfiniteData<DiscoverResults, number>,
		string[],
		number
	>({
		queryKey,
		gcTime: provisional ? 0 : undefined,
		queryFn: ({ pageParam, signal }) =>
			fetchPage(
				key,
				onList
					? `page=${Math.floor(pageParam / DISCOVER_PAGE_SIZE) + 1}&from=${pageParam}`
					: `page=${pageParam}`,
				guest ?? null,
				signal,
				ranked ?? undefined,
			),
		// Discover asks for page numbers, a member's own list for the place its next page starts at.
		initialPageParam: onList ? 0 : 1,
		getNextPageParam: (last, pages, lastParam) => {
			if (onList) return nextListStart(pages, lastParam, onList)
			return last.page < DISCOVER_MAX_PAGE && last.page * last.pageSize < last.total
				? last.page + 1
				: undefined
		},
		initialData:
			initialFits && initial
				? {
						pages: initial.pages,
						pageParams: initial.pages.map((p) => (onList ? (p.page - 1) * p.pageSize : p.page)),
					}
				: undefined,
		placeholderData: (previous, previousQuery) =>
			typeof previousQuery?.queryKey[2] === "string" &&
			(!member || previousQuery.queryKey[1] === viewer) &&
			new URLSearchParams(previousQuery.queryKey[2]).get("displayLanguage") === locale.language
				? previous
				: undefined,
		// Guests wait until their progress is read, so the first request already carries it. A search waits for its list.
		enabled: guest !== undefined && ranked !== null,
	})
	const { fetchNextPage: loadNext } = result
	const id = JSON.stringify(queryKey)
	// A page more doesn't make the pages before it current again: a list that changed meanwhile stays due.
	const fetchNextPage = useCallback(async () => {
		const queryKey: string[] = JSON.parse(id)
		const due = client.getQueryState(queryKey)?.isInvalidated
		await loadNext()
		if (due) await client.invalidateQueries({ queryKey, exact: true, refetchType: "none" })
	}, [client, id, loadNext])
	return { ...result, fetchNextPage, key }
}

/** The switch in the URL: `foryou=0` while it's off; on is the default and left out. */
export function writeForYou(params: URLSearchParams, on: boolean) {
	if (on) params.delete("foryou")
	else params.set("foryou", "0")
}

/**
 * The For you switch: the URL's `foryou` wins for the view, else the member's saved setting (on for guests). Flipping
 * it writes `foryou=0` while it's off (on is the default, left out) and saves the member's setting. A URL value alone
 * never changes the saved setting. `remember` saves the setting without writing the URL, for a caller that writes
 * `foryou` together with another parameter (leaving Best match through the switch).
 */
export function useForYou({
	member,
	saved,
}: {
	member: boolean
	/** The member's saved setting (true for guests). */
	saved: boolean
}) {
	const [params, setParams] = useSearchParams()
	const [savedNow, setSavedNow] = useState(saved)
	const save = useSetUserSettings()
	const value = params.get("foryou")
	const on = value === "0" || value === "1" ? value === "1" : savedNow
	// A member who turned it off opens without the parameter: say so in the URL, so a shared link opens the same way.
	useEffect(() => {
		if (value === null && !on)
			setParams(
				(previous) => {
					const out = new URLSearchParams(previous)
					out.set("foryou", "0")
					return out
				},
				{ replace: true, preventScrollReset: true },
			)
	}, [value, on, setParams])
	const remember = useCallback(
		(next: boolean) => {
			if (!member) return
			setSavedNow(next)
			save.mutate({ settings: { for_you: next ? "yes" : "no" } })
		},
		[member, save.mutate],
	)
	const set = useCallback(
		(next: boolean) => {
			setParams(
				(previous) => {
					const out = new URLSearchParams(previous)
					writeForYou(out, next)
					out.delete("page")
					return out
				},
				{ replace: true, preventScrollReset: true },
			)
			remember(next)
		},
		[setParams, remember],
	)
	return { on, set, remember }
}
