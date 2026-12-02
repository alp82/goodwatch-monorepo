// PROTOTYPE (start page, round 1, variant a "The wall") - throwaway, never merge.
// The wall: the page's short header (the H1, one sentence, the dice and the Discover link) and under it a mosaic of
// tiles. Choosing a tile opens it in place (Panel.tsx): the tile grows to the wall's width with the spark's full
// results, the rows after it move out of the way, the rows before it stay. The dice deals again: the tiles leave in
// a wave and the new ones come in the same way. "#open=<id>" in the address mirrors the open tile, so the browser's
// Back closes it and lands on the wall where the visitor left it.
import { useLocation, useNavigate } from "@remix-run/react"
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import { flushSync } from "react-dom"
import {
	DiscoverLink,
	type Spark,
	useProtoState,
	useSparkResults,
	useSparks,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { PageTitle } from "~/ui/heading"
import { Panel } from "./Panel"
import { Tile } from "./Tile"
import {
	WALL_HASH,
	WALL_SPARKS,
	type TilePoster,
	type WallItem,
	type WallRow,
	buildWall,
	neighborsOf,
	openHash,
	openIdOf,
	pickPosters,
	withoutTile,
} from "./layout"
import { labelOf } from "./look"
import { canTransition, flyingIds, nameFlying, reducedMotion, viewTransition } from "./motion"

/** A re-deal: the old tiles' wave out, then the new tiles' wave in (a.css has the same numbers). */
const OUT_MS = 380
const IN_MS = 1100

const escape = (id: string) =>
	typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "\\$&")

const scrollTo = (top: number) => window.scrollTo({ top, behavior: "instant" })

function Die({ turns }: { turns: number }) {
	return (
		<svg
			aria-hidden
			viewBox="0 0 20 20"
			className="a-die"
			style={{ transform: `rotate(${turns * 180}deg)` }}
		>
			<rect x="2" y="2" width="16" height="16" rx="4" fill="currentColor" />
			<g style={{ fill: "var(--a-pip)" }}>
				<circle cx="6.6" cy="6.6" r="1.5" />
				<circle cx="13.4" cy="6.6" r="1.5" />
				<circle cx="10" cy="10" r="1.5" />
				<circle cx="6.6" cy="13.4" r="1.5" />
				<circle cx="13.4" cy="13.4" r="1.5" />
			</g>
		</svg>
	)
}

