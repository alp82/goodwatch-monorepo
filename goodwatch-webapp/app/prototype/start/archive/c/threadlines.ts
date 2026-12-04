// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant c, "Pull a thread".
// The thread drawn on the wall, pure geometry: one thin line in the gutter between two rows of posters (the posters
// of the row above hang over it, those of the row below under it), a trunk in a vertical gutter where a block has
// more than one such line, and, when the thread's name sits in the margin beside the wall, a line from the end of
// the name to the trunk. Every piece is a box that grows along one axis, starting at the end nearer the pull, so
// the whole thread draws with transforms only.

export type Box = { left: number; top: number; right: number; bottom: number }

export type Segment = {
	key: string
	x: number
	y: number
	w: number
	h: number
	axis: "x" | "y"
	/** The end the piece grows from. */
	origin: "start" | "end" | "center"
	/** ms */
	delay: number
	/** ms */
	dur: number
}

export type Drawn = {
	segments: Segment[]
	/** When the thread reaches each poster (ms), by cell id. */
	arrive: Map<string, number>
}

type Node = { x: number; y: number; trunk?: boolean }
type Edge = { a: number; b: number }

const LINE = 2
/** The whole thread is drawn within this long (ms), however far it runs. */
const LONGEST = 320
const SHORTEST = 140
/** px per ms along a name's underline. */
const NAME_SPEED = 1.5

/**
 * A row's posters hang on the gutter under it, the next row's on the gutter over it, so two rows share one line.
 * A last row without a partner hangs on the line over it.
 */
export const hangsUp = (row: number, rows: number) => row % 2 === 1 || (row > 0 && row === rows - 1)

