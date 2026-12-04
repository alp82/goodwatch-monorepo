// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant c, "Pull a thread".
// The wall: blocks of posters with their threads' names beside them (above them on a narrow screen).
//
// - Pointing at a poster (a mouse), focusing it, or tapping it (a finger) lights its thread: the thread's posters
//   lift with its color around them, a thin line runs through the gutters from the name to each of them, and the
//   thread's name and line show in a tag by the poster. Pointing at a name does the same from the other end.
// - A click on a poster goes to the title, as everywhere on the site. The tag (or the name) follows the thread.
//   On a touch screen the first tap on a poster only selects it: its tag offers "See all of these" and
//   "Open <title>"; a second tap on the same poster follows the thread.
// - Without scripts the wall is posters that link to their titles and names that link to their real pages.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import {
	type CSSProperties,
	type MouseEvent,
	type RefObject,
	memo,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import { useProtoState } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { touchPointerNow } from "~/ui/title-actions/pointer"
import { ItemPoster, NoteLine, hrefOfItem } from "./ItemPoster"
import { barBottom, useBrowserLayoutEffect } from "./flip"
import { type Box, type Drawn, hangsUp, threadLines } from "./threadlines"
import type { Block, Thread, WallCell } from "./weave"

type Hot = {
	thread: string
	/** The poster the tag hangs by; null when the name is pointed at. */
	cell: string | null
	/** The tag hangs under the poster: there is no room over it. */
	below: boolean
	/** Selected by a tap: stays until a tap elsewhere. */
	pinned: boolean
}

/** The room a tag needs over or under its poster (px). */
const TAG_ROOM = 176
/** A phone's dock at the foot of the screen (px). */
const DOCK = 96

/**
 * Whether the tag hangs under its poster. It hangs where there is room on screen; of two sides with room, on the one
 * where it doesn't cover another poster of the same thread; and otherwise away from the gutter the poster's thread
 * line runs in.
 */
function tagBelow(cell: HTMLElement, thread: string, touch: boolean): boolean {
	const rect = cell.getBoundingClientRect()
	const roomAbove = rect.top - barBottom() >= TAG_ROOM
	const roomBelow = window.innerHeight - rect.bottom - (touch ? DOCK : 0) >= TAG_ROOM
	const away = getComputedStyle(cell).getPropertyValue("--c-dir").trim() === "-1"
	if (roomAbove !== roomBelow) return roomBelow
	const mates = [...(cell.parentElement?.querySelectorAll<HTMLElement>("[data-c-cell]") ?? [])]
		.filter((other) => other !== cell && other.dataset.cThread === thread)
		.map((other) => other.getBoundingClientRect())
		// The tag reaches about two posters to the side.
		.filter((other) => other.right > rect.left - rect.width && other.left < rect.right + rect.width)
	const covered = (side: "above" | "below") =>
		mates.some((other) =>
			side === "above"
				? other.bottom <= rect.top && rect.top - other.bottom < rect.height / 2
				: other.top >= rect.bottom && other.top - rect.bottom < rect.height / 2,
		)
	const [above, below] = [covered("above"), covered("below")]
	if (above !== below) return above
	return away
}

const plain = (event: MouseEvent) =>
	event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

const hueStyle = (hue: string, more: Record<string, string | number> = {}) =>
	({ "--c-hue": hue, ...more }) as CSSProperties

const px = (value: number) => Math.round(value * 10) / 10

