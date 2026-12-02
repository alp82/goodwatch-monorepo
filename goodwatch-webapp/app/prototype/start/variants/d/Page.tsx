// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant d, "The room deals": the page.
//
// - The painted room stays the stage. Where the search field and "Any mood" hung there is the heading, one line and
//   the dice. In front of the sofa lies a hand of five cards: each a spark with its name, its line and three of its
//   posters. A member's hand leads with two of their own sparks.
// - Choosing a card lights the room in the spark's color, puts its titles on the room's shelf, folds the hand into a
//   slim row and raises the spark's whole list right under the room (the page scrolls just enough for the first row).
//   The row hops between the cards of the hand; the list swaps in place. The address carries the choice in its hash.
// - "Deal again" gathers the hand and deals five new cards. The first two re-deals come from the loader's own deal,
//   so they answer at once.
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type Spark,
	type SparkResponse,
	type StartVariantProps,
	useProtoState,
	useSparkResults,
} from "~/prototype/start/kit"
import { PageTitle } from "~/ui/heading"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { Doors } from "~/ui/start/member/Doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { Card, DealButton } from "./Card"
import { Room } from "./Room"
import { Open } from "./Sheet"
import { fansOf, gradeOf, hashOfSpark, idOf, reducedMotion, shelfOf, sparkInHash } from "./model"
import { useHand } from "./useHand"

/** The site header's height: what pins under it starts here. */
const HEADER = 64
/** How long the hand takes to gather before the next one is dealt (d.css, `d-gather`). */
const GATHER_MS = 330

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect

/** Where an element's box starts inside `root`, without any transform on the way (offsets, not what is drawn). */
function placeIn(element: HTMLElement, root: HTMLElement) {
	let x = 0
	let y = 0
	let node: HTMLElement | null = element
	while (node && node !== root) {
		x += node.offsetLeft
		y += node.offsetTop
		node = node.offsetParent as HTMLElement | null
	}
	return { x, y }
}

