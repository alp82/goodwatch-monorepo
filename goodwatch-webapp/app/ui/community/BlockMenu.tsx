import {
	Dialog,
	DialogPanel,
	DialogTitle,
	Menu,
	MenuButton,
	MenuItem,
	MenuItems,
} from "@headlessui/react"
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline"
import { useState } from "react"

function useBlock(handle: string, on: boolean) {
	const [pending, setPending] = useState(false)
	const [error, setError] = useState("")
	async function change() {
		setPending(true)
		try {
			const result = await fetch("/api/block", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ handle, on }),
			})
			if (!result.ok) throw new Error()
			// Discard all retained profile pages and palette answers, including the layout.
			window.location.reload()
		} catch {
			setPending(false)
			setError("Couldn't update this block. Try again.")
		}
	}
	return { pending, change, error }
}

export function BlockMenu({ handle }: { handle: string }) {
	const [open, setOpen] = useState(false)
	const { change, pending, error } = useBlock(handle, true)
	return (
		<>
			<Menu>
				<MenuButton
					aria-label="More"
					className="grid size-9 place-items-center rounded-full text-gray-300 hover:bg-white/10"
				>
					<EllipsisHorizontalIcon className="size-5" />
				</MenuButton>
				<MenuItems
					anchor="bottom end"
					className="z-50 mt-2 rounded-xl bg-gray-900 p-1.5 shadow-xl ring-1 ring-white/15"
				>
					<MenuItem>
						<button
							type="button"
							className="rounded-lg px-4 py-2 text-sm font-semibold text-red-300 data-focus:bg-white/10"
							onClick={() => setOpen(true)}
						>
							Block @{handle}
						</button>
					</MenuItem>
				</MenuItems>
			</Menu>
			<Dialog open={open} onClose={() => setOpen(false)} className="relative z-[100]">
				<div className="fixed inset-0 grid place-items-center bg-black/70 p-4">
					<DialogPanel className="max-w-md rounded-2xl bg-gray-900 p-6 text-gray-200 ring-1 ring-white/15">
						<DialogTitle className="mb-3 text-xl font-bold text-white">
							Block @{handle}?
						</DialogTitle>
						<p>
							You won't see each other on GoodWatch while signed in. Any follows between you end. @
							{handle} isn't told, and anything public stays public to people who aren't signed in.
						</p>
						{error && <p role="alert">{error}</p>}
						<div className="mt-6 flex justify-end gap-3 font-semibold">
							<button
								type="button"
								className="rounded-full px-4 py-2 hover:bg-white/10"
								onClick={() => setOpen(false)}
							>
								Cancel
							</button>
							<button
								type="button"
								disabled={pending}
								className="rounded-full bg-red-700 px-5 py-2 text-white"
								onClick={change}
							>
								Block
							</button>
						</div>
					</DialogPanel>
				</div>
			</Dialog>
		</>
	)
}

export function Unblock({ handle }: { handle: string }) {
	const { change, pending, error } = useBlock(handle, false)
	return (
		<span>
			<button
				type="button"
				className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-gray-100 hover:bg-white/20"
				disabled={pending}
				onClick={change}
				aria-label={`Unblock @${handle}`}
			>
				Unblock
			</button>
			{error && <span role="alert">{error}</span>}
		</span>
	)
}

export function BlockedMembers({ handles }: { handles: string[] }) {
	if (!handles.length) return null
	return (
		<section className="mt-6 max-w-2xl rounded-2xl bg-white/5 p-5 text-gray-200 ring-1 ring-white/10">
			<h2 className="mb-3 text-lg font-bold text-white">Blocked members</h2>
			<p className="mb-3 text-sm text-gray-400">Unblocking won't restore previous follows.</p>
			{handles.map((handle) => (
				<div key={handle} className="flex items-center justify-between gap-3 py-2">
					<span className="truncate">@{handle}</span>
					<Unblock handle={handle} />
				</div>
			))}
		</section>
	)
}
