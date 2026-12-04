// PROTOTYPE (start page, round 9) - throwaway, never merge. Variant s2: s1's page (../s1/Page.tsx) with a phone's
// results as two rows of four without sideways scrolling, and the recommendations' rails with the edge fade alone.
import { makeVariant } from "../s1/Page"

export default makeVariant({
	key: "s2",
	name: "Two-row grid",
	notes:
		"s1 with two changes (A, B). Options: A phone results = two-row grid (8 small posters, no sideways scrolling, Show all for the rest) · B cue = peek + edge fade only (the recommendations' rails) · C slogan = quiet, in place · D hero = tags large · E button = amber pill (.start-ledge-go), \"Create account\". Keeps the painted room.",
	options: { results: "grid2", cue: "fade", slogan: "quiet", hero: "tags", cta: "ledge", ctaLabel: "Create account" },
})
