// The rolls so far, the latest first: the one on show stays in sight, and the one before it is right beside it. Each
// is a button back to that roll.
import { type CSSProperties, useEffect, useRef } from "react"
import type { Roll } from "~/domain/start-roll/roll"
import { Caption } from "~/ui/eyebrow"

export function RollTrail({
	visited,
	current,
	onShow,
}: {
	/** In the order the rolls first came up. */
	visited: readonly Roll[]
	/** The roll on show; null while something else is (a member's list). */
	current: string | null
	onShow: (roll: Roll) => void
}) {
	const box = useRef<HTMLElement>(null)
	const scrolled = useRef(false)
	const size = visited.length
	// A new roll joins at the front: the trail scrolls back to it.
	useEffect(() => {
		// Writing even zero forces layout of the new posters. A fresh trail is already at zero.
		if (scrolled.current && box.current) box.current.scrollLeft = 0
		scrolled.current = false
	}, [size])
	if (size < 2) return null
	return (
		<nav
			ref={box}
			onScroll={() => {
				scrolled.current = true
			}}
			className="roll-trail"
			aria-label="Rolled so far"
		>
			<Caption className="max-sm:hidden">Rolled so far</Caption>
			{[...visited].reverse().map((roll) => (
				<button
					key={roll.id}
					type="button"
					className="roll-crumb"
					style={{ "--roll-tag-hue": roll.hue } as CSSProperties}
					aria-current={roll.id === current ? "true" : undefined}
					onClick={() => onShow(roll)}
				>
					<i aria-hidden />
					{roll.label}
				</button>
			))}
		</nav>
	)
}
