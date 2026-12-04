// What of the stage has scrolled away, for the bar that sticks under the site's header (StickyRoll.tsx): the dice,
// a guest's results, the stage itself. Nothing is set while nothing changes, so the page's first frames stay free of
// updates.
import { useEffect, useState } from "react"

export type OutOfSight = {
	/** The dice has gone up under the header. */
	dice: boolean
	/** A guest's results have all but gone up (a strip of the posters' feet is left at most). */
	results: boolean
	/** The whole stage has. */
	stage: boolean
}

const ALL_IN_SIGHT: OutOfSight = { dice: false, results: false, stage: false }

export function useOutOfSight(guest: boolean): OutOfSight {
	const [gone, setGone] = useState(ALL_IN_SIGHT)
	useEffect(() => {
		const dice = document.querySelector("[data-start-dice]")
		const stage = document.querySelector(".roll-stage")
		const results = guest ? document.querySelector(".roll-results") : null
		if (!dice || !stage || typeof IntersectionObserver === "undefined") return
		const set = (key: keyof OutOfSight, value: boolean) =>
			setGone((was) => (was[key] === value ? was : { ...was, [key]: value }))
		// Several changes can arrive in one call: the last one is how things stand.
		const last = (entries: IntersectionObserverEntry[]) => entries[entries.length - 1]
		const onDice = new IntersectionObserver(
			(entries) => set("dice", !last(entries).isIntersecting),
			{
				rootMargin: "-64px 0px 0px 0px",
			},
		)
		// While more of a guest's results shows than a strip, no bar stands over posters that are being tapped.
		const onResults = new IntersectionObserver(
			(entries) =>
				set("results", !last(entries).isIntersecting && last(entries).boundingClientRect.top < 200),
			{ rootMargin: "-200px 0px 0px 0px" },
		)
		const onStage = new IntersectionObserver(
			(entries) => set("stage", !last(entries).isIntersecting),
			{
				rootMargin: "-220px 0px 0px 0px",
			},
		)
		onDice.observe(dice)
		onStage.observe(stage)
		if (results) onResults.observe(results)
		return () => {
			onDice.disconnect()
			onResults.disconnect()
			onStage.disconnect()
		}
	}, [guest])
	return gone
}
