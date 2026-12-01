import type { MouseEvent } from "react"

/** A press that follows a link in place: no new tab, no new window, no download. */
export const isPlainPress = (e: MouseEvent) =>
	e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey
