// A guest's loved titles on the start page (loved-titles.ts has the rules).
//
// Loved titles are saved in the guest's stored progress (utils/guest-progress.ts, `onboarding_ratings`) as a 9, so
// signing up carries them into the account and For you counts them. The fan itself (which of them stand on the page,
// and what to put back on undo) is kept for the browser session, so it stays through every roll and a reload. The
// server and the first render know none; the session's arrive right after.
import { useCallback, useEffect, useMemo, useState } from "react"
import { type RollTitle, type TitleRef, titleRef } from "~/domain/start-roll/roll"
import type { TasteInteraction } from "~/ui/taste/types"
import {
	guestInteractionsOf,
	restoreGuestInteractions,
	updateGuestInteraction,
} from "~/utils/guest-progress"
import {
	LOVED_SCORE,
	type LovedEntry,
	type LovedStore,
	createLovedTitles,
	parseLovedEntries,
} from "./loved-titles"

export { LOVED_ENOUGH, LOVED_MAX } from "./loved-titles"

/** Where the session keeps the fan. */
export const LOVED_SESSION_KEY = "gw-start-loved"

type Lovable = Pick<RollTitle, "media_type" | "tmdb_id">

/** The guest's stored progress as the loved titles' store. */
export const guestLovedStore: LovedStore<TasteInteraction[]> = {
	snapshot: (title) => guestInteractionsOf(title.media_type, title.tmdb_id),
	love: (title) => updateGuestInteraction(title.media_type, title.tmdb_id, "score", LOVED_SCORE),
	restore: (title, before) => restoreGuestInteractions(title.media_type, title.tmdb_id, before),
	holds: (title) =>
		guestInteractionsOf(title.media_type, title.tmdb_id).some(
			(mark) => mark.type === "score" && (mark.score ?? 0) >= LOVED_SCORE,
		),
}

const isProgress = (value: unknown): value is TasteInteraction[] => Array.isArray(value)

function readSession(): LovedEntry<TasteInteraction[]>[] {
	try {
		return parseLovedEntries(window.sessionStorage.getItem(LOVED_SESSION_KEY), isProgress)
	} catch {
		return []
	}
}

function writeSession(entries: readonly LovedEntry<TasteInteraction[]>[]): void {
	try {
		if (entries.length) window.sessionStorage.setItem(LOVED_SESSION_KEY, JSON.stringify(entries))
		else window.sessionStorage.removeItem(LOVED_SESSION_KEY)
	} catch {
		// A window without storage: the fan lives as long as the page.
	}
}

export interface Loved {
	/** The loved titles in the fan, the oldest first. */
	titles: readonly RollTitle[]
	keys: ReadonlySet<TitleRef>
	isLoved: (title: Lovable) => boolean
	/** Loves the title, or takes it back. A title the guest's progress refuses stays as it was. */
	toggle: (title: RollTitle) => void
	remove: (title: Lovable) => void
}

const NONE: readonly RollTitle[] = []

export function useLoved(): Loved {
	const [titles, setTitles] = useState<readonly RollTitle[]>(NONE)
	const loved = useMemo(() => {
		const made = createLovedTitles<TasteInteraction[]>({
			store: guestLovedStore,
			// Every change is the session's at once: nothing is written before the session's own titles are back.
			onChange: (next) => {
				setTitles(next.length ? next : NONE)
				writeSession(made.entries())
			},
		})
		return made
	}, [])
	useEffect(() => {
		const kept = readSession()
		if (kept.length) loved.restore(kept)
	}, [loved])

	const keys = useMemo(() => new Set(titles.map(titleRef)), [titles])
	const isLoved = useCallback((title: Lovable) => keys.has(titleRef(title)), [keys])
	const toggle = useCallback((title: RollTitle) => void loved.toggle(title), [loved])
	const remove = useCallback((title: Lovable) => loved.remove(title), [loved])
	return useMemo(
		() => ({ titles, keys, isLoved, toggle, remove }),
		[titles, keys, isLoved, toggle, remove],
	)
}
