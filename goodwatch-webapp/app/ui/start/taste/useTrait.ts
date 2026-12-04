// The one trait of the taste that is pointed at. A wide screen: a mouse over a trait's word, or the keyboard's focus
// on it. A phone: a tap on the word, which pins it; a tap on it again, a tap anywhere else, or Escape lets it go.
// The page's taste band and the dock's tray each have one.
import {
	type FocusEvent,
	type PointerEvent,
	type RefObject,
	useCallback,
	useEffect,
	useState,
} from "react"

export function useTrait(keys: readonly string[], inside: RefObject<HTMLElement | null>) {
	const [hover, setHover] = useState<string | null>(null)
	const [pinned, setPinned] = useState<string | null>(null)
	const wanted = hover ?? pinned
	const active = wanted && keys.includes(wanted) ? wanted : null
	useEffect(() => {
		if (!pinned) return
		const off = (event: Event) => {
			if (!inside.current?.contains(event.target as Node)) setPinned(null)
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setPinned(null)
		}
		document.addEventListener("pointerdown", off)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("pointerdown", off)
			document.removeEventListener("keydown", onKey)
		}
	}, [pinned, inside])
	/** The words' box: a mouse that leaves it points at nothing. */
	const leave = useCallback((event: PointerEvent) => {
		if (event.pointerType === "mouse") setHover(null)
	}, [])
	const release = useCallback(() => {
		setHover(null)
		setPinned(null)
	}, [])
	return {
		active,
		pinned,
		/** A trait word's button. */
		bind: (key: string) => ({
			"aria-pressed": pinned === key,
			"data-start-trait": key,
			onPointerEnter: (event: PointerEvent) => {
				if (event.pointerType === "mouse") setHover(key)
			},
			onFocus: (event: FocusEvent<HTMLElement>) => {
				if (event.currentTarget.matches(":focus-visible")) setHover(key)
			},
			onBlur: () => setHover((was) => (was === key ? null : was)),
			onClick: () => setPinned((was) => (was === key ? null : key)),
		}),
		leave,
		release,
	}
}

export type TraitBinding = ReturnType<ReturnType<typeof useTrait>["bind"]>
