// What the tropes page covers until it's pressed, so nobody reads an ending by accident. Pure: browser and server.
import type { HubGroupId, HubRow } from "./hub"

/** Where a trope is shown: browsing (groups, letters), among one title's tropes, or as a search's answer. */
export type Where = "browse" | "title" | "search"

/** Beside a title's name these tell what happens in it: how the plot turns, who pays for what, how it ends. */
const TELLS_PLOT: ReadonlySet<HubGroupId> = new Set(["machinery", "karma", "endings"])

/** A title's first explained trope comes from these: its people, its jokes, its action, its style. */
const OPENS: ReadonlySet<HubGroupId> = new Set([
	"heroes",
	"villains",
	"comedy",
	"action",
	"winks",
	"family",
	"romance",
	"fright",
])

type Trope = Pick<HubRow, "group" | "ends">

/**
 * Whether a trope's name and words are covered there. Searching, the name is what the person typed, so it shows (its
 * titles stay covered: `coversTitles`).
 */
export function isCovered(t: Trope, where: Where): boolean {
	if (where === "search") return false
	if (where === "browse") return t.group === "endings"
	return Boolean(t.ends) || (t.group !== null && TELLS_PLOT.has(t.group))
}

/** "It's in Se7en" is the spoiler of a trope about endings: its titles are covered everywhere. */
export const coversTitles = (t: Trope) => Boolean(t.ends)

/** Whether a title's tropes may open on this one. */
export const mayOpenTitle = (t: Trope) => !t.ends && t.group !== null && OPENS.has(t.group)