export function Wall({
	blocks,
	rootRef,
	active,
	arrive,
	leaving,
	lead,
	onFollow,
}: {
	blocks: readonly Block[]
	rootRef: RefObject<HTMLDivElement>
	/** The wall is on show (not behind a followed thread). */
	active: boolean
	/** The posters come in: one after the other for a new deal, together when the wall comes back. */
	arrive: "deal" | "back" | null
	/** The thread being followed right now: it stays lit while the rest lets go. */
	leaving: string | null
	/** The thread whose posters glide back to the wall (they don't fade in with the rest). */
	lead: string | null
	onFollow: (thread: Thread) => void
}) {
	const [hot, setHot] = useState<Hot | null>(null)
	const [drawn, setDrawn] = useState<{ of: string; block: string; lines: Drawn } | null>(null)
	const timer = useRef<number | undefined>(undefined)
	const threads = useMemo(
		() =>
			new Map(
				blocks.flatMap((block) => block.threads.map((thread) => [thread.id, { thread, block: block.id }] as const)),
			),
		[blocks],
	)
	const lit = leaving ?? hot?.thread ?? null
	const litThread = lit ? threads.get(lit)?.thread : undefined
	useProtoState({ pointing: litThread?.label ?? "nothing" })

	const cancel = useCallback(() => {
		if (timer.current !== undefined) window.clearTimeout(timer.current)
		timer.current = undefined
	}, [])
	const point = useCallback(
		(next: Hot) => {
			cancel()
			setHot((now) => (now && now.thread === next.thread && now.cell === next.cell && now.pinned === next.pinned ? now : next))
		},
		[cancel],
	)
	// A short grace, so crossing a gutter from one poster to the next doesn't drop the thread in between.
	const release = useCallback(() => {
		cancel()
		timer.current = window.setTimeout(() => setHot((now) => (now?.pinned ? now : null)), 110)
	}, [cancel])
	useEffect(() => cancel, [cancel])
	// Behind a followed thread nothing stays lit.
	useEffect(() => {
		if (!active) {
			cancel()
			setHot(null)
		}
	}, [active, cancel])

	const follow = useRef(onFollow)
	follow.current = onFollow
	const followId = useCallback(
		(id: string) => {
			const entry = threads.get(id)
			if (entry) follow.current(entry.thread)
		},
		[threads],
	)

	const targetOf = (target: EventTarget | null, pinned = false): Hot | null => {
		if (!(target instanceof Element)) return null
		const cell = target.closest<HTMLElement>("[data-c-cell]")
		if (cell) {
			const { cThread: thread, cId: id } = cell.dataset
			if (!thread || !id || cell.dataset.cBlank !== undefined) return null
			return { thread, cell: id, below: tagBelow(cell, thread, pinned), pinned }
		}
		const name = target.closest<HTMLElement>("[data-c-name]")?.dataset.cName
		return name ? { thread: name, cell: null, below: false, pinned } : null
	}

	// A tap elsewhere lets a tapped poster go.
	const pinned = hot?.pinned ?? false
	useEffect(() => {
		if (!pinned) return
		const away = (event: PointerEvent) => {
			const target = event.target instanceof Element ? event.target : null
			if (target?.closest("[data-c-cell], [data-c-name]")) return
			setHot(null)
		}
		document.addEventListener("pointerdown", away)
		return () => document.removeEventListener("pointerdown", away)
	}, [pinned])

	// The thread's lines, measured from where its name and posters are right now.
	const source = hot?.cell ?? null
	useBrowserLayoutEffect(() => {
		const root = rootRef.current
		const entry = lit ? threads.get(lit) : undefined
		const blockEl = entry ? root?.querySelector<HTMLElement>(`[data-c-block="${entry.block}"]`) : null
		const gridEl = blockEl?.querySelector<HTMLElement>(".c-grid")
		if (!lit || !entry || !blockEl || !gridEl) {
			setDrawn(null)
			return
		}
		const origin = blockEl.getBoundingClientRect()
		const rel = (rect: DOMRect): Box => ({
			left: rect.left - origin.left,
			top: rect.top - origin.top,
			right: rect.right - origin.left,
			bottom: rect.bottom - origin.top,
		})
		// The rows of the block, to know which gutter each poster hangs on.
		const all = [...gridEl.querySelectorAll<HTMLElement>("[data-c-cell]")].map((element) => ({
			element,
			box: rel(element.getBoundingClientRect()),
		}))
		const tops = [...new Set(all.map((cell) => Math.round(cell.box.top)))].sort((a, b) => a - b)
		const cells = all
			.filter((cell) => cell.element.dataset.cThread === lit)
			.map((cell) => ({
				id: cell.element.dataset.cId ?? "",
				box: cell.box,
				up: hangsUp(tops.indexOf(Math.round(cell.box.top)), tops.length),
			}))
		const word = blockEl.querySelector<HTMLElement>(`[data-c-name="${lit}"] .c-name-word`)
		const nameLines = word ? [...word.getClientRects()].map(rel) : []
		const grid = rel(gridEl.getBoundingClientRect())
		const gridStyle = getComputedStyle(gridEl)
		const rowGap = Number.parseFloat(gridStyle.rowGap) || 0
		const columnGap = Number.parseFloat(gridStyle.columnGap) || 0
		const beside = nameLines.length > 0 && nameLines.every((line) => line.right < grid.left)
		const cellWidth = gridEl.firstElementChild?.getBoundingClientRect().width ?? 0
		const marginGap = Number.parseFloat(getComputedStyle(blockEl).columnGap) || 0
		const lines = threadLines({
			cells,
			source,
			nameLines,
			connectName: beside,
			trunkX: beside ? grid.left - marginGap / 2 : grid.left + cellWidth + columnGap / 2,
			rowGap,
		})
		setDrawn({ of: `${lit}|${source ?? ""}`, block: entry.block, lines })
	}, [lit, source, threads, rootRef])

	let running = 0
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: the wall listens for its posters and names
		<div
			ref={rootRef}
			className="c-wall"
			data-arrive={arrive ?? undefined}
			data-leaving={leaving ? "" : undefined}
			onPointerOver={(event) => {
				if (event.pointerType !== "mouse") return
				// Still on the poster (or its tag) that is lit: nothing to measure again.
				const over = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-c-cell]") : null
				if (over && hot && over.dataset.cId === hot.cell) return cancel()
				const next = targetOf(event.target)
				if (next) point(next)
				else release()
			}}
			onPointerLeave={(event) => {
				if (event.pointerType === "mouse") release()
			}}
			onFocus={(event) => {
				const next = targetOf(event.target)
				if (next && event.target.matches(":focus-visible")) point(next)
			}}
			onBlur={(event) => {
				if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))
					release()
			}}
			onClickCapture={(event) => {
				// A finger: the first tap on a poster selects it, the second follows its thread.
				if (!plain(event) || !touchPointerNow()) return
				const target = event.target instanceof Element ? event.target : null
				if (!target || target.closest(".c-tag, [data-c-name]")) return
				const next = targetOf(target, true)
				if (!next?.cell) return
				event.preventDefault()
				event.stopPropagation()
				if (hot?.pinned && hot.cell === next.cell) followId(next.thread)
				else point(next)
			}}
		>
			{blocks.map((block, blockIndex) => (
				<section key={block.id} className="c-block" data-c-block={block.id}>
					<ul className="c-names">
						{block.threads.map((thread) => (
							<li key={thread.id} className="min-w-0">
								<a
									href={thread.href}
									className="c-name"
									data-c-name={thread.id}
									data-lit={lit === thread.id ? "" : undefined}
									data-own={thread.door ? "" : undefined}
									data-personal={thread.personal ? "" : undefined}
									style={hueStyle(thread.hue)}
									onClick={(event) => {
										if (!plain(event)) return
										event.preventDefault()
										onFollow(thread)
									}}
								>
									<span className="c-name-eye">{thread.eyebrow}</span>
									<span className="c-name-word">{thread.label}</span>
									{thread.line ? <span className="c-name-line">{thread.line}</span> : null}
								</a>
							</li>
						))}
					</ul>
					<ul className="c-grid">
						{block.cells.map((cell, cellIndex) => {
							const index = running++
							const isLit = lit === cell.thread.id
							return (
								<Cell
									key={cell.id}
									cell={cell}
									index={Math.min(index, 40)}
									lit={isLit}
									anchor={!leaving && hot?.cell === cell.id}
									below={hot?.below ?? false}
									delay={isLit ? Math.round(drawn?.lines.arrive.get(cell.id) ?? 0) : 0}
									lead={lead === cell.thread.id}
									priority={blockIndex === 0 ? (cellIndex < 6 ? "high" : "eager") : undefined}
									onFollow={followId}
								/>
							)
						})}
					</ul>
					{drawn && drawn.block === block.id && litThread ? (
						<div key={drawn.of} className="c-lines" aria-hidden style={hueStyle(litThread.hue)}>
							{drawn.lines.segments.map((segment) => (
								<i
									key={segment.key}
									className="c-seg"
									data-axis={segment.axis}
									data-origin={segment.origin}
									style={
										{
											left: px(segment.x),
											top: px(segment.y),
											width: px(segment.w),
											height: px(segment.h),
											"--c-delay": `${Math.round(segment.delay)}ms`,
											"--c-dur": `${Math.round(segment.dur)}ms`,
										} as CSSProperties
									}
								/>
							))}
						</div>
					) : null}
				</section>
			))}
		</div>
	)
}

