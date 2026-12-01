// How telling a trope is for one title: much written about it there, and carried by few other titles. Pure.

/** Around what the whole catalog has. A trope in this many titles says nothing about one of them. */
const EVERYWHERE = 20_000
/** Past this length (characters) a write-up is a list of examples, not a stronger one. */
const LONG = 1600

/** `length`: the write-up's characters. `titles`: how many titles carry it, when known. */
export const tellingScore = (t: { length: number; titles: number | null }) =>
	Math.min(LONG, t.length) * Math.max(0, Math.log(EVERYWHERE / Math.max(3, t.titles ?? 400)))
