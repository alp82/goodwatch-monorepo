// The taste of a guest's loved titles, for the page: the read (domain/taste-read.ts: always two or three diverse
// traits from the first loved title on, and one sentence) over the page's facts store (taste-facts.ts).
//
// While a newly loved title's facts are on their way the read before it stays (`reading`), so the words never blink;
// each read is handed the one before, so the sentence grows instead of reshuffling. The read is one stable object: it
// changes exactly when what it says changes, not when other titles' facts arrive.
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react"
import { type RollTitle, type TitleRef, titleRef } from "~/domain/start-roll/roll"
import { NO_TASTE, type TasteRead, readTaste } from "~/domain/taste-read"
import {
	TASTE_FACTS,
	ensureTasteFacts,
	subscribeTasteFacts,
	tasteFactsFailed,
	tasteFactsKnown,
	tasteFactsVersion,
} from "./taste-facts"

export interface Taste {
	read: TasteRead
	/** A loved title's facts are still on their way (the read before it stays meanwhile). */
	reading: boolean
	/** A loved title's facts couldn't be read: the read is of the others, if any. */
	failed: boolean
}

/** ms after which facts that couldn't be read are asked for once more. */
const ASK_AGAIN_MS = 5000

const NO_REFS: readonly TitleRef[] = []
const LOADING: TasteRead = { ...NO_TASTE, state: "loading" }

/** Moves whenever facts arrive: a component that reads TASTE_FACTS reads them again. */
export const useTasteFactsVersion = () =>
	useSyncExternalStore(subscribeTasteFacts, tasteFactsVersion, () => 0)

const ask = (refs: readonly TitleRef[]) =>
	ensureTasteFacts(refs).catch((error) => {
		console.error("Start page: reading the taste facts failed", error)
	})

export function useTaste(
	/** Oldest first. */
	loved: readonly Pick<RollTitle, "media_type" | "tmdb_id">[],
): Taste {
	const lovedKey = loved.map(titleRef).join(",")
	const refs = useMemo<readonly TitleRef[]>(
		() => (lovedKey ? lovedKey.split(",") : NO_REFS),
		[lovedKey],
	)
	// The store is changed in place: watching its version renders this again when facts (or a failure) arrive.
	useTasteFactsVersion()
	useEffect(() => {
		if (refs.length) void ask(refs)
	}, [refs])

	const known = tasteFactsKnown(refs)
	const failed = tasteFactsFailed(refs)
	// A read that failed (twice in a row) is asked for once more a little later, so a hiccup mends itself.
	useEffect(() => {
		if (!failed) return
		const timer = window.setTimeout(() => void ask(refs), ASK_AGAIN_MS)
		return () => window.clearTimeout(timer)
	}, [failed, refs])

	// The read before: handed to the next one, and shown while facts are on their way.
	const last = useRef<TasteRead>(NO_TASTE)
	// Worked out once per loved set, not again when other titles' facts arrive: a read leans on the one before, so a
	// second one for the same titles could move words nobody asked to move.
	const read = useMemo<TasteRead>(() => {
		if (!refs.length) return NO_TASTE
		if (!known && !failed)
			return last.current.state === "empty" ? LOADING : { ...last.current, state: "loading" }
		const next = readTaste(TASTE_FACTS, refs, last.current)
		// Nothing to read from yet (the only loved titles are the ones that failed): still loading.
		return next.state === "empty" && failed ? LOADING : next
	}, [refs, known, failed])
	useEffect(() => {
		if (read.state !== "loading") last.current = read
	}, [read])

	return useMemo(() => ({ read, reading: read.state === "loading", failed }), [read, failed])
}
