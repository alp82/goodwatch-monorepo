import { type RefObject, useEffect, useRef } from "react"

/** Keeps the picked item of a sideways row (`[data-on]`) in view: the row scrolls, never the page. */
export function usePickedInView(
	ref: RefObject<HTMLElement | null>,
	picked: string | number | null | undefined,
) {
	const first = useRef(true)
	useEffect(() => {
		const box = ref.current
		const el = box?.querySelector<HTMLElement>("[data-on]")
		const jump = first.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches
		first.current = false
		if (!box || !el || box.scrollWidth <= box.clientWidth) return
		const left = el.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft
		box.scrollTo({
			left: Math.max(0, left - (box.clientWidth - el.offsetWidth) / 2),
			behavior: jump ? "auto" : "smooth",
		})
	}, [ref, picked])
}
