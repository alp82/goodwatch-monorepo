// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant r: the list's re-sort, as motion.
// When the order of a grid's cards changes, every card that stays glides from where it stood to where it stands now
// (FLIP: the new layout is already in the page, the card starts shifted back and the shift runs out; transform only),
// one after another in a short stagger. A card that leaves fades out where it stood (a copy, laid over the grid), and
// a card that arrives fades in in its place a moment later, so no place stands empty longer than the glide takes.
// A re-sort that comes while the last one still runs starts from where the cards are, not from where they were going.
// With reduced motion nothing moves: the new order is simply there.
// The motion runs on the Web Animations API, which outranks the grid's own entrance animation (r.css `r-in`).
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react"
import { reducedMotion } from "./model"

/** Before the paint in the browser; nothing on the server (where a layout effect only warns). */
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect

type Point = { left: number; top: number }
type Stood = Point & { node: HTMLElement; width: number; height: number }
type Snapshot = { id: string; order: string; width: number; cards: Map<string, Stood> }

const NAME = "r-flip"
const GLIDE = 520
const STAGGER = 12
/** Slow out of its place, slow into the new one: nothing snaps. */
const EASE = "cubic-bezier(0.4, 0, 0.2, 1)"

const onPage = (node: HTMLElement): Stood => {
	const box = node.getBoundingClientRect()
	return { node, left: box.left + window.scrollX, top: box.top + window.scrollY, width: box.width, height: box.height }
}

/**
 * `grid`: the list element whose children carry `data-r-key`; a sibling `[data-r-ghosts]` in the same positioned
 * parent takes the copies of the cards that leave. `id`: what the grid shows; a new id is a new list, which arrives
 * without this motion. `order`: the keys in their order; a change of it is what moves.
 */
export function useFlip(grid: RefObject<HTMLElement | null>, id: string, order: string): void {
	const stood = useRef<Snapshot | null>(null)

	useBeforePaint(() => {
		const el = grid.current
		const before = stood.current
		if (!el) {
			stood.current = null
			return
		}
		const cards = [...el.children].filter(
			(node): node is HTMLElement => node instanceof HTMLElement && !!node.dataset.rKey,
		)
		const changed = !!before && before.id === id && before.order !== order

		// Cards still gliding: a new order takes them from where they are; anything else lets them land.
		const flying = new Map<string, Point>()
		let busy = false
		for (const node of cards) {
			const running = node.getAnimations().filter((animation) => animation.id === NAME)
			if (!running.length) continue
			busy = true
			if (!changed) continue
			flying.set(node.dataset.rKey as string, onPage(node))
			for (const animation of running) animation.cancel()
		}
		// Mid-glide and nothing new: the cards' places are the ones read when the glide began.
		if (busy && !changed && before?.id === id) return

		const now: Snapshot = {
			id,
			order,
			width: window.innerWidth,
			cards: new Map(cards.map((node) => [node.dataset.rKey as string, onPage(node)])),
		}
		stood.current = now
		if (!changed || !before) return
		if (before.width !== now.width || reducedMotion() || typeof el.animate !== "function") return

		let place = 0
		for (const [key, card] of now.cards) {
			const delay = Math.min(place++, 15) * STAGGER
			const was = flying.get(key) ?? before.cards.get(key)
			if (!was) {
				card.node.animate(
					[
						{ opacity: 0, transform: "scale(0.94)" },
						{ opacity: 1, transform: "none" },
					],
					{ duration: 340, delay: 90 + delay, easing: "ease-out", fill: "backwards", id: NAME },
				)
				// A card that arrives in a re-sort is not a roll's: the grid's entrance (r.css `r-in`) is not for it.
				card.node.style.animation = "none"
				continue
			}
			const dx = was.left - card.left
			const dy = was.top - card.top
			if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue
			card.node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
				duration: GLIDE,
				delay,
				easing: EASE,
				fill: "backwards",
				id: NAME,
			})
		}

		// The cards that left: a copy of each fades out where it stood.
		const layer = el.parentElement?.querySelector<HTMLElement>("[data-r-ghosts]")
		if (!layer) return
		const frame = layer.getBoundingClientRect()
		for (const [key, was] of before.cards) {
			if (now.cards.has(key)) continue
			const ghost = was.node.cloneNode(true) as HTMLElement
			ghost.removeAttribute("data-r-key")
			ghost.removeAttribute("style")
			ghost.setAttribute("aria-hidden", "true")
			ghost.setAttribute("inert", "")
			ghost.className = "r-ghost"
			ghost.style.left = `${was.left - (frame.left + window.scrollX)}px`
			ghost.style.top = `${was.top - (frame.top + window.scrollY)}px`
			ghost.style.width = `${was.width}px`
			ghost.style.height = `${was.height}px`
			layer.append(ghost)
			const fade = ghost.animate(
				[
					{ opacity: 1, transform: "none" },
					{ opacity: 0, transform: "scale(0.94)" },
				],
				{ duration: 220, easing: "ease-in", fill: "forwards" },
			)
			const done = () => ghost.remove()
			fade.onfinish = done
			fade.oncancel = done
		}
	})
}
