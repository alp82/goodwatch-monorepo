// What a guest's and a member's start page share around the roll: the tag menu, where the keyboard's focus goes
// after a choice, and how the page scrolls when a roll is asked for from further down.
import { useCallback, useEffect, useRef } from "react"
import type { Roll, RollTag, TagChoice } from "~/domain/start-roll/roll"
import { reducedMotion } from "./browser"
import { faceOf, sameTag, tagKey } from "./roll-model"
import type { RollState } from "./useRoll"
import { useTagMenu } from "./useTagMenu"

/** The site's header, and the least of the page that counts as "scrolled", in px. */
const HEADER = 64
const SCROLLED = 60

/**
 * Back to where the dice stands. A guest taps in the results and rolls from there (the bar's dice): while the row's
 * top edge is on screen the page stays where it is, so the new posters land in sight and what is under them stays
 * put; from further down the page goes back to where the dice stands right over the row.
 */
function toDice(guest: boolean): void {
	if (window.scrollY <= SCROLLED) return
	const behavior = reducedMotion() ? "auto" : "smooth"
	const row = guest ? document.querySelector(".roll-rail-box")?.getBoundingClientRect() : null
	if (!row) return window.scrollTo({ top: 0, behavior })
	if (row.top > SCROLLED && row.top < window.innerHeight - 160) return
	const dice = document.querySelector("[data-start-dice]")?.getBoundingClientRect()
	window.scrollTo({
		top: Math.max(0, window.scrollY + (dice ? dice.top - (HEADER + 24) : row.top - 240)),
		behavior,
	})
}

export function useRollPage(roll: RollState, guest: boolean) {
	const menu = useTagMenu()
	const closeMenu = menu.close
	// A pointer or the keyboard's focus near the tags: the menu's code and what it needs may be wanted soon.
	const loadMenu = menu.load
	const onTagsNear = loadMenu
	const needKeep = roll.needKeep
	const shownTags = roll.roll?.tags
	const toggleMenu = menu.toggle
	const onTag = useCallback(
		(slot: number | "add", anchor: HTMLElement) => {
			// "Keep while rolling" asks the server whether other rolls keep this tag.
			const tag = typeof slot === "number" ? shownTags?.[slot] : undefined
			if (tag) needKeep(tag)
			toggleMenu(slot, anchor)
		},
		[needKeep, shownTags, toggleMenu],
	)
	const tagsBox = useRef<HTMLDivElement>(null)
	/** The tag that takes the focus once a choice has landed ("first": whichever stands first). */
	const focusTag = useRef<string | null>(null)

	const next = roll.next
	const show = roll.show
	const onRoll = useCallback(() => {
		toDice(guest)
		closeMenu()
		next()
	}, [guest, closeMenu, next])
	const onShow = useCallback(
		(shown: Roll) => {
			toDice(guest)
			closeMenu()
			show(shown)
		},
		[guest, closeMenu, show],
	)
	/** A tag's choice lands like a roll. `focus`: the tag that takes the keyboard's focus once it has. */
	const onPick = useCallback(
		(picked: Roll, focus: string | null) => {
			focusTag.current = focus
			closeMenu()
			show(picked)
		},
		[closeMenu, show],
	)
	const onChoose = useCallback(
		(choice: TagChoice, picked: Roll, byKey: boolean) =>
			onPick(picked, byKey ? tagKey(choice.tag) : null),
		[onPick],
	)
	const onRemove = useCallback((picked: Roll) => onPick(picked, "first"), [onPick])

	// A choice has landed: its tag takes the focus the menu had.
	const rollId = roll.roll?.id
	useEffect(() => {
		const want = focusTag.current
		focusTag.current = null
		if (!want || !rollId) return
		const row = tagsBox.current?.querySelector<HTMLElement>(".roll-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-start-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-start-tag]")
		tag?.focus({ preventScroll: true })
	}, [rollId])

	const menuTag: RollTag | null =
		typeof menu.slot === "number" ? (roll.roll?.tags[menu.slot] ?? null) : null
	const menuKept = !!menuTag && !!roll.kept && sameTag(roll.kept.tag, menuTag)
	return {
		menu,
		onTag,
		onTagsNear,
		tagsBox,
		onRoll,
		onShow,
		onChoose,
		onRemove,
		menuTag,
		menuKept,
		face: faceOf(roll.roll?.id ?? "none"),
		/** What the dice says the next roll keeps. */
		keepNote: roll.kept
			? roll.lastKept
				? `last one with ${roll.kept.tag.name}`
				: `keeping ${roll.kept.tag.name}`
			: null,
	}
}
