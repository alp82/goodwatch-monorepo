// The bell: members only, in the desktop header between search and Menu, and in the phone's top bar next to search.
// Its number is the Inbox's own, never added to the New episodes signal. The list behind it (InboxPanel.tsx) loads on
// first open, so the header carries only the button.
import { BellIcon } from "@heroicons/react/24/outline"
import { BellIcon as BellSolid } from "@heroicons/react/24/solid"
import { Suspense, lazy, useRef, useState } from "react"
import { useUser } from "~/utils/auth"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import { InboxMark } from "./InboxMark"
import { useInboxCount } from "./useInbox"

const loadPanel = () => import("./InboxPanel")
const InboxPanel = lazy(reloadOnStaleChunk(loadPanel))

function useBell() {
	const { user, loading } = useUser()
	const count = useInboxCount()?.count ?? 0
	const [open, setOpen] = useState(false)
	const button = useRef<HTMLButtonElement>(null)
	const close = () => {
		setOpen(false)
		button.current?.focus({ preventScroll: true })
	}
	return { member: !loading && Boolean(user), count, open, setOpen, close, button }
}

const label = (count: number) => (count ? `Inbox, ${count} new` : "Inbox")

/** Desktop: the bell and its panel under it. */
export function HeaderInboxBell() {
	const bell = useBell()
	if (!bell.member) return null
	return (
		<div className="relative shrink-0">
			<button
				ref={bell.button}
				type="button"
				data-inbox-bell
				aria-label={label(bell.count)}
				aria-haspopup="dialog"
				aria-expanded={bell.open}
				onPointerEnter={() => void loadPanel()}
				onFocus={() => void loadPanel()}
				onClick={() => (bell.open ? bell.close() : bell.setOpen(true))}
				className={`relative flex size-10 cursor-pointer items-center justify-center rounded-full ring-1 ring-white/10 outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
					bell.open
						? "bg-white/10 text-white"
						: "text-gray-300 hover:bg-white/[0.07] hover:text-white"
				}`}
			>
				{bell.open ? (
					<BellSolid className="size-5" aria-hidden />
				) : (
					<BellIcon className="size-5" aria-hidden />
				)}
				<InboxMark n={bell.count} className="absolute -top-1.5 -right-1.5" />
			</button>
			{bell.open && (
				<Suspense fallback={null}>
					<InboxPanel kind="panel" onClose={bell.close} bell={bell.button} />
				</Suspense>
			)}
		</div>
	)
}

/** Phones: the bell in the top bar opens the same short list as a sheet from the bottom. */
export function PhoneInboxBell() {
	const bell = useBell()
	if (!bell.member) return null
	return (
		<>
			<button
				ref={bell.button}
				type="button"
				data-inbox-bell
				aria-label={label(bell.count)}
				aria-haspopup="dialog"
				aria-expanded={bell.open}
				onClick={() => bell.setOpen(true)}
				className="relative flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-gray-200 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]"
			>
				<BellIcon className="size-5" aria-hidden />
				<InboxMark n={bell.count} className="absolute -top-1.5 -right-1.5" />
			</button>
			{bell.open && (
				<Suspense fallback={null}>
					<InboxPanel kind="sheet" onClose={bell.close} bell={bell.button} />
				</Suspense>
			)}
		</>
	)
}