export function Page({
	sparks,
	seed,
	titles,
	browse,
	member,
	own,
}: StartVariantProps & {
	/** A member's start with the lists that come later filled in; null for a guest. */
	member: MemberStartData | null
	/** The member's titles the server already knew (the doors under the room show them): the cards avoid them. */
	own: ReadonlySet<string>
}) {
	const hand = useHand(sparks, seed)
	const [chosenId, setChosenId] = useState<string | null>(null)
	const chosen = hand.sparks.find((spark) => spark.id === chosenId) ?? null
	const [peek, setPeek] = useState<Spark | null>(null)
	const [gathering, setGathering] = useState(false)
	const page = useRef<HTMLDivElement>(null)
	const open = useRef<HTMLDivElement>(null)
	const list = useRef<HTMLUListElement>(null)

	// ---- the posters: nothing twice on the screen
	const fans = useMemo(() => fansOf(hand.sparks, own), [hand.sparks, own])
	// The chosen spark's whole list (the sheet draws it; the room's shelf shows titles from further down it).
	const results = useSparkResults(chosen?.id ?? null, chosen?.titles)
	const deep = results.titles.slice(0, 40)
	const deepKey = deep.map(idOf).join(" ")
	const waiting = results.loading && results.titles.length < 24
	const lastShelf = useRef<ShelfTitle[]>([])
	const shelf = useMemo(() => {
		const rest: readonly ShelfTitle[] = member ? memberShelf(member, titles) : titles
		const onCards = new Set([...fans.values()].flat().map(idOf))
		return shelfOf(chosen, deep, waiting, rest, onCards, 12) ?? lastShelf.current
		// `deep` is named by its key.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [member, titles, fans, chosen, deepKey, waiting])
	lastShelf.current = shelf

	// ---- the address
	const address = useCallback((id: string | null) => {
		const next = window.location.pathname + window.location.search + (id ? hashOfSpark(id) : "")
		window.history.replaceState(window.history.state, "", next)
	}, [])

	// ---- the room's light follows the card under the pointer, a moment late; a chosen card keeps it
	const peekTimer = useRef(0)
	useEffect(() => () => window.clearTimeout(peekTimer.current), [])
	const onPeek = useCallback((spark: Spark | null) => {
		window.clearTimeout(peekTimer.current)
		peekTimer.current = window.setTimeout(() => setPeek(spark), spark ? 150 : 260)
	}, [])

	// ---- choosing
	const flight = useRef<{ ghost: HTMLElement; x: number; y: number; words: number } | null>(null)
	const settle = useRef(false)
	const byKeyboard = useRef(false)
	const choose = (spark: Spark, card?: HTMLElement) => {
		// A hand that is being gathered is on its way out.
		if (spark.id === chosenId || gathering) return
		const root = page.current
		// The card itself goes down into the sheet's heading: a copy of it flies there (the hand folds away under it).
		if (card && root && !chosenId && !reducedMotion()) {
			const from = card.getBoundingClientRect()
			const base = root.getBoundingClientRect()
			const ghost = card.cloneNode(true) as HTMLElement
			ghost.removeAttribute("data-d-card")
			ghost.removeAttribute("data-start-obstacle")
			ghost.setAttribute("aria-hidden", "true")
			ghost.tabIndex = -1
			ghost.classList.add("d-ghost")
			const x = from.left - base.left + (from.width - card.offsetWidth) / 2
			const y = from.top - base.top + (from.height - card.offsetHeight) / 2
			Object.assign(ghost.style, {
				left: `${x}px`,
				top: `${y}px`,
				width: `${card.offsetWidth}px`,
				height: `${card.offsetHeight}px`,
			})
			const words = card.querySelector<HTMLElement>(".d-card-words")
			flight.current = { ghost, x, y, words: words?.offsetTop ?? 0 }
		}
		settle.current = !chosenId
		byKeyboard.current = !!card?.matches(":focus-visible")
		window.clearTimeout(peekTimer.current)
		setPeek(null)
		setChosenId(spark.id)
		address(spark.id)
	}

	// Once the sheet is there: the copy flies into its heading, and the page scrolls just enough for the first row.
	useIsoLayoutEffect(() => {
		const root = page.current
		const box = open.current
		const fly = flight.current
		flight.current = null
		if (!chosenId || !root || !box) return
		if (fly) {
			const words = box.querySelector<HTMLElement>("[data-d-words]")
			if (words) {
				const to = placeIn(words, root)
				root.appendChild(fly.ghost)
				const dx = to.x - fly.x - 14
				const dy = to.y - fly.y - fly.words
				const tilt = fly.ghost.style.getPropertyValue("--d-tilt") || "0deg"
				fly.ghost
					.animate(
						[
							{ transform: `translate(0, 0) rotate(${tilt})`, opacity: 1 },
							{ transform: `translate(${dx * 0.9}px, ${dy * 0.86}px) rotate(0deg) scale(0.97)`, opacity: 1, offset: 0.62 },
							{ transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(0.94)`, opacity: 0 },
						],
						{ duration: 520, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)", fill: "forwards" },
					)
					.finished.catch(() => {})
					.then(() => fly.ghost.remove())
			}
		}
		if (!settle.current) {
			// Hopping to another card deep in a list: its list starts at its start.
			const top = box.getBoundingClientRect().top
			if (top < HEADER - 4)
				window.scrollTo({ top: window.scrollY + top - HEADER - 8, behavior: reducedMotion() ? "auto" : "smooth" })
			return
		}
		settle.current = false
		// The keyboard goes along: from the card (now folded away) to its name in the row.
		if (byKeyboard.current) box.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true })
		byKeyboard.current = false
		const first = box.querySelector<HTMLElement>("[data-d-grid] > li")
		const boxTop = placeIn(box, root).y + root.getBoundingClientRect().top + window.scrollY
		const rowBottom = first
			? placeIn(first, root).y + first.offsetHeight + root.getBoundingClientRect().top + window.scrollY
			: boxTop + 420
		// The phone's dock and the prototype switcher stand over the screen's foot.
		const foot = window.innerWidth < 1024 ? 136 : 64
		const want = Math.min(boxTop - HEADER - 8, rowBottom + foot - window.innerHeight)
		if (want > window.scrollY + 4)
			window.scrollTo({ top: want, behavior: reducedMotion() ? "auto" : "smooth" })
	}, [chosenId])

	const toHand = () => {
		const top = (page.current?.getBoundingClientRect().top ?? 0) + window.scrollY - HEADER
		if (window.scrollY > top + 8)
			window.scrollTo({ top: Math.max(0, top), behavior: reducedMotion() ? "auto" : "smooth" })
	}
	const back = useRef<string | null>(null)
	const close = () => {
		// The keyboard returns to the card that was open.
		if (open.current?.contains(document.activeElement)) back.current = chosenId
		setChosenId(null)
		address(null)
		toHand()
	}
	useEffect(() => {
		const id = back.current
		back.current = null
		if (chosenId || !id) return
		const cards = page.current?.querySelectorAll<HTMLElement>("[data-d-card]") ?? []
		for (const card of cards) if (card.dataset.dCard === id) card.focus({ preventScroll: true })
	}, [chosenId])

	// ---- a shared address: the spark in the hash opens (it joins the hand when it isn't in it)
	const put = hand.put
	const inHand = useRef(hand.sparks)
	inHand.current = hand.sparks
	useEffect(() => {
		let request: AbortController | null = null
		const read = () => {
			request?.abort()
			const id = sparkInHash(window.location.hash)
			if (!id) {
				// The hash was taken out by hand: back to the hand.
				if (!window.location.hash) setChosenId(null)
				return
			}
			if (inHand.current.some((spark) => spark.id === id)) {
				settle.current = true
				setChosenId(id)
				return
			}
			const controller = new AbortController()
			request = controller
			fetch(`/prototype/start-spark?id=${encodeURIComponent(id)}&page=1`, { signal: controller.signal })
				.then((response) => (response.ok ? (response.json() as Promise<SparkResponse>) : null))
				.then((data) => {
					if (controller.signal.aborted || !data?.spark) return
					put(data.spark)
					settle.current = true
					setChosenId(id)
				})
				.catch(() => {})
		}
		if (window.location.hash) read()
		window.addEventListener("hashchange", read)
		return () => {
			request?.abort()
			window.removeEventListener("hashchange", read)
		}
	}, [put])

	// ---- dealing
	const timer = useRef(0)
	useEffect(() => () => window.clearTimeout(timer.current), [])
	const dealNow = hand.deal
	const deal = () => {
		if (gathering || hand.busy) return
		window.clearTimeout(peekTimer.current)
		setPeek(null)
		toHand()
		if (list.current) list.current.scrollLeft = 0
		// From a list, the hand comes back already dealt; in the room, the cards on show are gathered first.
		if (chosenId || reducedMotion()) {
			setChosenId(null)
			address(null)
			dealNow()
			return
		}
		setGathering(true)
		timer.current = window.setTimeout(() => {
			dealNow()
			setGathering(false)
		}, GATHER_MS)
	}

	const lit = chosen ?? (gathering ? null : peek)
	const night = chosen ? 0.03 : lit ? 0.1 : 0.22

	useProtoState({
		hand: hand.sparks.map((spark) => spark.label).join(" / "),
		chosen: chosen?.label ?? "none",
		deals: hand.turn,
	})

	const ownCards = hand.sparks.filter((spark) => spark.personal).length
	const away = gathering || hand.busy
	return (
		<div className="d-page" ref={page} {...(member ? { "data-member": "" } : {})}>
			<Room grade={gradeOf(lit)} night={night} shelf={shelf} chosen={!!chosen} labelledBy="d-title">
				<header className="d-head">
					<div aria-hidden className="d-pool" />
					<div className="d-head-words" data-start-obstacle="">
						<PageTitle id="d-title" className="d-title">
							Find something to watch
						</PageTitle>
						<p className="d-sub">
							<span>
								{hand.sparks.length === 0
									? "The cards are still being shuffled."
									: ownCards > 0
										? `${ownCards === 1 ? "One" : "Two"} from your taste, ${ownCards === 1 ? "four" : "three"} wild cards.`
										: "Five ideas for tonight: moods, tropes, styles, eras."}
							</span>{" "}
							<span>
								{hand.sparks.length === 0
									? "Deal again in a moment."
									: ownCards > 0
										? "Pick one and its whole list opens."
										: "Pick a card and its whole list opens, one score on every title."}
							</span>
						</p>
					</div>
					<div className="d-actions" data-start-obstacle="">
						<DealButton turn={hand.turn} busy={away} onDeal={deal} />
						<span className="d-discover">
							<DiscoverLink>
								<span className="max-sm:hidden">Search by anything in Discover</span>
								<span className="sm:hidden">Search in Discover</span>
							</DiscoverLink>
						</span>
					</div>
					{hand.failed && (
						<p className="d-failed" role="status">
							Couldn't deal a new hand. Try again.
						</p>
					)}
				</header>

				<div
					className="d-hand"
					{...(away ? { "data-away": "" } : {})}
					{...(chosen ? { inert: "", "aria-hidden": true } : {})}
				>
					<ul
						key={hand.turn}
						ref={list}
						className="d-hand-list"
						aria-label="Tonight's hand"
						{...(hand.turn > 0 ? { "data-dealt": "" } : {})}
					>
						{hand.sparks.map((spark, i) => (
							<li key={spark.id} className="d-slot" style={{ "--i": i } as CSSProperties}>
								<Card
									spark={spark}
									posters={fans.get(spark.id) ?? []}
									index={i}
									obstacle={!chosen}
									onChoose={choose}
									onPeek={onPeek}
								/>
							</li>
						))}
					</ul>
				</div>
			</Room>

			{chosen && (
				<Open
					box={open}
					hand={hand.sparks}
					chosen={chosen}
					results={results}
					turn={hand.turn}
					busy={away}
					onChoose={choose}
					onClose={close}
					onDeal={deal}
				/>
			)}

			{member && (
				<div className="d-doors">
					<Doors data={member} />
				</div>
			)}
			<div className="d-after">
				{member ? (
					<>
						<StartBrowse data={browse} />
						<HowItWorksCorner />
					</>
				) : (
					<>
						<HowItWorksCorner />
						<StartBrowse data={browse} />
					</>
				)}
			</div>
		</div>
	)
}
