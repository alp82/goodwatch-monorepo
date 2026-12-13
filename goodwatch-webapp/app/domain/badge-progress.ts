// Badges tab rules shared by the loader and the marks. No catalogue import: the marks run in the browser.
export type Shown = { step: number; have?: number }
/** What the Badges tab lists: earned badges first, then badges with some progress. Untouched badges stay off. */
export function onTab<T extends Shown>(cards: T[]) {
	return [...cards.filter((c) => c.step > 0), ...cards.filter((c) => !c.step && (c.have ?? 0) > 0)]
}
type Measured = Shown & { steps: { goal: number }[] }
/**
 * The count under a mark and its ring: the owner sees their current count toward the next step (39 of 100, after
 * reaching 25); everyone else sees the last step reached, and the ring stays private.
 */
export function progress(card: Measured) {
	const next = card.steps[card.step]?.goal
	if (card.have === undefined)
		return {
			current: card.steps[card.step - 1]?.goal ?? 0,
			next,
			fraction: next == null && card.step ? 1 : 0,
		}
	return { current: card.have, next, fraction: next == null ? 1 : Math.min(1, card.have / next) }
}
