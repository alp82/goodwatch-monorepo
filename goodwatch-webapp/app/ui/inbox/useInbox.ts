// The Inbox on the client: the bell's number (a query of its own, never root loader data), the lines, and the viewing
// rule of Q91. A counted line is viewed once at least half of it has been on screen for a second; the number drops by
// one at once and the ids go to POST /api/inbox in small batches. A viewed line keeps a hollow dot until the list opens
// again, so the reader still sees what was new this time.
import { useLocation } from "@remix-run/react"
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query"
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import {
	type InboxCursor,
	type InboxLineView,
	type InboxPage,
	type KindGroup,
	VIEWED_AFTER_MS,
	VIEWED_RATIO,
	groupOf,
} from "~/domain/inbox"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { useUser } from "~/utils/auth"

export type InboxCount = { count: number; fresh: Partial<Record<KindGroup, number>> }

const countKey = (userId: string) => ["inbox-count", userId] as const
export const linesKey = (userId: string, scope: string) => ["inbox-lines", userId, scope] as const
const MINUTE = 60_000

async function getJson<T>(url: string): Promise<T> {
	const response = await fetch(url, { headers: { Accept: "application/json" } })
	if (!response.ok) throw new Error(`Inbox: ${response.status}`)
	return (await response.json()) as T
}

async function post(body: unknown): Promise<InboxCount> {
	const response = await fetch("/api/inbox", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	})
	if (!response.ok) throw new Error(`Inbox: ${response.status}`)
	return (await response.json()) as InboxCount
}

/** The bell's number for a member: on load, on window focus, after navigation, at most once a minute. */
export function useInboxCount(): InboxCount | null {
	const { user } = useUser()
	const userId = user?.id
	const { key } = useLocation()
	const query = useQuery({
		queryKey: countKey(userId ?? ""),
		queryFn: () => getJson<InboxCount>("/api/inbox/count"),
		enabled: Boolean(userId),
		staleTime: MINUTE,
		refetchOnWindowFocus: true,
	})
	const { refetch, dataUpdatedAt } = query
	const last = useRef(0)
	last.current = dataUpdatedAt
	useEffect(() => {
		if (userId && last.current && Date.now() - last.current > MINUTE) void refetch()
	}, [key, userId, refetch])
	return userId ? (query.data ?? null) : null
}

function setCount(client: QueryClient, userId: string, update: (old: InboxCount) => InboxCount) {
	client.setQueryData<InboxCount>(countKey(userId), (old) => update(old ?? { count: 0, fresh: {} }))
}

/** The bell's short list, read each time it opens. */
export function useBellLines(limit: number) {
	const { user } = useUser()
	return useQuery({
		queryKey: [...linesKey(user?.id ?? "", "bell"), limit],
		queryFn: () => getJson<InboxPage>(`/api/inbox?limit=${limit}`),
		enabled: Boolean(user?.id),
		staleTime: 0,
		gcTime: 0,
	})
}

/** One page of the Inbox page, for a kind group, after the previous page's `next`. */
export const fetchInboxPage = (group: KindGroup | null, before?: InboxCursor) => {
	const params = new URLSearchParams()
	if (group) params.set("group", group)
	if (before) {
		params.set("before", String(before.at))
		params.set("id", before.id)
	}
	return getJson<InboxPage>(`/api/inbox?${params}`)
}

// ---------- Viewing ----------

type LineState = "new" | "viewed" | "read"

interface Viewing {
	stateOf: (line: InboxLineView) => LineState
	observe: (line: InboxLineView) => (el: HTMLElement | null) => void
	readAll: () => Promise<void>
	opened: (line: InboxLineView) => void
}
const ViewingContext = createContext<Viewing | null>(null)
export const ViewingProvider = ViewingContext.Provider
export const useViewing = () => useContext(ViewingContext) as Viewing

/** The viewing state of one open list: the bell's panel or the Inbox page. */
export function useViewingState(lines: InboxLineView[], place: "bell" | "page"): Viewing {
	const client = useQueryClient()
	const { user } = useUser()
	const userId = user?.id ?? ""
	const [viewed, setViewed] = useState<ReadonlySet<string>>(() => new Set())
	const queue = useRef(new Set<string>())
	const flushTimer = useRef<ReturnType<typeof setTimeout>>()
	const timers = useRef(new Map<Element, ReturnType<typeof setTimeout>>())
	const byElement = useRef(new Map<Element, InboxLineView>())
	const seen = useRef(new Set<string>())

	const flush = useCallback(() => {
		const ids = [...queue.current]
		queue.current.clear()
		if (!ids.length) return
		post({ action: "viewed", ids })
			.then((fresh) => setCount(client, userId, () => fresh))
			.catch(() => {})
	}, [client, userId])

	const view = useCallback(
		(line: InboxLineView) => {
			if (seen.current.has(line.id)) return
			seen.current.add(line.id)
			setViewed((old) => new Set(old).add(line.id))
			const group = groupOf(line.kind)
			setCount(client, userId, (old) => ({
				count: Math.max(0, old.count - 1),
				fresh: { ...old.fresh, [group]: Math.max(0, (old.fresh[group] ?? 0) - 1) },
			}))
			queue.current.add(line.id)
			clearTimeout(flushTimer.current)
			flushTimer.current = setTimeout(flush, 400)
		},
		[client, userId, flush],
	)

	const observer = useMemo(() => {
		if (typeof IntersectionObserver === "undefined") return null
		return new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					const line = byElement.current.get(entry.target)
					if (!line) continue
					clearTimeout(timers.current.get(entry.target))
					if (entry.isIntersecting && entry.intersectionRatio >= VIEWED_RATIO)
						timers.current.set(
							entry.target,
							setTimeout(() => view(line), VIEWED_AFTER_MS),
						)
				}
			},
			{ threshold: [0, VIEWED_RATIO] },
		)
	}, [view])

	useEffect(
		() => () => {
			observer?.disconnect()
			for (const t of timers.current.values()) clearTimeout(t)
			clearTimeout(flushTimer.current)
			flush()
		},
		[observer, flush],
	)

	// One "opened" event per list once its lines are in.
	const told = useRef(false)
	useEffect(() => {
		if (told.current || !userId) return
		told.current = true
		const count = client.getQueryData<InboxCount>(countKey(userId))?.count ?? 0
		captureProductEvent("inbox opened", { count, lines: lines.length, place })
	}, [lines, place, client, userId])

	return useMemo<Viewing>(
		() => ({
			stateOf: (line) => (!line.unread ? "read" : viewed.has(line.id) ? "viewed" : "new"),
			observe: (line) => (el) => {
				if (!observer || !el || !line.unread || seen.current.has(line.id)) return
				byElement.current.set(el, line)
				observer.observe(el)
			},
			readAll: async () => {
				const ids = lines.filter((l) => l.unread).map((l) => l.id)
				for (const id of ids) seen.current.add(id)
				setViewed((old) => new Set([...old, ...ids]))
				setCount(client, userId, () => ({ count: 0, fresh: {} }))
				const fresh = await post({ action: "read-all" })
				setCount(client, userId, () => fresh)
			},
			opened: (line) => {
				captureProductEvent("inbox line opened", { kind: line.kind })
				// The launch line never counts; opening it is what reads it (like See badges).
				if (line.kind === "badge-launch") post({ action: "viewed", ids: [line.id] }).catch(() => {})
			},
		}),
		[viewed, observer, lines, client, userId],
	)
}
