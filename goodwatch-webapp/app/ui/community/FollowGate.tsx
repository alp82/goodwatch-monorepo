import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { Link } from "@remix-run/react"
import { useEffect, useId, useRef } from "react"
import { type GateFailure, FOLLOW_GATE_SCORES } from "~/domain/community"

/** The gate's words: following, or posting in Talk (the same gate, Talk spec section 6). */
const WORDS = {
	follow: {
		title: "Before you follow",
		scores: "Following opens",
		handle: "Pick a handle so people can see who follows them.",
		email: "Confirm your email to follow members.",
	},
	react: {
		title: "Before you react",
		scores: "Reactions open",
		handle: "Pick a handle so people can see who reacted.",
		email: "Confirm your email to react.",
	},
	talk: {
		title: "Before you join in",
		scores: "Talk opens",
		handle: "Pick a handle so people know who's talking.",
		email: "Confirm your email to join in.",
	},
}
import { EDIT_PROFILE_PATH, RATE_FALLBACK_PATH } from "~/domain/member-paths"

/** What is missing before the member can join in, with the links that fix it. */
function GateLines({ gate, purpose }: { gate: GateFailure; purpose: keyof typeof WORDS }) {
	const words = WORDS[purpose]
	const link = "block mt-1 font-bold text-white underline underline-offset-4"
	return (
		<>
			{gate.missing.includes("scores") && (
				<p>
					{words.scores} after {FOLLOW_GATE_SCORES} scored titles. You've scored {gate.scored}.
					<Link className={link} to={RATE_FALLBACK_PATH}>
						Score titles
					</Link>
				</p>
			)}
			{gate.missing.includes("handle") && (
				<p>
					{words.handle}
					<Link className={link} to={EDIT_PROFILE_PATH}>
						Pick a handle
					</Link>
				</p>
			)}
			{gate.missing.includes("email") && <p>{words.email}</p>}
		</>
	)
}

export function FollowGate({
	gate,
	close,
	purpose = "follow",
}: {
	gate: GateFailure
	close: () => void
	purpose?: keyof typeof WORDS
}) {
	return (
		<Dialog open onClose={close} className="relative z-[100]">
			<div className="fixed inset-0 grid place-items-center bg-black/60 p-4">
				<DialogPanel className="max-w-sm space-y-4 rounded-2xl bg-gray-900 p-6 text-gray-300 shadow-xl ring-1 ring-white/15">
					<DialogTitle className="text-xl font-bold text-white">{WORDS[purpose].title}</DialogTitle>
					<GateLines gate={gate} purpose={purpose} />
					<button
						type="button"
						className="rounded-full bg-white/10 px-4 py-2 font-semibold text-white"
						onClick={close}
					>
						Close
					</button>
				</DialogPanel>
			</div>
		</Dialog>
	)
}

/**
 * Focuses `el` and scrolls the sheet it is in just enough to show it: focus alone with preventScroll can leave it below
 * the visible part of a scrolling sheet. Smooth unless the member asks for less motion.
 */
export function focusInView(el: HTMLElement | null) {
	if (!el) return
	el.focus({ preventScroll: true })
	const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
	el.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" })
}

/**
 * The same gate in place, for a form inside another dialog (the score picker's question): a dialog of its own would
 * open under it. It takes the focus and scrolls into view when it shows; Close gives the focus back to the form.
 */
export function GateNotice({
	gate,
	close,
	purpose = "talk",
}: {
	gate: GateFailure
	close: () => void
	purpose?: keyof typeof WORDS
}) {
	const box = useRef<HTMLDivElement>(null)
	const id = useId()
	useEffect(() => focusInView(box.current), [])
	return (
		<div
			ref={box}
			role="alert"
			aria-labelledby={id}
			tabIndex={-1}
			data-gate-notice
			className="mt-3 space-y-3 rounded-xl bg-white/[0.04] p-4 text-sm text-gray-300 ring-1 ring-inset ring-amber-300/30 outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
		>
			<p id={id} className="font-bold text-white">
				{WORDS[purpose].title}
			</p>
			<GateLines gate={gate} purpose={purpose} />
			<button
				type="button"
				className="h-9 cursor-pointer rounded-full bg-white/10 px-4 font-semibold text-white hover:bg-white/20"
				onClick={close}
			>
				Close
			</button>
		</div>
	)
}
