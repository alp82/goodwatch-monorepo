// The intro's Try it (IntroTheater.tsx): once the theater has closed, bring the visitor back to the page's own
// action. On the start page that is the dice: the page scrolls to its top (the stage starts under the site header)
// and the dice takes the keyboard's focus. The window scrolls itself: scrollIntoView would also scroll the stage's
// clipped boxes and shift what is in them.

/** Does nothing on a page without the dice. */
export function bringToDice(doc: Document = document): void {
	const win = doc.defaultView
	const dice = doc.querySelector<HTMLElement>("[data-start-dice]")
	if (!win || !dice) return
	const reduce = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches
	win.scrollTo({ top: 0, behavior: reduce ? "instant" : "smooth" })
	dice.focus({ preventScroll: true })
}
