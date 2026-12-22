// The phone dock (below the large breakpoint), with one key raised over its middle. Members: Watch and Want to See on the
// left, Explore and Community on the right, Search in the middle. Guests: Community and Watch, Explore and Profile, and
// the GoodWatch G, which opens a menu with search, the main pages and Sign in. An area key doesn't navigate: it opens the
// sheet of its area's pages (PhoneBar.tsx draws it). For two pages after a person left the living room through its TV, the TV
// button shows in a row above the keys. The dock's height is published as --nav-dock-height so full-screen pages
// such as Explorer can keep clear of it.
import { BookmarkIcon } from "@heroicons/react/24/outline"
import { BookmarkIcon as BookmarkSolid } from "@heroicons/react/24/solid"
import { Link, useLocation } from "@remix-run/react"
import { type ReactNode, useEffect, useRef } from "react"
import { WATCH_PATHS } from "~/domain/member-paths"
import { DockMenuKey, DockSearchKey } from "~/ui/account/AccountKey"
import { useUser } from "~/utils/auth"
import { TvBackDockKey, useTvWayBack } from "~/ui/living-room/TvWayBackHost"
import { useNavigation, usePathViewer } from "./NavigationContext"
import { watchPlaceOf } from "./areas"
import { areaSheetOf } from "./phone-bar"
import { type AreaKeyView, useAreaKeys } from "./SiteHeader"
import { NewEpisodesMark } from "./bits"
import { NAV_PILL } from "~/ui/selection/selected"

const dockKey = (on: boolean) =>
	`dock-area text-[clamp(9px,3vw,11.5px)]! tracking-[-0.01em] ${on ? NAV_PILL : "text-gray-400 active:bg-white/[0.06]"}`

/** One area key. A tap opens the area's sheet of pages; the link stays for new tabs and for no-script. */
function DockAreaKey({ area }: { area: AreaKeyView }) {
	const navigation = useNavigation()
	const Icon = area.on ? area.iconOn : area.icon
	const viewer = usePathViewer()
	// Explore opens Browse directly. Its other tabs are available from the phone header.
	const sheet =
		area.key !== "explore" && (area.on || areaSheetOf(area.key, area.href, viewer) !== null)
	return (
		<Link
			to={area.href}
			prefetch="intent"
			data-area-key={area.key}
			aria-current={area.on ? "true" : undefined}
			aria-haspopup={sheet ? "dialog" : undefined}
			onClick={(event) => {
				if (!sheet || event.metaKey || event.ctrlKey || event.shiftKey) return
				event.preventDefault()
				navigation.openSheet(area.key)
			}}
			className={dockKey(area.on)}
		>
			<span className="relative">
				<Icon className={`h-[22px] w-[22px] ${area.on ? "text-amber-300" : ""}`} aria-hidden />
				<NewEpisodesMark words={area.fresh ?? null} className="absolute -top-2 -right-3.5" />
			</span>
			<span className="truncate">{area.label}</span>
		</Link>
	)
}

const TRAY =
	"grid h-[62px] min-w-0 flex-1 items-center gap-0.5 rounded-[22px] bg-white/[0.04] p-1 ring-1 ring-white/[0.07]"

/** The Want to See list, one tap from every page. */
function DockWantKey({ on }: { on: boolean }) {
	const Icon = on ? BookmarkSolid : BookmarkIcon
	return (
		<Link
			to={WATCH_PATHS.wantToSee}
			prefetch="intent"
			aria-current={on ? "page" : undefined}
			className={dockKey(on)}
		>
			<Icon className={`h-[22px] w-[22px] ${on ? "text-amber-300" : ""}`} aria-hidden />
			<span className="truncate">Want to See</span>
		</Link>
	)
}

/** Members: what is yours on the left, what is everyone's on the right, Search over the middle. */
function MemberDockKeys() {
	const areas = useAreaKeys()
	const onWant = watchPlaceOf(useLocation().pathname)?.tab === "want"
	const keyFor = (key: AreaKeyView["key"]) => {
		const area = areas.find((a) => a.key === key)
		// One lit key: the list has its own, though its page is in Watch.
		return area && <DockAreaKey area={key === "watch" && onWant ? { ...area, on: false } : area} />
	}
	return (
		<div className="relative flex h-[76px] items-center gap-[74px] px-2">
			<div className={`${TRAY} grid-cols-[1fr_1.3fr]`}>
				{keyFor("watch")}
				<DockWantKey on={onWant} />
			</div>
			<div className={`${TRAY} grid-cols-[1fr_1.3fr]`}>
				{keyFor("explore")}
				{keyFor("community")}
			</div>
			<DockSearchKey />
		</div>
	)
}

