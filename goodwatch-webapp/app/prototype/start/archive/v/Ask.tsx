// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant v, "One screen": the question.
// A guest's rolled results as ONE row of bigger posters, every one the kit's LovePoster (the whole poster is the
// toggle, its small "i" opens the title). The prompt stands on the row's top edge, with "Show all" and the list's
// own page beside it.
// - The row is a rail: about six posters in one view on a wide screen, stepped a whole view at a time by the site's
//   own rail arrows (ui/start/browse/Rail `useRailNav`: a step never leaves a tiny last move; here the rail also
//   holds whole views only), two and a half on a phone, swiped. It loads more as it scrolls.
// - "Show all" opens the same list into a grid of rows, in place: the same posters, the same sizes on a wide screen.
//   What stands under it (the picks) moves down, and index.tsx keeps the picks in sight in a bar at the screen's foot.
// The row's height is fixed (v.css `--v-ph`), whatever it holds.
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from "react"
import { EndlessSentinel, LovePoster, type SparkTitle, recKey } from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { useRailNav } from "~/ui/start/browse/Rail"
import type { List } from "./Results"
import {
	AUTO_TITLES,
	GUEST_COLUMNS,
	GUEST_COLUMNS_PHONE,
	RAIL_BLANKS,
	RAIL_STEPS_FROM,
	RAIL_TITLES,
} from "./model"
import type { Taste } from "./taste"
import { warmPicks } from "./usePicks"

