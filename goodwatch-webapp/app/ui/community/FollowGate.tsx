import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { Link } from "@remix-run/react"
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

export function FollowGate({
	gate,
	close,
	purpose = "follow",
}: {
	gate: GateFailure
	close: () => void
	purpose?: keyof typeof WORDS
}) {
	const words = WORDS[purpose]
	const link = "block mt-1 font-bold text-white underline underline-offset-4"
	return (
		<Dialog open onClose={close} className="relative z-[100]">
			<div className="fixed inset-0 grid place-items-center bg-black/60 p-4">
				<DialogPanel className="max-w-sm space-y-4 rounded-2xl bg-gray-900 p-6 text-gray-300 shadow-xl ring-1 ring-white/15">
					<DialogTitle className="text-xl font-bold text-white">{words.title}</DialogTitle>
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
