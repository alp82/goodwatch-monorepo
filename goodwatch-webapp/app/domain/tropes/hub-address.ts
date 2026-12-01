// The addresses of the tropes page's lists: every trope of a group (`/movies/tropes/groups/villains`) and every trope
// under a letter (`/movies/tropes/letters/b`), a page at a time (`?at=24`). Which of them search engines may index.
// Pure.
import { type Kind, browsePath, familyPage } from "~/domain/browse/address"
import { MIN_INDEXED_TITLES } from "~/domain/browse/indexing"
import { type HubGroupId, type HubListOf, LETTERS, isHubGroup } from "./hub"

/** Rows per page of a list. */
export const LIST_PAGE = 24

const NO_GROUP = "odds-and-ends"
const OTHER_LETTERS = "0-9"

const groupSeg = (id: HubGroupId) => (id === "none" ? NO_GROUP : id)
const letterSeg = (letter: string) => (letter === "#" ? OTHER_LETTERS : letter.toLowerCase())

/** Lists are cut into whole pages: where the page with the row `at` starts. */
const pageStart = (at: number) => at - (at % LIST_PAGE)

export const hubPath = (kind: Kind) => browsePath(familyPage(kind, "trope"))

export function hubListPath(kind: Kind, of: HubListOf, at = 0): string {
	const page = pageStart(at)
	const path = "group" in of ? `groups/${groupSeg(of.group)}` : `letters/${letterSeg(of.letter)}`
	return `${hubPath(kind)}/${path}${page > 0 ? `?at=${page}` : ""}`
}

/** The list a path under `/<kind>/tropes` names, or null. `segs`: the path's segments after `tropes`. */
export function parseHubList(segs: readonly string[]): HubListOf | null {
	const [list, name] = segs
	if (segs.length !== 2) return null
	if (list === "groups") {
		const group = name === NO_GROUP ? "none" : name
		return name !== "none" && isHubGroup(group) ? { group } : null
	}
	if (list === "letters") {
		const letter = name === OTHER_LETTERS ? "#" : name.toUpperCase()
		return name === letterSeg(letter) && LETTERS.includes(letter) ? { letter } : null
	}
	return null
}

/** `?at=`: where the page starts. */
export function parseListAt(value: string | null): number {
	const n = Number(value)
	return Number.isInteger(n) && n > 0 ? pageStart(n) : 0
}

/**
 * Whether a list may be indexed: a group with a name of its own and enough tropes, for movies or shows. A letter only
 * cuts the same names another way, and the leftovers are no subject.
 */
export const hubListIndexable = (kind: Kind, of: HubListOf, count: number) =>
	kind !== "all" && "group" in of && of.group !== "none" && count >= MIN_INDEXED_TITLES
