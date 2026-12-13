// The site's one style for notices and onboarding under the header: a thin full-width strip on a warm gradient. One
// strip at a time: account transfer first, then onboarding (a drawer on phones), then announcements such as
// "GoodWatch has profiles now" (ui/onboarding/AccountTransfer.tsx picks). Guests get theirs from app.tsx.
import { ChevronRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import type { ReactNode } from "react"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"

/** The strip's surface, for strips that hold more than one line (onboarding's steps on desktop). */
export const STRIP_SURFACE =
	"border-b border-amber-300/20 bg-linear-to-r from-amber-500/20 via-rose-500/10 to-violet-500/20 text-white"
export const STRIP_INNER = "mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 sm:gap-4"
export const STRIP_BUTTON = primaryButtonClass(
	"pill",
	"inline-flex min-h-9 cursor-pointer items-center justify-center gap-1 px-4 text-sm whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50",
)
export const STRIP_QUIET =
	"inline-flex min-h-9 cursor-pointer items-center justify-center rounded-full px-3 text-sm font-semibold whitespace-nowrap text-white/75 hover:bg-white/10 hover:text-white"

/** A "New" pill for announcements. `size="title"` sits beside a page title ("2 new" on the Badges tab). */
export function NewPill({
	children = "New",
	size = "strip",
}: {
	children?: ReactNode
	size?: "strip" | "title"
}) {
	const scale =
		size === "title" ? "px-2.5 py-1 text-xs" : "mr-2 -translate-y-px px-1.5 py-px text-[10px]"
	return (
		<span
			className={`inline-flex items-center rounded-full bg-amber-400 align-middle font-black tracking-wide text-gray-950 uppercase ${scale}`}
		>
			{children}
		</span>
	)
}

/** A secondary notice inside a page: contained to the content width, a quiet panel with no gradient. */
const QUIET_OUTER = "mx-auto max-w-7xl px-4 pt-4"
const QUIET_INNER =
	"flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-white/10 bg-white/4 py-2 pr-2 pl-4 sm:flex-nowrap"
/** The quiet notice's main action: an amber outline, since the view's one amber fill may be a site strip above it. */
export const QUIET_BUTTON = primaryButtonClass(
	"outline",
	"inline-flex min-h-9 cursor-pointer items-center justify-center px-4 text-sm whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50",
)

/**
 * A strip with its own buttons. `title` is the bold lead-in, `children` the rest of the sentence. `className` places
 * it (strips outside `<main>` need `mt-16 -mb-16` to sit under the fixed header). `tone="quiet"` is the secondary
 * notice inside a page (the badge notice on a profile): content width, no gradient, one short line.
 */
export function SiteStrip({
	label,
	lead,
	title,
	children,
	actions,
	className = "",
	role,
	tone = "announce",
}: {
	label: string
	lead?: ReactNode
	title: ReactNode
	children?: ReactNode
	actions?: ReactNode
	className?: string
	role?: "status" | "alert"
	tone?: "announce" | "quiet"
}) {
	const quiet = tone === "quiet"
	return (
		<aside
			aria-label={label}
			role={role}
			className={`${quiet ? QUIET_OUTER : STRIP_SURFACE} ${className}`}
		>
			<div className={quiet ? QUIET_INNER : `${STRIP_INNER} flex-wrap sm:flex-nowrap`}>
				{lead}
				<p className="min-w-0 flex-1 basis-56 text-sm leading-snug">
					<b>{title}</b> {children && <span className="text-white/75">{children}</span>}
				</p>
				{actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
			</div>
		</aside>
	)
}

/** A strip that is one link as a whole: the lead, the sentence, and a call to action with a chevron. */
export function SiteStripLink({
	to,
	lead,
	title,
	children,
	cta,
	className = "",
}: {
	to: string
	lead?: ReactNode
	title: ReactNode
	children?: ReactNode
	cta: string
	className?: string
}) {
	return (
		<Link to={to} className={`group block ${STRIP_SURFACE} ${className}`}>
			<span className={STRIP_INNER}>
				{lead}
				<span className="min-w-0 flex-1 text-sm leading-snug">
					{title}
					{children && <span className="text-white/75"> {children}</span>}
				</span>
				<span className="hidden shrink-0 items-center gap-1 text-sm font-black text-amber-300 group-hover:text-amber-200 sm:inline-flex">
					{cta}
					<ChevronRightIcon
						className="size-5 transition-transform group-hover:translate-x-0.5"
						aria-hidden
					/>
				</span>
				<ChevronRightIcon className="size-5 shrink-0 text-amber-300 sm:hidden" aria-hidden />
			</span>
		</Link>
	)
}
