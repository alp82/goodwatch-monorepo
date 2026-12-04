// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y3, "Yours on the wall": the way up.
// A tapped poster lifts off the results, flies up into its frame in the painted room, shrinking and tilting as it
// goes, and lands: the frame's light comes on (y3.css `.y3-frame[data-on]`). Only transforms and opacity move (the Web
// Animations API on a copy of the poster; the page itself never changes shape).
// - The room's frame is out of sight (the visitor has scrolled past the room): no flight to nowhere. A small line on
//   the tapped poster says where it went ("On your wall ↑"). Where the row of small frames on the panel's top edge
//   is in sight instead, the poster flies there (on a phone, whose room has no free wall, that row is the wall).
// - A full wall: the newest takes the oldest one's frame, and the line on the tapped poster names who made room.
// - Reduced motion: no flight, the frame is simply lit.
import { useCallback, useState } from "react"
import { type SparkTitle, recKey } from "~/prototype/start/kit"
import { shortTitle } from "./loved"
import { reducedMotion } from "./model"

/** The site header's height: a frame under it is out of sight. */
const HEADER = 64
const NONE: ReadonlySet<string> = new Set()

const inSight = (el: Element | null): DOMRect | null => {
	const box = el?.getBoundingClientRect()
	if (!box || box.width < 8) return null
	return box.top > HEADER + 2 && box.bottom < window.innerHeight - 2 ? box : null
}

/** A small line on the tapped poster: where it went. Removes itself (y3.css `.y3-onwall`). */
function say(from: HTMLElement, text: string): void {
	for (const old of from.querySelectorAll(".y3-onwall")) old.remove()
	const chip = document.createElement("span")
	chip.className = "y3-onwall"
	chip.setAttribute("role", "status")
	chip.textContent = text
	chip.addEventListener("animationend", () => chip.remove())
	from.append(chip)
}

export interface Flights {
	/** The titles whose posters are still in the air: their frames wait, unlit. */
	arriving: ReadonlySet<string>
	/**
	 * A title was loved by a tap on `from` (its poster's box) and goes to the frame at `place`. `madeRoom`: the title
	 * whose frame it takes (a full wall).
	 */
	fly: (title: SparkTitle, from: HTMLElement | null, place: number, madeRoom?: SparkTitle | null) => void
}

export function useFlights(): Flights {
	const [arriving, setArriving] = useState<ReadonlySet<string>>(NONE)
	const fly = useCallback((title: SparkTitle, from: HTMLElement | null, place: number, madeRoom?: SparkTitle | null) => {
		if (!from) return
		const roomLine = madeRoom ? `${shortTitle(madeRoom.title)} made room` : ""
		const room = document.querySelector(`[data-y3-frame="${place}"] [data-y3-window]`)
		const row = document.querySelector(`[data-y3-row-frame="${place}"] [data-y3-window]`)
		// The room has frames at this width (y3.css hides them on a phone).
		const hasRoom = (room?.getBoundingClientRect().width ?? 0) > 8
		const up = inSight(room)
		const to = up ?? inSight(row)
		// The room is out of sight: the poster says where it went, whether or not the small row is there to fly to.
		if (!up) {
			const below = (row?.getBoundingClientRect().top ?? 0) > HEADER
			const where = hasRoom ? "On your wall ↑" : to ? "" : below ? "In “You loved” ↓" : "In “You loved” ↑"
			const text = [where, roomLine].filter(Boolean).join(". ")
			if (text) say(from, text)
		} else if (roomLine) say(from, roomLine)
		if (!to) return
		const picture = from.querySelector("img")
		if (reducedMotion() || !picture || typeof picture.animate !== "function") return

		const at = picture.getBoundingClientRect()
		const key = recKey(title)
		const box = document.createElement("div")
		box.className = "y3-fly"
		box.style.cssText = `left:${at.left}px;top:${at.top}px;width:${at.width}px;height:${at.height}px`
		const lift = document.createElement("div")
		lift.className = "y3-fly-lift"
		const copy = document.createElement("img")
		copy.src = picture.currentSrc || picture.src
		copy.alt = ""
		copy.decoding = "sync"
		lift.append(copy)
		box.append(lift)
		document.body.append(box)

		const dx = to.left + to.width / 2 - (at.left + at.width / 2)
		const dy = to.top + to.height / 2 - (at.top + at.height / 2)
		const scale = to.width / at.width
		const duration = Math.round(Math.min(900, Math.max(640, 460 + Math.hypot(dx, dy) * 0.5)))
		const timing = { duration, fill: "forwards" as const }
		// Across, up and the turn each have their own curve: the poster lifts toward the visitor first, then sails
		// to its frame in an arc and comes to rest flat in it.
		box.animate([{ transform: "translateX(0)" }, { transform: `translateX(${dx}px)` }], {
			...timing,
			easing: "cubic-bezier(0.5, 0, 0.25, 1)",
		})
		lift.animate(
			[
				{ transform: "translateY(0) scale(1)", easing: "cubic-bezier(0.3, 0, 0.3, 1)" },
				{ transform: "translateY(-16px) scale(1.07)", offset: 0.2, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
				{ transform: `translateY(${dy}px) scale(${scale})` },
			],
			timing,
		)
		const land = copy.animate(
			[
				{ transform: "perspective(900px) rotateX(0deg) rotateZ(0deg)" },
				{ transform: `perspective(900px) rotateX(24deg) rotateZ(${dx < 0 ? -5 : 5}deg)`, offset: 0.5 },
				{ transform: "perspective(900px) rotateX(0deg) rotateZ(0deg)" },
			],
			{ ...timing, easing: "ease-in-out" },
		)
		setArriving((was) => new Set(was).add(key))
		const landed = () => {
			setArriving((was) => {
				if (!was.has(key)) return was
				const next = new Set(was)
				next.delete(key)
				return next
			})
			// The frame's own poster shows under the copy, which lets go.
			const out = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: 40, fill: "forwards" })
			out.onfinish = () => box.remove()
			out.oncancel = () => box.remove()
		}
		land.onfinish = landed
		land.oncancel = () => {
			landed()
			box.remove()
		}
	}, [])
	return { arriving, fly }
}
