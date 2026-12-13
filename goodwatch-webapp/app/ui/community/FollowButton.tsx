import { CheckIcon, PlusIcon, UserGroupIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { useState } from "react"
import { type FollowState, type GateFailure, followStateOf } from "~/domain/community"
import { clearLoaderCache } from "~/navigation/instant-navigation"
import { BUTTON_BOX } from "~/ui/my-pages/style"
import { FollowGate } from "./FollowGate"

const labels = {
	none: "Follow",
	followsYou: "Follow back",
	following: "Following",
	friends: "Friends",
}
export function FollowsYouTag() {
	return (
		<span className="shrink-0 rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[11px] font-semibold text-gray-300 max-md:hidden">
			Follows you
		</span>
	)
}
export function FollowButton({
	handle,
	state,
	guest = false,
	size = "md",
	onChange,
}: {
	handle: string
	state: FollowState
	guest?: boolean
	size?: "sm" | "md"
	onChange?: (state: FollowState, followers?: number) => void
}) {
	const [local, setLocal] = useState<FollowState | null>(null)
	const [pending, setPending] = useState(false)
	const [gate, setGate] = useState<GateFailure | null>(null)
	const [error, setError] = useState("")
	const current = local ?? state
	const active = current === "friends" || current === "following"
	const Icon = current === "friends" ? UserGroupIcon : active ? CheckIcon : PlusIcon
	const label = labels[current]
	const box =
		size === "md"
			? BUTTON_BOX + " min-w-32 max-sm:min-h-8 max-sm:min-w-26 max-sm:px-2 max-sm:text-[13px]"
			: "inline-flex h-8 min-w-26 items-center gap-1 px-2 text-[13px]"
	const cls = `${box} group justify-center rounded-full bg-white/10 font-bold whitespace-nowrap text-gray-100 ring-1 ring-white/15 transition-colors ring-inset hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white`
	if (guest)
		return (
			<Link
				className={cls}
				to={`/sign-in?redirectTo=${encodeURIComponent("/u/" + handle)}`}
				aria-label={`Follow @${handle}`}
			>
				<PlusIcon className="size-4" />
				Follow
			</Link>
		)
	async function toggle() {
		const next = followStateOf(!active, current === "friends" || current === "followsYou")
		setPending(true)
		setError("")
		setLocal(next)
		onChange?.(next)
		try {
			const response = await fetch("/api/follow", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ handle, on: !active }),
			})
			const data = await response.json()
			if (!response.ok) {
				if (data.gate) setGate(data.gate)
				else setError(data.error || "Couldn't update. Try again.")
			} else {
				clearLoaderCache()
				setLocal(data.state)
				onChange?.(data.state, data.followers)
				return
			}
		} catch {
			setError(active ? "Couldn't unfollow. Try again." : "Couldn't follow. Try again.")
		} finally {
			setPending(false)
		}
		setLocal(current)
		onChange?.(current)
	}
	return (
		<div className="relative">
			<button
				type="button"
				aria-label={`${active ? "Unfollow" : label} @${handle}`}
				aria-pressed={active}
				disabled={pending}
				className={cls}
				onClick={toggle}
			>
				<span
					className={`inline-flex items-center gap-1 ${active ? "group-hover:hidden group-focus-visible:hidden" : ""}`}
				>
					<Icon className="size-4" aria-hidden />
					{label}
				</span>
				{active && (
					<span className="hidden text-rose-300 group-hover:inline group-focus-visible:inline">
						Unfollow
					</span>
				)}
			</button>
			{gate && <FollowGate gate={gate} close={() => setGate(null)} />}
			{error && (
				<p
					role="alert"
					className="absolute top-full right-0 z-50 mt-1 w-52 rounded-lg bg-gray-800 p-2 text-sm text-rose-200 shadow-lg"
				>
					{error}
				</p>
			)}
		</div>
	)
}
