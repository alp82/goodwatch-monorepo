import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { Link } from "@remix-run/react"
import { type GateFailure, FOLLOW_GATE_SCORES } from "~/domain/community"
import { EDIT_PROFILE_PATH, RATE_FALLBACK_PATH } from "~/domain/member-paths"

export function FollowGate({ gate, close }: { gate: GateFailure; close: () => void }) {
	const link = "block mt-1 font-bold text-white underline underline-offset-4"
	return (
		<Dialog open onClose={close} className="relative z-[100]">
			<div className="fixed inset-0 grid place-items-center bg-black/60 p-4">
				<DialogPanel className="max-w-sm space-y-4 rounded-2xl bg-gray-900 p-6 text-gray-300 shadow-xl ring-1 ring-white/15">
					<DialogTitle className="text-xl font-bold text-white">Before you follow</DialogTitle>
					{gate.missing.includes("scores") && (
						<p>
							Following opens after {FOLLOW_GATE_SCORES} scored titles. You've scored {gate.scored}.
							<Link className={link} to={RATE_FALLBACK_PATH}>
								Score titles
							</Link>
						</p>
					)}
					{gate.missing.includes("handle") && (
						<p>
							Pick a handle so people can see who follows them.
							<Link className={link} to={EDIT_PROFILE_PATH}>
								Pick a handle
							</Link>
						</p>
					)}
					{gate.missing.includes("email") && <p>Confirm your email to follow members.</p>}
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
