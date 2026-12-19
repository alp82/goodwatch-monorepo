// What saves the taste: "Save your taste", "It's free", and the amber pill that leads into sign-up. The loved titles
// are in the guest's stored progress already (useLoved.ts), which signing up carries into the account
// (ui/onboarding/AccountTransfer.tsx), so the link needs nothing else. The disc carries the taste's fingerprint, as
// the taste's heading in the dock does.
import { FingerPrintIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import type { ReactNode } from "react"

export const SAVE_TITLE = "Save your taste"
export const SAVE_LINE = "It's free"
/** What a screen reader hears on every control that saves the taste. */
export const SAVE_LABEL = `${SAVE_TITLE}: create a free account`
export const SIGN_UP_PATH = "/sign-up"

/** The amber pill; the place it stands in sets its size (taste.css). */
export function SaveButton({
	to = SIGN_UP_PATH,
	onClick,
}: { to?: string; onClick?: () => void } = {}) {
	return (
		<CtaPill
			to={to}
			onClick={onClick}
			icon={<FingerPrintIcon />}
			label={SAVE_LABEL}
			data-start-save="button"
		>
			Create account
		</CtaPill>
	)
}

/**
 * The site's showy amber call to action, as a link or a button: its icon on a dark disc, then its words. Its look is
 * cta-go.css, which taste.css brings; a page without those styles imports it.
 */
export function CtaPill({
	to,
	onClick,
	icon,
	label,
	children,
	...data
}: {
	to?: string
	onClick?: () => void
	icon: ReactNode
	/** What a screen reader hears, where the words alone don't say enough. */
	label?: string
	children: ReactNode
} & { [data: `data-${string}`]: string }) {
	const inner = (
		<>
			<span className="taste-cta-go-icon" aria-hidden>
				{icon}
			</span>
			<span className="taste-cta-go-label">{children}</span>
		</>
	)
	return to ? (
		<Link
			to={to}
			onClick={onClick}
			discover="none"
			className="taste-cta-go"
			aria-label={label}
			{...data}
		>
			{inner}
		</Link>
	) : (
		<button type="button" onClick={onClick} className="taste-cta-go" aria-label={label} {...data}>
			{inner}
		</button>
	)
}

/** The words beside (or over) the button. */
export function SaveWords({ className = "" }: { className?: string }) {
	return (
		<div className={`taste-cta-words ${className}`}>
			<p className="taste-cta-title font-display">{SAVE_TITLE}</p>
			<p className="taste-cta-line">{SAVE_LINE}</p>
		</div>
	)
}

/** What stands there until three are loved. */
export const waitLine = (loved: number, enough: number) =>
	`${enough - loved === 1 ? "One more" : "Two more"} for better suggestions.`
