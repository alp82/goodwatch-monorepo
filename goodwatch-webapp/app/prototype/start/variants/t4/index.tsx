// PROTOTYPE (start page, round 10) - throwaway, never merge. Variant t4: t1's page (../t1/Page.tsx) with the trailer as a round play button with a breathing ring and a phone's
// recommendations as a marquee of two rows.
import { makeVariant } from "../t1/Page"

export default makeVariant({
	key: "t4",
	name: "Ring, marquee of two",
	notes:
		"t1 with two changes (A, B). Same in all five: no round arrows and no Show all, two quiet pills (\"Back\" / \"More\") page the results and the recommendations; no slogan row, the H1 visually hidden. Options: A trailer = ring (a round play button with the site's slow breathing glow, \"How it works\" under it) · B phone recommendations = marquee, two rows (the second half a card along and a little slower: nine posters in sight), in the sheet and in the page · C sheet head = compact. Keeps the painted room.",
	options: {
		results: "grid2",
		cue: "fade",
		hero: "tags",
		cta: "ledge",
		ctaLabel: "Create account",
		pager: "more",
		trailer: "ring",
		recs: "marquee",
		drift: "two",
		head: "compact",
	},
})
