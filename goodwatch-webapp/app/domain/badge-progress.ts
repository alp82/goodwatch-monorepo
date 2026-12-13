// Badges tab rules shared by the loader and the marks. No catalogue import: the marks run in the browser.
export type Shown = { step: number; have?: number }
/** What the Badges tab lists: earned badges first, then badges with some progress. Untouched badges stay off. */
export function onTab<T extends Shown>(cards: T[]) {
	return [...cards.filter((c) => c.step > 0), ...cards.filter((c) => !c.step && (c.have ?? 0) > 0)]
}
type Measured = Shown & { steps: { goal: number }[] }
/**
 * The count under a mark: the owner sees their current count toward the next step (39 of 100, after reaching 25);
 * everyone else sees the last step reached.
 */
export function progress(card: Measured) {
	const next = card.steps[card.step]?.goal
	return { current: card.have ?? card.steps[card.step - 1]?.goal ?? 0, next }
}
/**
 * The ring around a mark, one arc per step: a reached step's arc is full, the next step's arc fills with the owner's
 * progress from the step before it, later arcs are empty. Visitors see reached steps only, since progress is private.
 */
export function segments(card: Measured) {
	return card.steps.map((s, i) => {
		if (i < card.step) return 1
		if (i > card.step || card.have === undefined) return 0
		const from = card.steps[i - 1]?.goal ?? 0
		return Math.min(1, Math.max(0, (card.have - from) / (s.goal - from)))
	})
}