export function threadLines({
	cells,
	source,
	nameLines,
	connectName,
	trunkX,
	rowGap,
}: {
	/** The thread's posters, in the block's coordinates; `up`: the poster hangs on the gutter over it. */
	cells: readonly { id: string; box: Box; up: boolean }[]
	/** The poster the pull starts from; null: it starts from the name. */
	source: string | null
	/** The name's lines of text (one box a line). */
	nameLines: readonly Box[]
	/** The name sits beside the wall: the thread runs from it to the trunk. */
	connectName: boolean
	/** The vertical gutter the lines meet in. */
	trunkX: number
	rowGap: number
}): Drawn {
	const nodes: Node[] = []
	const edges: Edge[] = []
	const node = (n: Node) => nodes.push(n) - 1

	// The lines: one per gutter that posters hang on, from the trunk to the farthest poster.
	const lines = new Map<number, { y: number; cells: { id: string; box: Box }[] }>()
	for (const cell of cells) {
		const y = cell.up ? cell.box.top - rowGap / 2 : cell.box.bottom + rowGap / 2
		const key = Math.round(y)
		const line = lines.get(key) ?? { y, cells: [] }
		line.cells.push(cell)
		lines.set(key, line)
	}
	const trunk: number[] = []
	const ends = new Map<string, [number, number]>()
	for (const [, line] of lines) {
		const at = new Map<number, number>()
		const point = (x: number, isTrunk = false) => {
			const key = Math.round(x * 2)
			const found = at.get(key)
			if (found !== undefined) return found
			const index = node({ x, y: line.y, ...(isTrunk ? { trunk: true } : {}) })
			at.set(key, index)
			return index
		}
		trunk.push(point(trunkX, true))
		for (const cell of line.cells) ends.set(cell.id, [point(cell.box.left), point(cell.box.right)])
		const along = [...at.values()].sort((p, q) => nodes[p].x - nodes[q].x)
		for (let i = 0; i + 1 < along.length; i++) edges.push({ a: along[i], b: along[i + 1] })
	}

	// The name: the thread leaves from the end of its last line.
	const last = nameLines[nameLines.length - 1]
	let nameEnd: number | null = null
	if (connectName && last) {
		const y = last.bottom + LINE / 2
		nameEnd = node({ x: last.right, y })
		const t = node({ x: trunkX, y, trunk: true })
		trunk.push(t)
		edges.push({ a: nameEnd, b: t })
	}
	trunk.sort((p, q) => nodes[p].y - nodes[q].y)
	for (let i = 0; i + 1 < trunk.length; i++) edges.push({ a: trunk[i], b: trunk[i + 1] })

	// Loose ends: a piece that leads to the trunk and nowhere on.
	let live = edges
	for (;;) {
		const degree = new Map<number, number>()
		for (const edge of live) {
			degree.set(edge.a, (degree.get(edge.a) ?? 0) + 1)
			degree.set(edge.b, (degree.get(edge.b) ?? 0) + 1)
		}
		const loose = (index: number) => nodes[index].trunk === true && degree.get(index) === 1
		const kept = live.filter((edge) => !loose(edge.a) && !loose(edge.b))
		if (kept.length === live.length) break
		live = kept
	}

	// How far along the thread each point is from where the pull starts.
	const nameTime = nameLines.reduce((sum, line) => sum + (line.right - line.left) / NAME_SPEED, 0)
	const dist = new Map<number, number>()
	const sourceEnds = source ? ends.get(source) : undefined
	if (sourceEnds) for (const index of sourceEnds) dist.set(index, 0)
	else if (nameEnd !== null) dist.set(nameEnd, 0)
	else if (live.length) dist.set(live[0].a, 0)
	const length = (edge: Edge) =>
		Math.abs(nodes[edge.a].x - nodes[edge.b].x) + Math.abs(nodes[edge.a].y - nodes[edge.b].y)
	for (let changed = true; changed; ) {
		changed = false
		for (const edge of live) {
			const [da, db] = [dist.get(edge.a), dist.get(edge.b)]
			if (da !== undefined && db === undefined) {
				dist.set(edge.b, da + length(edge))
				changed = true
			} else if (db !== undefined && da === undefined) {
				dist.set(edge.a, db + length(edge))
				changed = true
			}
		}
	}
	const farthest = Math.max(1, ...dist.values())
	const total = Math.min(LONGEST, Math.max(SHORTEST, farthest / 2.4))
	const speed = farthest / total
	// A pull from the name: its underline is drawn first.
	const lead = sourceEnds ? 0 : Math.min(nameTime, 160)

	const segments: Segment[] = []
	for (const [i, edge] of live.entries()) {
		const [a, b] = [nodes[edge.a], nodes[edge.b]]
		const [da, db] = [dist.get(edge.a) ?? 0, dist.get(edge.b) ?? 0]
		const horizontal = Math.abs(a.y - b.y) < 0.5
		// The piece under the pulled poster itself grows from its middle.
		const pulled = sourceEnds !== undefined && da === 0 && db === 0
		// Otherwise from the end nearer the pull: its start when that end is also the smaller coordinate.
		const fromA = da <= db
		const aFirst = horizontal ? a.x <= b.x : a.y <= b.y
		segments.push({
			key: `e${i}`,
			x: horizontal ? Math.min(a.x, b.x) : a.x - LINE / 2,
			y: horizontal ? a.y - LINE / 2 : Math.min(a.y, b.y) - LINE / 2,
			w: horizontal ? Math.abs(a.x - b.x) : LINE,
			h: horizontal ? LINE : Math.abs(a.y - b.y) + LINE,
			axis: horizontal ? "x" : "y",
			origin: pulled ? "center" : fromA === aFirst ? "start" : "end",
			delay: pulled ? 0 : lead + Math.min(da, db) / speed,
			dur: pulled ? 140 : Math.max(30, length(edge) / speed),
		})
	}

	// The name's underline, a piece a line: drawn first when the pull starts there, last when it ends there.
	const reach = nameEnd !== null ? (dist.get(nameEnd) ?? 0) / speed : 0
	let before = 0
	for (const [i, line] of nameLines.entries()) {
		const width = line.right - line.left
		const dur = sourceEnds ? 140 : (width / Math.max(1, nameTime)) * lead
		segments.push({
			key: `n${i}`,
			x: line.left,
			y: line.bottom,
			w: width,
			h: LINE,
			axis: "x",
			origin: sourceEnds ? "end" : "start",
			delay: sourceEnds ? reach : before,
			dur: Math.max(30, dur),
		})
		before += dur
	}

	const arrive = new Map<string, number>()
	for (const [id, [left, right]] of ends) {
		if (id === source) arrive.set(id, 0)
		else arrive.set(id, lead + Math.min(dist.get(left) ?? 0, dist.get(right) ?? 0) / speed)
	}
	return { segments, arrive }
}