const Cell = memo(function Cell({
	cell,
	index,
	lit,
	anchor,
	below,
	delay,
	lead,
	priority,
	onFollow,
}: {
	cell: WallCell
	index: number
	lit: boolean
	anchor: boolean
	below: boolean
	delay: number
	lead: boolean
	priority: "eager" | "high" | undefined
	onFollow: (thread: string) => void
}) {
	return (
		<li
			className="c-cell"
			data-c-cell=""
			data-c-id={cell.id}
			data-c-thread={cell.thread.id}
			data-c-blank={cell.blank ? "" : undefined}
			data-lit={lit ? "" : undefined}
			data-anchor={anchor ? "" : undefined}
			data-lead={lead ? "" : undefined}
			style={hueStyle(cell.thread.hue, { "--c-i": index, "--c-d": `${delay}ms` })}
		>
			<div className="c-lift">
				<ItemPoster item={cell} priority={priority} />
			</div>
			{anchor ? <Tag cell={cell} below={below} onFollow={onFollow} /> : null}
		</li>
	)
})

/** The thread's name and line by the poster that was pointed at or tapped, and the way to all of it. */
function Tag({
	cell,
	below,
	onFollow,
}: {
	cell: WallCell
	below: boolean
	onFollow: (thread: string) => void
}) {
	const { thread } = cell
	const open = hrefOfItem(cell)
	const go = (event: MouseEvent) => {
		if (!plain(event)) return
		event.preventDefault()
		event.stopPropagation()
		onFollow(thread.id)
	}
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: the link inside is the keyboard's way; the click on the whole tag is a mouse's convenience
		<div className="c-tag" data-below={below ? "" : undefined} style={hueStyle(thread.hue)} onClick={go}>
			{cell.note ? <NoteLine note={cell.note} className="c-tag-note" /> : null}
			<p className="c-tag-eye">{thread.eyebrow}</p>
			<p className="c-tag-name">{thread.label}</p>
			{thread.line ? <p className="c-tag-line">{thread.line}</p> : null}
			<div className="c-tag-acts">
				<a href={thread.href} onClick={go} className={primaryButtonClass("pill", "c-tag-go")}>
					See all of these
					<ArrowRightIcon aria-hidden />
				</a>
				{open ? (
					<Link
						to={open}
						discover="none"
						className="c-tag-open"
						onClick={(event) => event.stopPropagation()}
					>
						<span>Open {cell.name}</span>
					</Link>
				) : null}
			</div>
		</div>
	)
}
