// Parts of a text held back, as character ranges. Pure: browser and server.

/** Two sets of ranges as one, in order and without overlaps. */
export function mergeRanges(a: [number, number][], b: [number, number][]): [number, number][] {
	const out: [number, number][] = []
	for (const [from, to] of [...a, ...b].sort((x, y) => x[0] - y[0])) {
		const last = out.at(-1)
		if (last && from <= last[1]) last[1] = Math.max(last[1], to)
		else out.push([from, to])
	}
	return out
}

/** The text as plain and held-back runs, in order. */
export function segments(e: {
	text: string
	spoilers: [number, number][]
}): { text: string; spoiler: boolean; at: number }[] {
	const out: { text: string; spoiler: boolean; at: number }[] = []
	let at = 0
	for (const [from, end] of e.spoilers) {
		if (from > at) out.push({ text: e.text.slice(at, from), spoiler: false, at })
		out.push({ text: e.text.slice(from, end), spoiler: true, at: from })
		at = end
	}
	if (at < e.text.length) out.push({ text: e.text.slice(at), spoiler: false, at })
	return out
}
