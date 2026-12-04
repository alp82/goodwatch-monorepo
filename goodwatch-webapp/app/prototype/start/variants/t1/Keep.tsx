// PROTOTYPE (start page, round 9) - throwaway, never merge. Variants s1 to s5: what saves the taste (ROUND9 point 6).
// Title "Save your taste", subtitle "It's free", and the button in one of the site's own showy amber styles, reused
// by its real classes (the start page's sheets are on this route):
// - `ledge`: the member start page's big button, "Choose what to watch next" (ui/start/start.css `.start-ledge-go`:
//   the amber pill with the dark disc, its shadow and amber glow, and its slow float), at this row's height;
// - `glow`: today's "Create an account" on the guest's For you card (ui/start/spotlight/for-you-accordion.css
//   `.fy-save-cta`: the amber rectangle with its glow and arrow).
// No heart on it (round 8): the disc carries the taste's fingerprint, as the taste's heading in the dock does.
import { FingerPrintIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import type { Options } from "./model"

export const KEEP_TITLE = "Save your taste"
export const KEEP_LINE = "It's free"

export function KeepButton({
	look,
	label,
	className = "",
}: {
	look: Options["cta"]
	label: string
	/** The place's own size (t.css). */
	className?: string
}) {
	return look === "ledge" ? (
		<Link
			to="/sign-up"
			discover="none"
			className={`start-ledge-go t-cta-go ${className}`}
			aria-label={`${KEEP_TITLE}: create a free account`}
			data-t-cap-btn="ledge"
		>
			<span className="start-ledge-go-icon" aria-hidden>
				<FingerPrintIcon />
			</span>
			<span className="start-ledge-go-label">{label}</span>
		</Link>
	) : (
		<Link
			to="/sign-up"
			discover="none"
			className={`fy-save-cta t-cta-glow ${className}`}
			aria-label={`${KEEP_TITLE}: create a free account`}
			data-t-cap-btn="glow"
		>
			{label} <span aria-hidden>→</span>
		</Link>
	)
}

/** The words beside (or over) the button. */
export function KeepSay({ className = "" }: { className?: string }) {
	return (
		<div className={`t-cta-words ${className}`}>
			<p className="t-cta-title font-display">{KEEP_TITLE}</p>
			<p className="t-cta-line">{KEEP_LINE}</p>
		</div>
	)
}
