// The tag menu's state for a page with a roll: which tag's menu is open, the button it hangs from, and the menu's
// code, which loads on the first sign that a tag is about to be pressed (a pointer over the tags, the keyboard's
// focus in them, the press itself). A press that comes before the code has arrived opens the menu when it does.
import { type ComponentType, useCallback, useRef, useState } from "react"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import type { TagMenuProps } from "./TagMenu"

type Menu = ComponentType<TagMenuProps>

const loadMenu = reloadOnStaleChunk(() => import("./TagMenu").then((module) => module.TagMenu))

export function useTagMenu() {
	const [Menu, setMenu] = useState<Menu | null>(null)
	const [slot, setSlot] = useState<number | "add" | null>(null)
	const anchor = useRef<HTMLElement | null>(null)
	const loading = useRef<Promise<void> | null>(null)

	const load = useCallback(() => {
		if (loading.current) return
		const next = loadMenu()
			.then((component) => setMenu(() => component))
			.catch(() => {
				// The next press tries again.
				if (loading.current === next) loading.current = null
				setSlot(null)
			})
		loading.current = next
	}, [])
	const toggle = useCallback(
		(next: number | "add", button: HTMLElement) => {
			load()
			anchor.current = button
			setSlot((was) => (was === next ? null : next))
		},
		[load],
	)
	const close = useCallback(() => setSlot(null), [])
	return { Menu, slot, anchor, load, toggle, close }
}
