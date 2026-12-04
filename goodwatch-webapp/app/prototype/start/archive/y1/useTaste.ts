// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant y, "It learns you": the taste so far.
// What the loved titles share (taste.ts `learn`), read from their facts as they arrive. While a newly loved title's
// facts are on their way the read before it stays, so the words never blink.
import { useEffect, useMemo, useRef } from "react"
import { type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"
import { FACTS, ensureFacts, factsKnown, useFactsVersion } from "./facts"
import { type Learned, type Piece, learn, readOf } from "./taste"

export interface Taste {
	learned: Learned
	/** The read as pieces: plain words, and the qualities' words by key. Empty for nothing loved. */
	read: Piece[]
	/** A loved title's facts are still on their way. */
	reading: boolean
}

const NOTHING: Learned = { count: 0, reach: "none", among: 0, keys: [] }

export function useTaste(/** Oldest first. */ loved: readonly SparkTitle[]): Taste {
	const lovedKey = loved.map(recKey).join(",")
	const keys = useMemo<RecKey[]>(() => (lovedKey ? lovedKey.split(",") : []), [lovedKey])
	const version = useFactsVersion()
	useEffect(() => {
		ensureFacts(keys).catch((error) => console.error("Start prototype (y1): reading the taste failed", error))
	}, [keys])

	const last = useRef<Learned>(NOTHING)
	const known = factsKnown(keys)
	const learned = useMemo(() => {
		if (!keys.length) return NOTHING
		return known ? learn(FACTS, keys) : last.current
		// eslint-disable-next-line react-hooks/exhaustive-deps -- `version` moves when facts arrive
	}, [keys, known, version])
	useEffect(() => {
		last.current = learned
	}, [learned])
	const read = useMemo(() => readOf(learned), [learned])
	return useMemo(() => ({ learned, read, reading: keys.length > 0 && !known }), [learned, read, keys, known])
}
