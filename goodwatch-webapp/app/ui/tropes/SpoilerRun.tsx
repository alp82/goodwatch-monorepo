import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from "react"

/** One reversible spoiler inside a speckled cover. Hidden children must contain no interactive elements. */
export function SpoilerRun({
	shown,
	onToggle,
	tint,
	children,
}: {
	shown: boolean
	onToggle: () => void
	tint: string
	children: ReactNode
}) {
	return (
		<span
			// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an inline run of text that acts as a button
			role="button"
			tabIndex={0}
			aria-pressed={shown}
			aria-label={shown ? undefined : "Spoiler. Press to show it."}
			title={shown ? "Spoiler. Click to hide it again." : "Spoiler. Click to show it."}
			data-spoil=""
			data-shown={shown ? "" : undefined}
			className="gw-sp"
			style={{ "--tint": tint } as CSSProperties}
			onClick={(ev: MouseEvent) => {
				ev.preventDefault()
				ev.stopPropagation()
				onToggle()
			}}
			onKeyDown={(k: KeyboardEvent) => {
				// Enter on a link inside a shown spoiler follows the link.
				if (k.target !== k.currentTarget) return
				if (k.key === "Enter" || k.key === " ") {
					k.preventDefault()
					onToggle()
				}
			}}
		>
			<span aria-hidden={!shown}>{children}</span>
		</span>
	)
}