function DockKeys() {
	const { user } = useUser()
	return user ? <MemberDockKeys /> : <GuestDockKeys />
}

function GuestDockKeys() {
	const areas = useAreaKeys()
	function keyFor(key: AreaKeyView["key"]) {
		const area = areas.find((a) => a.key === key)
		return area && <DockAreaKey area={area} />
	}
	return (
		<div className="relative flex h-[76px] items-center gap-[74px] px-2">
			<div className={`${TRAY} grid-cols-[1.3fr_1fr]`}>
				{keyFor("community")}
				{keyFor("watch")}
			</div>
			<div className={`${TRAY} grid-cols-[1fr_1.3fr]`}>
				{keyFor("explore")}
				{keyFor("taste")}
			</div>
			<DockMenuKey />
		</div>
	)
}

export function MobileDock({ strip }: { strip?: ReactNode } = {}) {
	const navigation = useNavigation()
	const dock = useRef<HTMLDivElement>(null)
	const docked = strip !== undefined
	const quiet = navigation.quietDock > 0
	const wayBack = useTvWayBack()

	useEffect(() => {
		const element = dock.current
		if (!element) return
		const root = document.documentElement
		const publish: ResizeObserverCallback = ([entry]) => {
			const height = entry.borderBoxSize?.[0]?.blockSize ?? element.getBoundingClientRect().height
			// The standalone dock is CSS-hidden while a page supplies its own complete dock.
			const desktop = window.matchMedia("(min-width: 1024px)").matches
			if (!height && !desktop) return
			if (root.hasAttribute("data-site-dock") && height === (desktop ? 0 : 76))
				root.style.removeProperty("--nav-dock-height")
			else root.style.setProperty("--nav-dock-height", `${height}px`)
		}
		const observer = new ResizeObserver(publish)
		observer.observe(element, { box: "border-box" })
		return () => {
			observer.disconnect()
			root.style.removeProperty("--nav-dock-height")
		}
	}, [])

	return (
		<>
			{/* Keeps the end of the page clear of the fixed dock. */}
			{!docked && (
				<div
					aria-hidden
					className="shrink-0 lg:hidden"
					style={{ height: "var(--nav-dock-height, 76px)" }}
				/>
			)}
			<div
				ref={dock}
				data-mobile-dock
				data-mobile-dock-strip={docked || undefined}
				data-mobile-dock-standalone={!docked || undefined}
				className={`fixed inset-x-0 bottom-0 z-50 pb-[env(safe-area-inset-bottom)] text-gray-100 shadow-[0_-20px_50px_-20px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.08)] lg:hidden ${
					docked ? "rounded-t-3xl" : ""
				} ${quiet ? "bg-gray-950" : "bg-gray-950/94 backdrop-blur-xl"}`}
			>
				{docked && <div className="flex items-end gap-1.5 px-2.5 pt-2.5 pb-1">{strip}</div>}
				<nav
					aria-label="Main"
					className={`relative transition-opacity duration-150 motion-reduce:transition-none ${
						quiet ? "pointer-events-none opacity-0" : ""
					}`}
					{...(quiet && { inert: "" })}
				>
					{wayBack && (
						<div className="flex px-3 pt-2">
							<TvBackDockKey wayBack={wayBack} />
						</div>
					)}
					<DockKeys />
				</nav>
			</div>
		</>
	)
}

/**
 * Asks the phone dock to step back while `active`: its keys fade out (opacity only), can't be focused or pressed, and
 * the dock turns opaque, so nothing of it shows past a page's own sheets or bars laid
 * over it. Several callers count up and down, like DockStrip; the dock is back once none is active.
 */
export function useQuietDock(active: boolean) {
	const { setQuietDock } = useNavigation()
	useEffect(() => {
		if (!active) return
		setQuietDock((count) => count + 1)
		return () => setQuietDock((count) => count - 1)
	}, [active, setQuietDock])
}

/**
 * A page's phone controls, below lg. They sit in the page where the page puts them and scroll away with it: phones
 * keep two persistent bars only (the top bar and the dock), so nothing docks above the navigation any more.
 * Desktop layouts draw their own controls.
 */
export function DockStrip({ children }: { children: ReactNode }) {
	return (
		<div
			data-phone-controls
			className="mx-auto flex w-full max-w-7xl items-end gap-1.5 px-4 pt-3 sm:px-6 lg:hidden"
		>
			{children}
		</div>
	)
}
