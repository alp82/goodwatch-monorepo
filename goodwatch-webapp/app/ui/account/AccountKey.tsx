// The keys at the bars' fixed places. Members open the account menu from their picture, at the right end of the desktop
// header and of the phone's top bar, and Search from the raised key in the middle of the dock. Guests have the raised
// GoodWatch G there, which opens a smaller menu with search, the main pages and Sign in; on desktop they keep Sign in and
// Sign up in the header (GuestKeys). The keys are in every page's first load; the menus load on first use
// (AccountMenu.tsx, mounted by ui/navigation/LazyDialogs.tsx).
//
// `data-account-key` marks them: the menu ignores presses on them when it closes on an outside press, gives focus back
// to the one on show, and the Feedback tab hides on phones only where one is (its way in is the menu's Feedback row).
import { MagnifyingGlassIcon } from "@heroicons/react/24/solid"
import { Link, useLocation } from "@remix-run/react"
import type { ComponentProps, ReactNode } from "react"
import { handleOf, tastePath } from "~/domain/member-paths"
import { SiteEmblem } from "~/ui/brand/SiteArtwork"
import { useNavigation, usePathViewer } from "~/ui/navigation/NavigationContext"
import { holdKeyboardForSearch, preloadOnIntent } from "~/ui/navigation/Search"
import { useAuthHref } from "~/utils/auth-href"
import { AccountAvatar } from "./AccountAvatar"
import { useAccountSummary } from "./useAccountSummary"
import { PrimaryButton } from "~/ui/button/PrimaryButton"

/** The id of the account menu's panel, for aria-controls. */
export const ACCOUNT_MENU_ID = "account-menu"

/** The account key on show (the header's on desktop, the top bar's or the dock's on phones), to hand focus back to. */
export const visibleAccountKey = () =>
	[...document.querySelectorAll<HTMLElement>("[data-account-key]")].find(
		(el) => el.isConnected && el.getClientRects().length > 0 && !el.closest("[inert]"),
	) ?? null

function useMenuKey() {
	const navigation = useNavigation()
	const open = navigation.accountOpen
	return {
		open,
		props: {
			type: "button" as const,
			"data-account-key": true,
			"aria-expanded": open,
			"aria-controls": open ? ACCOUNT_MENU_ID : undefined,
			onClick: () => navigation.setAccountOpen((current) => !current),
		},
	}
}

/** True on the member's own pages (their profile, their lists, Settings): the picture is where you are. */
function useOnOwnPages() {
	const pathname = useLocation().pathname.toLowerCase()
	const viewer = usePathViewer()
	const handle = handleOf(viewer)
	return [
		"/settings",
		"/lists",
		"/taste",
		...(handle ? [tastePath(handle).toLowerCase()] : []),
	].some((page) => pathname === page || pathname.startsWith(`${page}/`))
}

/** Members: their picture, at the right end of the desktop header and of the phone's top bar. */
export function PictureKey() {
	const { open, props } = useMenuKey()
	const me = useAccountSummary()
	const here = useOnOwnPages()
	return (
		<button
			{...props}
			aria-label="Your account"
			title="Your account"
			className={`flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full ring-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${open || here ? "ring-amber-400" : "ring-white/20 hover:ring-white/50"}`}
		>
			<AccountAvatar url={me.avatarUrl} color={me.color} initial={me.initial} size={36} />
		</button>
	)
}

/** The key raised over the middle of the dock, set in a ring of the dock's colour so it reads as cut into the bar. */
function RaisedKey({
	lit,
	children,
	...props
}: ComponentProps<"button"> & { lit: boolean; children: ReactNode }) {
	return (
		<button
			type="button"
			{...props}
			className="group/raised absolute -top-[22px] left-1/2 flex size-[66px] -translate-x-1/2 cursor-pointer items-center justify-center rounded-full bg-gray-950"
		>
			<span
				className={`flex size-[52px] items-center justify-center rounded-full bg-gradient-to-br from-white/[0.14] to-white/[0.03] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] ring-1 group-aria-busy/raised:ring-amber-400 ${lit ? "ring-amber-400" : "ring-white/15"}`}
			>
				{children}
			</span>
		</button>
	)
}

/** Phones, members: Search, ready to type. */
export function DockSearchKey() {
	const navigation = useNavigation()
	return (
		<RaisedKey
			lit={navigation.searchOpen}
			aria-label="Search"
			aria-haspopup="dialog"
			{...preloadOnIntent}
			onClick={() => {
				holdKeyboardForSearch()
				navigation.setSearchOpen(true)
			}}
		>
			<MagnifyingGlassIcon className="size-6 text-amber-400" aria-hidden />
		</RaisedKey>
	)
}

/** Phones, guests: the GoodWatch G, which opens the menu. */
export function DockMenuKey() {
	const { open, props } = useMenuKey()
	return (
		<RaisedKey lit={open} {...props} aria-label="Menu">
			<SiteEmblem height={24} />
		</RaisedKey>
	)
}

/** Desktop, guests: Sign in (quiet) and Sign up (amber outline: the header never holds a view's main action). */
export function GuestKeys() {
	const authHref = useAuthHref()
	return (
		<div className="flex shrink-0 items-center gap-1.5">
			<Link
				rel="nofollow"
				to={authHref("sign-in")}
				className="flex h-10 items-center whitespace-nowrap rounded-full px-3.5 text-[14px] font-semibold text-gray-200 hover:bg-white/[0.07]"
			>
				Sign in
			</Link>
			<PrimaryButton
				variant="outline"
				rel="nofollow"
				to={authHref("sign-up")}
				className="flex h-10 items-center whitespace-nowrap px-4 text-[14px]"
			>
				Sign up
			</PrimaryButton>
		</div>
	)
}
