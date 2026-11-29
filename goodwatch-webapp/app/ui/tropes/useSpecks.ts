import { type RefObject, useEffect } from "react"

/** Draws the specks (specks.ts) over the host's hidden runs while `on`; its code loads then. */
export function useSpecks(
	on: boolean,
	host: RefObject<HTMLElement | null>,
	canvas: RefObject<HTMLCanvasElement | null>,
) {
	useEffect(() => {
		if (!on) return
		let stop: (() => void) | undefined
		let gone = false
		// Without it the words are still hidden, on a plain wash.
		import("./specks")
			.then(({ drawSpecks }) => {
				if (!gone && host.current && canvas.current) stop = drawSpecks(host.current, canvas.current)
			})
			.catch(() => {})
		return () => {
			gone = true
			stop?.()
		}
	}, [on, host, canvas])
}
