// A yes-or-no question before something goes for good: a post deleted from its card's menu, a review deleted from the
// score picker, a score cleared there. Over the score picker (`layer`), it carries the nested-overlay mark, so a
// surface underneath (the quick view, For you) leaves it alone.
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/react"
import { type ReactNode, useState } from "react"
import { NESTED_OVERLAY } from "~/ui/overlay"

export function Confirm({
	title,
	body,
	action,
	close,
	run,
	layer = "z-[100]",
}: {
	title: string
	body?: ReactNode
	action: string
	close: () => void
	run: () => Promise<void>
	/** Its stacking layer: above the score picker (z-[1100]) it is z-[1300], as the not-seen question is. */
	layer?: string
}) {
	const [busy, setBusy] = useState(false)
	return (
		<Dialog open onClose={close} className={`relative ${layer}`} {...NESTED_OVERLAY}>
			<div className="fixed inset-0 grid place-items-center bg-black/60 p-4">
				<DialogPanel
					data-confirm
					className="w-full max-w-sm rounded-2xl bg-gray-900 p-5 shadow-xl ring-1 ring-white/15"
				>
					<DialogTitle className="text-lg font-bold text-white">{title}</DialogTitle>
					{body && <p className="mt-2 text-sm text-gray-400">{body}</p>}
					<div className="mt-4 flex justify-end gap-2">
						<button
							type="button"
							onClick={close}
							className="h-10 cursor-pointer rounded-full px-4 text-sm font-semibold text-gray-300 hover:bg-white/10"
						>
							Cancel
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={async () => {
								setBusy(true)
								await run()
								setBusy(false)
								close()
							}}
							className="h-10 cursor-pointer rounded-full bg-red-500/90 px-5 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-50"
						>
							{action}
						</button>
					</div>
				</DialogPanel>
			</div>
		</Dialog>
	)
}
