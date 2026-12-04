// PROTOTYPE (start page, round 9) - throwaway, never merge. Variant s4: s1's page (../s1/Page.tsx) with the tags set
// as one phrase and only "How it works" left of the slogan.
import { makeVariant } from "../s1/Page"

export default makeVariant({
	key: "s4",
	name: "Tags as a sentence",
	notes:
		"s1 with two changes (C, D). Options: A phone results = two-row rail · B cue = peek + edge fade + thin track · C slogan = icon only (\"How it works\" with a play mark at the hero's top right; the H1 is visually hidden) · D hero = sentence (the tags as one centered phrase) · E button = amber pill (.start-ledge-go), \"Create account\". Keeps the painted room.",
	options: { results: "rail2", cue: "track", slogan: "icon", hero: "sentence", cta: "ledge", ctaLabel: "Create account" },
})
