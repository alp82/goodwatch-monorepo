// The owner's one-time badge notice (#810): no banner over the profile. The Badges tab carries a New mark and the notice
// is the first card on that tab, with the privacy line, Change and Got it. Got it saves, and the card and the mark go
// together. Nobody else sees the owner's badges until they press Got it. Logic: domain/badge-notice.ts.
import { Link, useFetcher } from "@remix-run/react"
import { type ReactNode, createContext, useContext } from "react"
import { INK, badgeHue } from "~/domain/badge-colours"
import { badgeNotice, badgesTabNews } from "~/domain/badge-notice"
import { CONFIRM_VISIBILITY_PATH } from "~/domain/profile"
import { STRIP_BUTTON, STRIP_QUIET } from "~/ui/site-strip/SiteStrip"
import { badgeIconPaths } from "./icons"

interface Notice {
	open: boolean
	busy: boolean
	failed: boolean
	dismiss: () => void
}

const NoticeContext = createContext<Notice | null>(null)

/**
 * Holds the notice for the profile and its tabs, so the tab row's New mark and the Badges tab's card close together.
 * `due` is badgeNoticeDue for this view.
 */
export function BadgeNoticeProvider({ due, children }: { due: boolean; children: ReactNode }) {
	const save = useFetcher<{ ok: boolean }>()
	const state = badgeNotice(due, save)
	const value: Notice = {
		...state,
		dismiss: () =>
			save.submit(
				{ badgeNotice: "seen" },
				{ method: "post", action: "/api/profile/settings", encType: "application/json" },
			),
	}
	return <NoticeContext.Provider value={value}>{children}</NoticeContext.Provider>
}

/** The Badges tab's New mark while the notice is open. */
export function useBadgesTabNews() {
	return badgesTabNews(useContext(NoticeContext)?.open ?? false)
}

/** One duotone badge circle, as a fresh step's mark: the badge's gradient and its icon in ink. */
function Coin({
	icon,
	hue,
	size,
	ring,
}: {
	icon: number
	hue: number
	size: number
	ring: string
}) {
	const [light, deep] = badgeHue(hue)
	return (
		<span
			aria-hidden
			className="grid shrink-0 place-items-center rounded-full"
			style={{
				width: size,
				height: size,
				color: INK,
				background: `linear-gradient(150deg,${light},${deep})`,
				boxShadow: `inset 0 0 0 1px ${light}88, 0 0 0 2px ${ring}`,
			}}
		>
			<svg
				viewBox="0 0 24 24"
				fill="currentColor"
				style={{ width: size * 0.5, height: size * 0.5 }}
			>
				{badgeIconPaths(icon)}
			</svg>
		</span>
	)
}

/** Three badges fanned out (Trophy on gold, Star on violet, Sparkles on teal), each cut out of the next. */
function NoticeMark({ size, ring }: { size: number; ring: string }) {
	const overlap = { marginLeft: -Math.round(size * 0.42) }
	return (
		<span aria-hidden className="flex shrink-0 items-center">
			<Coin icon={13} hue={9} size={size} ring={ring} />
			<span style={overlap}>
				<Coin icon={9} hue={1} size={size} ring={ring} />
			</span>
			<span style={overlap}>
				<Coin icon={0} hue={0} size={size} ring={ring} />
			</span>
		</span>
	)
}

const GOLD = badgeHue(9)

/** The notice as the Badges tab's first card. Change and Got it are two equal halves on a phone. */
export function BadgeNoticeCard() {
	const notice = useContext(NoticeContext)
	if (!notice?.open) return null
	return (
		<aside
			aria-label="Badges"
			role={notice.failed ? "alert" : undefined}
			data-badge-notice
			className="mt-5 flex max-w-3xl flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:items-center sm:p-5"
			style={{
				background: `linear-gradient(150deg, ${GOLD[1]}3d 0%, ${GOLD[1]}12 55%, ${INK} 100%)`,
				boxShadow: `inset 0 0 0 1px ${GOLD[0]}4d`,
			}}
		>
			<div className="flex min-w-0 flex-1 items-center gap-4">
				<NoticeMark size={40} ring="#191510" />
				<div className="min-w-0">
					<p className="text-base leading-snug font-extrabold text-white">Badges are here.</p>
					<p
						className={`mt-0.5 text-sm leading-snug ${notice.failed ? "text-rose-300" : "text-gray-300"}`}
					>
						{notice.failed
							? "Couldn’t save. Try again."
							: "Everyone can see yours unless you change it."}
					</p>
				</div>
			</div>
			<div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">
				<Link
					className={`${STRIP_QUIET} flex-1 ring-1 ring-white/15 ring-inset sm:flex-none`}
					to={CONFIRM_VISIBILITY_PATH}
				>
					Change
				</Link>
				<button
					type="button"
					className={`${STRIP_BUTTON} flex-1 sm:flex-none`}
					disabled={notice.busy}
					onClick={notice.dismiss}
				>
					Got it
				</button>
			</div>
		</aside>
	)
}
