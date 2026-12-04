// PROTOTYPE (start page, round 9) - throwaway, never merge. Variant s5: s1's page (../s1/Page.tsx) with the slogan
// under the dice, and the For you card's amber button saying "Save it".
import { makeVariant } from "../s1/Page"

export default makeVariant({
	key: "s5",
	name: "Slogan below, Save it",
	notes:
		"s1 with two changes (C, E). Options: A phone results = two-row rail · B cue = peek + edge fade + thin track · C slogan = footer of the hero (one small line under the dice) · D hero = tags large · E button = the For you card's glowing amber rectangle (.fy-save-cta), \"Save it\". Keeps the painted room.",
	options: { results: "rail2", cue: "track", slogan: "foot", hero: "tags", cta: "glow", ctaLabel: "Save it" },
})
