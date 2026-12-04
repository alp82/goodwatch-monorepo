// PROTOTYPE (start page, round 10) - throwaway, never merge. Variant t3: t1's page (../t1/Page.tsx) with the trailer as a film-strip ticket and a phone's recommendations as a
// slow marquee (one row).
import { makeVariant } from "../t1/Page"

export default makeVariant({
	key: "t3",
	name: "Ticket, marquee",
	notes:
		"t1 with two changes (A, B). Same in all five: no round arrows and no Show all, two quiet pills (\"Back\" / \"More\") page the results and the recommendations; no slogan row, the H1 visually hidden. Options: A trailer = ticket (\"Watch how it works\" between two film-strip edges) · B phone recommendations = marquee, one row (small posters drifting slowly to the left; a finger, a mouse or reduced motion makes it a plain rail; a tapped trait stops it and brings that trait's cards to the front), in the sheet and in the page · C sheet head = compact. Keeps the painted room.",
	options: {
		results: "grid2",
		cue: "fade",
		hero: "tags",
		cta: "ledge",
		ctaLabel: "Create account",
		pager: "more",
		trailer: "ticket",
		recs: "marquee",
		drift: "one",
		head: "compact",
	},
})
