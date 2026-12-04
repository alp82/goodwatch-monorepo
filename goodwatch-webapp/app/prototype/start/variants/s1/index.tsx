// PROTOTYPE (start page, round 9) - throwaway, never merge. Variant s1: r4 optimized, the round's base setting and
// the builder's recommendation. The page, its sheet and everything else are in this folder (Page.tsx); s2 to s5
// register the same page with two options changed.
import { makeVariant } from "./Page"

export default makeVariant({
	key: "s1",
	name: "Two-row rail, track",
	notes:
		"r4 with ROUND9's six points; the round's base. Options: A phone results = two-row rail (3.5 columns in sight, both rows scroll together) · B cue = peek + edge fade + thin track · C slogan = quiet, in place · D hero = tags large · E button = the member start page's amber pill (.start-ledge-go), \"Create account\". Keeps the painted room.",
	options: { results: "rail2", cue: "track", slogan: "quiet", hero: "tags", cta: "ledge", ctaLabel: "Create account" },
})
