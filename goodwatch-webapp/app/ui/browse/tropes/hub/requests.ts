// The tropes page's requests and the states they feed. Every answer keeps the address in step, so a reload or a shared
// link shows the same thing. A request that fails leaves what is on screen.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { type Kind, kindSeg } from "~/domain/browse/address"
import type {
	HubGroupId,
	HubList,
	HubListOf,
	HubRow,
	HubSearch,
	HubTitle,
	HubTitleTropes,
	HubTrope,
} from "~/domain/tropes/hub"

async function ask<T>(
	kind: Kind,
	op: string,
	params: Record<string, string> = {},
	signal?: AbortSignal,
): Promise<T> {
	const query = new URLSearchParams({ kind: kindSeg(kind), op, ...params })
	const response = await fetch(`/api/tropes?${query}`, { signal })
	if (!response.ok) throw new Error(`Tropes: ${op} answered ${response.status}`)
	return response.json()
}

/** One part of the address, replaced in place. */
function setParam(key: string, value: string | null) {
	const url = new URL(window.location.href)
	if (value) url.searchParams.set(key, value)
	else url.searchParams.delete(key)
	window.history.replaceState(window.history.state, "", url)
}

/**
 * Tells the latest request from the ones before it: `start()` gives the check whether that request still counts. A
 * newer one, or leaving the page, makes it not: its answer would change what is there now, or the next page's address.
 */
function useLatest() {
	const run = useRef(0)
	useEffect(
		() => () => {
			run.current++
		},
		[],
	)
	return useCallback(() => {
		const id = ++run.current
		return () => id === run.current
	}, [])
}

// ---------------------------------------------------------------------------------------------------------
// Whole tropes, by kind and address segment: asked for once, kept for the visit.

const whole = new Map<string, HubTrope>()
const asked = new Set<string>()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
	listeners.add(fn)
	return () => listeners.delete(fn)
}
const idOf = (kind: Kind, slug: string) => `${kind}|${slug}`

/** Asks for a trope ahead of the press (on hover or focus), so putting it on a stage shows it at once. */
export function warm(kind: Kind, slug: string) {
	const id = idOf(kind, slug)
	if (whole.has(id) || asked.has(id)) return
	asked.add(id)
	ask<{ trope: HubTrope }>(kind, "trope", { slug })
		.then(({ trope }) => {
			whole.set(id, trope)
			for (const fn of listeners) fn()
		})
		.catch(() => asked.delete(id))
}

/** A row with everything a stage says, once it's there; the row itself until then. */
export function useWhole(kind: Kind, row: HubRow | null): HubRow | null {
	const id = row ? idOf(kind, row.slug) : ""
	const got = useSyncExternalStore(
		subscribe,
		() => whole.get(id),
		() => undefined,
	)
	const complete = row?.seen !== undefined && row.feels !== undefined
	useEffect(() => {
		if (row && !complete) warm(kind, row.slug)
	}, [kind, row, complete])
	if (!row || complete || !got) return row
	return { ...row, opening: got.opening, seen: got.seen, feels: got.feels }
}

// ---------------------------------------------------------------------------------------------------------
// The page's states

/** The spotlight: the server's pick first; "Surprise me" asks for another one. */
export function useSpotlight(kind: Kind, first: HubTrope | null) {
	const [trope, setTrope] = useState(first)
	const start = useLatest()
	const slug = trope?.slug ?? ""
	const next = useCallback(async () => {
		const current = start()
		const answer = await ask<{ trope: HubTrope | null }>(kind, "surprise", { not: slug }).catch(
			() => null,
		)
		if (!answer?.trope || !current()) return
		setTrope(answer.trope)
		setParam("spot", answer.trope.slug)
	}, [kind, slug, start])
	return { trope, next }
}

/** Which group is open. */
export function useGroup(first: HubGroupId | null) {
	const [at, setAt] = useState(first)
	const go = useCallback((id: HubGroupId) => {
		setAt(id)
		setParam("group", id)
	}, [])
	return { at, go }
}

/** The title you know. */
export function useTitle(kind: Kind, first: HubTitleTropes | null) {
	const [title, setTitle] = useState(first)
	const [busy, setBusy] = useState(false)
	const start = useLatest()
	const pick = useCallback(
		async (key: number) => {
			const current = start()
			setBusy(true)
			try {
				const answer = await ask<{ title: HubTitleTropes }>(kind, "title", { title: String(key) })
				if (!current()) return
				setTitle(answer.title)
				setParam("title", String(key))
			} catch {
				// The title that was there stays.
			} finally {
				if (current()) setBusy(false)
			}
		},
		[kind, start],
	)
	return { title, busy, pick }
}
export type TitleState = ReturnType<typeof useTitle>