/** A view's posters at this width, and whether the rail is stepped; null until the browser says. */
function useView(): { per: number; stepped: boolean } | null {
	const [view, setView] = useState<{ per: number; stepped: boolean } | null>(null)
	useEffect(() => {
		const read = () => {
			const per = GUEST_COLUMNS.find(([query]) => window.matchMedia(query).matches)?.[1] ?? GUEST_COLUMNS_PHONE
			const stepped = window.matchMedia(RAIL_STEPS_FROM).matches
			setView((was) => (was && was.per === per && was.stepped === stepped ? was : { per, stepped }))
		}
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	return view
}

const at = (i: number) => ({ "--i": i }) as CSSProperties

export function Ask({
	list,
	turn,
	name,
	taste,
	open,
	onOpen,
	onLove,
	link,
	roll,
}: {
	list: List
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called. */
	name: string
	taste: Taste
	/** The whole list is open as a grid. */
	open: boolean
	onOpen: (open: boolean) => void
	/** A poster was tapped. */
	onLove: (title: SparkTitle) => void
	/** The list's own page, beside "Show all". */
	link: ReactNode
	/** The roll, beside the list's name, for while the dice is out of sight (a wide screen). */
	roll: ReactNode
}) {
	const view = useView()
	const per = view?.per ?? null
	const titles = list.titles
	const waiting = titles.length === 0 && list.loading

	// The rail: whole views only where it is stepped, so every step is a full one.
	let railCount = Math.min(titles.length, RAIL_TITLES)
	if (view?.stepped && per && railCount > per) railCount = Math.floor(railCount / per) * per

	// Opened, the list grows by itself for a while; then one button asks for more. While it waits there, the grid
	// ends on a whole row.
	const [more, setMore] = useState({ id: list.id, upTo: AUTO_TITLES })
	const upTo = more.id === list.id ? more.upTo : AUTO_TITLES
	const paused = open && list.hasMore && titles.length >= upTo
	const gridCount = paused && per ? Math.floor(titles.length / per) * per : titles.length
	const shown = titles.slice(0, open ? gridCount : railCount)
	const canOpen = list.hasMore || titles.length > (per ?? 6)

	// The rail's arrows (the site's), and its growth: more is read two views before its end.
	const nav = useRailNav()
	const rail = useRef<HTMLUListElement | null>(null)
	const navRef = nav.ref
	const setRail = useCallback(
		(el: HTMLUListElement | null) => {
			rail.current = el
			navRef(el)
		},
		[navRef],
	)
	const latest = useRef({ open, list, count: titles.length })
	latest.current = { open, list, count: titles.length }
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new list is a new rail (the list is keyed by its id)
	useEffect(() => {
		const el = rail.current
		if (!el) return
		const onScroll = () => {
			const now = latest.current
			if (now.open || !now.list.hasMore || now.count >= RAIL_TITLES) return
			if (el.scrollWidth - el.clientWidth - el.scrollLeft < el.clientWidth * 2) now.list.loadMore()
		}
		el.addEventListener("scroll", onScroll, { passive: true })
		return () => el.removeEventListener("scroll", onScroll)
	}, [list.id])
	// A longer rail: the arrows read its end again (they follow the rail's scrolling).
	const railSize = open ? 0 : shown.length
	useEffect(() => {
		if (railSize) rail.current?.dispatchEvent(new Event("scroll"))
	}, [railSize])
	// Folded again, the rail starts at its first poster.
	useEffect(() => {
		if (!open) rail.current?.scrollTo({ left: 0 })
	}, [open])

	// A pointer resting on a poster reads its picks ahead, so the tap is answered at once.
	const rest = useRef(0)
	useEffect(() => () => window.clearTimeout(rest.current), [])
	const onRest = (title: SparkTitle, type: string) => {
		window.clearTimeout(rest.current)
		if (type !== "mouse") return
		rest.current = window.setTimeout(() => warmPicks(recKey(title)), 160)
	}

	return (
		<div className="v-ask" data-v-ask {...(open ? { "data-open": "" } : {})}>
			<div className="v-bar v-ask-bar" data-v-askbar>
				<h2 id="v-ask-title" className="v-prompt">
					<HeartIcon aria-hidden />
					Tap the ones you loved
				</h2>
				<span className="v-prompt-of" aria-hidden>
					{name}
				</span>
				{roll}
				<span className="v-ask-acts">
					{canOpen && (
						<button
							type="button"
							className="v-ask-show"
							aria-expanded={open}
							aria-controls="v-ask-list"
							data-v-show
							onClick={() => onOpen(!open)}
						>
							{open ? "Show less" : "Show all"}
							<ChevronDownIcon aria-hidden />
						</button>
					)}
					{link}
				</span>
			</div>

			<div className="v-rail-box">
				{waiting ? (
					<ul key={list.id} className="v-rail" aria-busy aria-label={name}>
						{Array.from({ length: RAIL_BLANKS }, (_, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: identical places that wait
							<li key={i} aria-hidden>
								<div className="v-blank" />
							</li>
						))}
					</ul>
				) : shown.length > 0 ? (
					<ul
						key={list.id}
						ref={setRail}
						id="v-ask-list"
						className="v-rail"
						aria-labelledby="v-ask-title"
						aria-busy={list.loading || undefined}
						data-v-rail={list.id}
						{...(open ? { "data-open": "" } : {})}
						{...(turn > 0 ? { "data-roll": turn } : {})}
					>
						{shown.map((title, i) => (
							<li
								key={recKey(title)}
								style={at(i)}
								onPointerEnter={(event) => onRest(title, event.pointerType)}
								onPointerLeave={() => window.clearTimeout(rest.current)}
								{...(open && per && i >= per ? { "data-rest": "" } : {})}
							>
								<LovePoster
									title={title}
									loved={taste.isLoved(title)}
									onToggle={() => onLove(title)}
									priority={i < 6}
								/>
							</li>
						))}
					</ul>
				) : (
					<div key={list.id} className="v-grid-empty">
						<p className="v-rail-none">
							{list.failed ? "Couldn’t load these just now. Roll again for another list." : "Nothing here yet. Roll again."}
						</p>
					</div>
				)}
				{!open && !waiting && shown.length > 0 && (
					<>
						<button
							type="button"
							aria-label={`Previous: ${name}`}
							disabled={nav.atStart}
							onClick={() => nav.step(-1)}
							className="sb-arrow sb-edge sb-prev"
						>
							<ChevronLeftIcon aria-hidden />
						</button>
						<button
							type="button"
							aria-label={`Next: ${name}`}
							disabled={nav.atEnd}
							onClick={() => nav.step(1)}
							className="sb-arrow sb-edge sb-next"
						>
							<ChevronRightIcon aria-hidden />
						</button>
					</>
				)}
			</div>

			{open && (
				<>
					{list.hasMore && !paused && <EndlessSentinel onReach={list.loadMore} margin="700px" />}
					<div className="v-foot" aria-live="polite">
						{list.failed ? (
							<>
								<span>Couldn’t load more of these.</span>
								<PrimaryButton variant="outline" className="h-10 px-5 text-sm" onClick={list.loadMore}>
									Try again
								</PrimaryButton>
							</>
						) : paused ? (
							<PrimaryButton
								variant="outline"
								className="h-11 px-6 text-sm"
								data-v-more
								onClick={() => {
									setMore({ id: list.id, upTo: upTo + AUTO_TITLES })
									list.loadMore()
								}}
							>
								Show more
							</PrimaryButton>
						) : list.hasMore ? (
							<span>{list.loading ? "Loading more" : ""}</span>
						) : (
							<span>That’s all of them.</span>
						)}
					</div>
				</>
			)}
		</div>
	)
}