export function Wall({
	sparks: first,
	seed,
	band,
	intro,
	children,
}: {
	sparks: Spark[]
	seed: string
	/** A member's own lists: the wall's first row. */
	band: WallItem[]
	/** The one sentence under the H1. */
	intro: string
	/** What follows the wall (How it works, Where to start). */
	children?: ReactNode
}) {
	const deal = useSparks(first, seed)
	// The deal on the wall: a new one waits until the old tiles have left.
	const [shown, setShown] = useState({ sparks: first, seed })
	const [phase, setPhase] = useState<"idle" | "out" | "in">("idle")
	const [rolls, setRolls] = useState(0)
	const outUntil = useRef(0)
	useEffect(() => {
		if (deal.seed === shown.seed) return
		const wait = Math.max(0, outUntil.current - performance.now())
		const timer = window.setTimeout(() => {
			setShown({ sparks: deal.sparks, seed: deal.seed })
			setPhase(reducedMotion() ? "idle" : "in")
		}, wait)
		return () => window.clearTimeout(timer)
	}, [deal.seed, deal.sparks, shown.seed])
	useEffect(() => {
		if (phase !== "in") return
		const timer = window.setTimeout(() => setPhase("idle"), IN_MS)
		return () => window.clearTimeout(timer)
	}, [phase])
	useEffect(() => {
		if (deal.failed) setPhase("idle")
	}, [deal.failed])

	const sparkItems = useMemo<WallItem[]>(
		() =>
			shown.sparks
				.slice(0, WALL_SPARKS)
				.map((spark) => ({ type: "spark", id: spark.id, spark })),
		[shown.sparks],
	)
	const rows = useMemo(() => buildWall(band, sparkItems, shown.seed), [band, sparkItems, shown.seed])
	const posters = useMemo(() => pickPosters(rows), [rows])
	const placed = useMemo(() => rows.flatMap((row) => row.tiles), [rows])
	const items = useMemo(() => placed.map((tile) => tile.item), [placed])

	const [openId, setOpenId] = useState<string | null>(null)
	const [plain, setPlain] = useState(false)
	const open = placed.find((tile) => tile.item.id === openId) ?? null
	const openSpark = open?.item.type === "spark" ? open.item.spark : null
	const results = useSparkResults(openSpark?.id ?? null, openSpark?.titles)
	const openRow = open ? rows.findIndex((row) => row.tiles.includes(open)) : -1
	// Under endless results the rest of the wall is out of reach; under a list that ends, it follows.
	const tail = open ? open.item.type === "list" || !results.hasMore : true
	const neighbors = useMemo(() => (open ? neighborsOf(open.item, items) : []), [open, items])

	useProtoState({
		deal: shown.seed,
		tiles: placed.length,
		open: open ? labelOf(open.item) : "none",
		shown: openSpark ? results.titles.length : open?.item.type === "list" ? open.item.door.titles.length : 0,
		more: openSpark ? results.hasMore : false,
	})

	const wall = useRef<HTMLDivElement>(null)
	const openRef = useRef(openId)
	openRef.current = openId
	const postersRef = useRef(posters)
	postersRef.current = posters
	const itemsRef = useRef(items)
	itemsRef.current = items
	/** Where the visitor left the wall. */
	const wallY = useRef(0)

	// The address mirrors the open tile.
	const location = useLocation()
	const navigate = useNavigate()
	const place = useRef(location)
	place.current = location
	/** We put an entry in the history for the open tile (so closing goes back to the wall's entry). */
	const pushed = useRef(false)
	/** The hash this component is about to set itself; `undefined`: none. */
	const expected = useRef<string | null | undefined>(undefined)
	const go = useCallback(
		(hash: string, replace: boolean) =>
			navigate(
				{ pathname: place.current.pathname, search: place.current.search, hash },
				{ replace, preventScrollReset: true },
			),
		[navigate],
	)

	/**
	 * Brings the open panel under the site header, unless it already starts in the upper part of the screen (a tile
	 * near the top grows where it is and the page doesn't move).
	 */
	const toPanel = useCallback((always = false) => {
		const panel = wall.current?.querySelector<HTMLElement>("[data-a-open]")
		if (!panel) return null
		const margin = Number.parseFloat(getComputedStyle(panel).scrollMarginTop) || 0
		const top = panel.getBoundingClientRect().top
		if (always || top < margin - 4 || top > window.innerHeight * 0.42)
			scrollTo(top + window.scrollY - margin)
		return panel
	}, [])

	const openTile = useCallback(
		(id: string) => {
			const fromWall = openRef.current === null
			if (openRef.current === id) return
			// The wall's entry first (with the wall's scroll position), then the open tile's.
			expected.current = id
			if (fromWall) {
				wallY.current = window.scrollY
				// A hash on the wall's entry too: going back to an address without one would ask the server again.
				if (!place.current.hash) go(WALL_HASH, true)
				go(openHash(id), false)
				pushed.current = true
			} else go(openHash(id), true)

			const tile = fromWall
				? wall.current?.querySelector(`[data-a-tile="${escape(id)}"]`)
				: null
			const ids = flyingIds(tile)
			const undoOld = nameFlying(tile)
			let undoNew = () => {}
			setPlain(!canTransition())
			viewTransition(() => {
				flushSync(() => setOpenId(id))
				expected.current = undefined
				undoOld()
				undoNew = nameFlying(toPanel(), ids)
			}).then(() => undoNew())
		},
		[go, toPanel],
	)

	/**
	 * Back to the wall where the visitor left it, the panel shrinking into its tile. `stay` (a re-deal with a tile
	 * open) closes at once and leaves the page where it is.
	 */
	const closeTile = useCallback(
		(stay = false) => {
			const id = openRef.current
			if (!id) return
			if (stay) {
				const y = window.scrollY
				flushSync(() => setOpenId(null))
				scrollTo(Math.min(y, wallY.current))
				pushed.current = false
				go(WALL_HASH, true)
				return
			}
			// The posters the tile will show fly back from the results.
			const ids = new Set((postersRef.current.get(id) ?? []).map((poster) => poster.id))
			ids.add("label")
			const undoOld = nameFlying(wall.current?.querySelector("[data-a-open]"), ids)
			let undoNew = () => {}
			viewTransition(() => {
				flushSync(() => setOpenId(null))
				scrollTo(wallY.current)
				undoOld()
				undoNew = nameFlying(wall.current?.querySelector(`[data-a-tile="${escape(id)}"]`))
			}).then(() => undoNew())
			if (pushed.current) {
				pushed.current = false
				navigate(-1)
			} else go(WALL_HASH, true)
		},
		[go, navigate],
	)

	// The browser's Back and Forward (or an address that came with a tile open): follow the hash, without motion.
	const hashId = openIdOf(location.hash)
	const follow = useRef(false)
	useEffect(() => {
		if (hashId === openRef.current) return
		if (expected.current !== undefined && hashId === expected.current) return
		pushed.current = false
		if (!hashId) return setOpenId(null)
		if (!itemsRef.current.some((item) => item.id === hashId)) return
		follow.current = true
		setPlain(true)
		setOpenId(hashId)
	}, [hashId])
	useEffect(() => {
		if (!openId || !follow.current) return
		follow.current = false
		toPanel(true)
	}, [openId, toPanel])
	// A tile that left the wall (a new deal from the server) can't stay open.
	useEffect(() => {
		if (openId && !open) setOpenId(null)
	}, [openId, open])

	// Escape closes the open tile, unless something of the site's own is open over it.
	useEffect(() => {
		if (!openId) return
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return
			if (document.querySelector("[role='dialog'], [data-title-popup]")) return
			closeTile()
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [openId, closeTile])

	const kept = shown.sparks.filter((spark) => spark.personal).length
	const roll = (toTop = false) => {
		if (deal.loading || phase === "out") return
		if (openRef.current) closeTile(true)
		setRolls((n) => n + 1)
		if (!reducedMotion()) {
			setPhase("out")
			outUntil.current = performance.now() + OUT_MS
		}
		deal.shuffle({ count: Math.max(1, WALL_SPARKS - kept) })
		if (toTop)
			wall.current?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "instant" : "smooth" })
	}

	const phaseOf = (item: WallItem) =>
		phase === "idle" || item.type === "list" || item.spark.personal ? null : phase
	const row = (line: WallRow, at: number) => (
		<Row
			key={line.key}
			row={line}
			posters={posters}
			phaseOf={phaseOf}
			onOpen={openTile}
			first={at < 2}
		/>
	)

	return (
		<>
			<div className="a-main">
			<header className="a-top">
				<div className="a-top-words">
					<PageTitle className="a-h1">Find something to watch</PageTitle>
					<p className="a-intro">{intro}</p>
				</div>
				<div className="a-top-acts">
					<PrimaryButton
						data-a-roll
						onClick={() => roll()}
						aria-disabled={deal.loading || phase === "out"}
						className="a-roll"
					>
						<Die turns={rolls} />
						Roll again
					</PrimaryButton>
					<DiscoverLink />
				</div>
			</header>
			<p className="a-fail" aria-live="polite">
				{deal.failed ? "Couldn't deal a new wall just now. Try again." : ""}
			</p>

			<div ref={wall} className="a-wall" data-a-wall={shown.seed} data-phase={phase}>
				{rows.map((line, at) => {
					if (!open || at < openRow) return row(line, at)
					if (at > openRow) return tail ? row(line, at) : null
					const mates = tail ? withoutTile(line, open.item.id) : null
					return [
						<Panel
							key={`open:${open.item.id}`}
							placed={open}
							neighbors={neighbors}
							results={openSpark ? results : null}
							plain={plain}
							onClose={() => closeTile()}
							onHop={openTile}
						/>,
						mates ? row(mates, at) : null,
					]
				})}
			</div>

			{open ? null : (
				<div className="a-again">
					<p>Nothing for tonight?</p>
					<PrimaryButton variant="outline" onClick={() => roll(true)} className="a-again-roll" data-a-roll-again>
						<Die turns={rolls} />
						Roll a new wall
					</PrimaryButton>
				</div>
			)}
			</div>
			{/* Under endless results the rest of the page is out of the way too. */}
			<div hidden={Boolean(openSpark && results.hasMore)}>{children}</div>
		</>
	)
}

function Row({
	row,
	posters,
	phaseOf,
	onOpen,
	first,
}: {
	row: WallRow
	posters: ReadonlyMap<string, TilePoster[]>
	phaseOf: (item: WallItem) => "out" | "in" | null
	onOpen: (id: string) => void
	first: boolean
}) {
	const tile = (placed: WallRow["tiles"][number]) => (
		<Tile
			key={placed.item.id}
			placed={placed}
			posters={posters.get(placed.item.id) ?? []}
			onOpen={onOpen}
			phase={phaseOf(placed.item)}
			first={first}
		/>
	)
	if (row.block) {
		const [lead, ...stack] = row.tiles
		return (
			<div className={`a-row a-row--block a-row--${row.block}`}>
				{tile(lead)}
				<div className="a-stack">{stack.map(tile)}</div>
			</div>
		)
	}
	return <div className={`a-row ${row.band ? "a-row--band" : ""}`}>{row.tiles.map(tile)}</div>
}
