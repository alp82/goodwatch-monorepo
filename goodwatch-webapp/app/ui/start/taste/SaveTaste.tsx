// What saves the taste: "Save your taste", "It's free", and the amber pill that leads into sign-up. The loved titles
// are in the guest's stored progress already (useLoved.ts), which signing up carries into the account
// (ui/onboarding/AccountTransfer.tsx), so the link needs nothing else. The disc carries the taste's fingerprint, as
// the taste's heading in the dock does.
import { FingerPrintIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"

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
		<Link
			to={to}
			onClick={onClick}
			discover="none"
			className="taste-cta-go"
			aria-label={SAVE_LABEL}
			data-start-save="button"
		>
			<span className="taste-cta-go-icon" aria-hidden>
				<FingerPrintIcon />
			</span>
			<span className="taste-cta-go-label">Create account</span>
		</Link>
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
