// PROTOTYPE (start page, round 9) - throwaway, never merge. Variant s3: s1's page (../s1/Page.tsx) with a phone's
// results as one rail of 3.5 posters, and the site's rail arrows as the cue.
import { makeVariant } from "../s1/Page"

export default makeVariant({
	key: "s3",
	name: "One rail, arrows",
	notes:
		"s1 with two changes (A, B). Options: A phone results = peek (one rail, 3.5 posters in sight, more of the room) · B cue = arrows (the site's round rail arrows at the rails' edges) · C slogan = quiet, in place · D hero = tags large · E button = amber pill (.start-ledge-go), \"Create account\". Keeps the painted room.",
	options: { results: "peek", cue: "arrows", slogan: "quiet", hero: "tags", cta: "ledge", ctaLabel: "Create account" },
})