/** The titles a typed name finds. */
export function useFoundTitles(kind: Kind) {
	const [text, setText] = useState("")
	const [titles, setTitles] = useState<HubTitle[]>([])
	const [busy, setBusy] = useState(false)
	useEffect(() => {
		if (!text.trim()) {
			setTitles([])
			setBusy(false)
			return
		}
		const controller = new AbortController()
		const timer = setTimeout(async () => {
			setBusy(true)
			try {
				const answer = await ask<{ titles: HubTitle[] }>(
					kind,
					"titles",
					{ q: text },
					controller.signal,
				)
				setTitles(answer.titles)
			} catch {
				// The next key took over, or there's no connection.
			} finally {
				if (!controller.signal.aborted) setBusy(false)
			}
		}, 90)
		return () => {
			clearTimeout(timer)
			controller.abort()
		}
	}, [text, kind])
	return { text, setText, titles, busy }
}

/** The search: follows what is typed, a page of rows at a time. */
export function useSearch(kind: Kind, first: HubSearch | null) {
	const [text, setText] = useState(first?.q ?? "")
	const [answer, setAnswer] = useState(first)
	const [busy, setBusy] = useState(false)
	const [more, setMore] = useState(false)
	const start = useLatest()
	const timer = useRef<ReturnType<typeof setTimeout>>()
	const abort = useRef<AbortController | null>(null)
	/** What was typed has no answer yet. */
	const pending = useRef(false)
	const stop = useCallback(() => {
		clearTimeout(timer.current)
		abort.current?.abort()
	}, [])
	useEffect(() => stop, [stop])
	const search = async (q: string, at: number) => {
		const controller = new AbortController()
		abort.current = controller
		const params = { q, at: String(at) }
		return (await ask<{ search: HubSearch }>(kind, "search", params, controller.signal)).search
	}
	const type = (value: string) => {
		stop()
		const current = start()
		setText(value)
		setParam("q", value.trim() || null)
		setBusy(false)
		setMore(false)
		pending.current = value.trim().length > 0
		if (!pending.current) {
			setAnswer(null)
			return
		}
		timer.current = setTimeout(async () => {
			const slow = setTimeout(() => current() && setBusy(true), 180)
			try {
				const found = await search(value, 0)
				if (current()) setAnswer(found)
			} catch {
				// The next key took over, or there's no connection: what is on screen stays.
			} finally {
				clearTimeout(slow)
				if (current()) {
					pending.current = false
					setBusy(false)
				}
			}
		}, 70)
	}
	const loadMore = async () => {
		// Only of what is on screen: the rows of another query would continue the wrong list.
		if (!answer || more || pending.current || answer.q !== text.trim()) return
		const current = start()
		setMore(true)
		try {
			const found = await search(text, answer.rows.length)
			if (current()) setAnswer({ ...answer, rows: withMore(answer.rows, found.rows) })
		} catch {
			// The rows that are there stay.
		} finally {
			if (current()) setMore(false)
		}
	}
	return { text, type, answer, busy, more, loadMore, on: text.trim().length > 0 }
}
export type SearchState = ReturnType<typeof useSearch>

const withMore = (rows: HubRow[], more: HubRow[]) => {
	const have = new Set(rows.map((r) => r.id))
	return [...rows, ...more.filter((r) => !have.has(r.id))]
}

/** A group's or a letter's list, a page at a time. */
export function useList(kind: Kind, first: HubList | null) {
	const [list, setList] = useState(first)
	const [busy, setBusy] = useState(false)
	const start = useLatest()
	const load = useCallback(
		async (of: HubListOf, at: number, size?: number) => {
			const current = start()
			setBusy(true)
			try {
				const { list: page } = await ask<{ list: HubList }>(kind, "list", {
					...of,
					at: String(at),
					...(size ? { size: String(size) } : {}),
				})
				if (!current()) return
				setList((was) =>
					at && was ? { ...was, rows: withMore(was.rows, page.rows), total: page.total } : page,
				)
			} catch {
				// The rows that are there stay.
			} finally {
				if (current()) setBusy(false)
			}
		},
		[kind, start],
	)
	return { list, busy, load }
}
