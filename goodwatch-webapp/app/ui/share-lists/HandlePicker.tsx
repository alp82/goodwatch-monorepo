// The one place a person chooses their handle: the onboarding step, the share flow, and profile settings all use it.
// A handle is permanent, so the form says so before anyone claims one.
import { useQueryClient } from "@tanstack/react-query"
import { useId, useState } from "react"
import { SIMILAR_TASTE_NAME } from "~/domain/profile"
import { useClaimHandle } from "~/routes/api.handle"
import { type ShareViewer, shareViewerQueryKey } from "~/routes/api.share-lists"
import { useHandleAvailability } from "~/ui/share-lists/useHandleAvailability"
import {
	HANDLE_MAX,
	HANDLE_MIN,
	handleFormatProblem,
	handleProblem,
	normalizeHandle,
} from "~/utils/handles"

export function HandlePicker({
	suggestion = "",
	submitLabel = "Claim handle",
	autoFocus = false,
	id: givenId,
	onClaimed,
}: {
	suggestion?: string
	submitLabel?: string
	autoFocus?: boolean
	id?: string
	onClaimed: (handle: string) => void
}) {
	// Unique per mount unless given: the onboarding banner renders its content twice (desktop and phone drawer).
	const autoId = useId()
	const id = givenId ?? `handle${autoId.replace(/:/g, "")}`
	const [input, setInput] = useState(suggestion)
	const [showErrors, setShowErrors] = useState(false)
	const status = useHandleAvailability(input)
	const claim = useClaimHandle()
	const queryClient = useQueryClient()
	const invalid = !status.handle || !!status.problem
	// An invalid submission reveals the rules locally. Only an available handle can be claimed.
	const disabled = claim.isPending || (!invalid && !status.available)

	let message: string | null = null
	let tone: "ok" | "error" | "muted" = "muted"
	if (invalid) {
		if (showErrors) {
			tone = "error"
			message = handleFormatProblem(status.handle)
				? `${HANDLE_MIN}–${HANDLE_MAX} characters · a–z, 0–9, _ · Letter first`
				: status.problem
		}
	} else if (status.checking) message = "Checking…"
	else if (status.checkFailed) [message, tone] = ["Couldn't check. Try again.", "error"]
	else if (status.unavailable) [message, tone] = [status.unavailableReason, "error"]
	else if (status.available) [message, tone] = ["Available", "ok"]
	if (claim.isError && claim.variables.handle === status.handle)
		[message, tone] = [claim.error.message, "error"]

	return (
		<form
			className="flex w-full flex-col gap-3"
			onSubmit={(e) => {
				e.preventDefault()
				if (invalid) {
					setShowErrors(true)
					return
				}
				if (disabled) return
				claim.mutate(
					{ handle: status.handle },
					{
						onSuccess: (profile) => {
							// Use the claim's answer instead of refetching, so nothing reads a stale "no handle" and
							// sends the person back to this step.
							queryClient.setQueryData<ShareViewer>(shareViewerQueryKey, {
								signedIn: true,
								handle: profile.handle,
								suggestedHandle: null,
							})
							onClaimed(profile.handle)
						},
					},
				)
			}}
		>
			<p id={`${id}-notice`} className="text-sm text-neutral-300">
				You may appear under {SIMILAR_TASTE_NAME}.
			</p>
			<div className="flex flex-col gap-1.5">
				<label
					htmlFor={`${id}-input`}
					className="text-xs font-bold tracking-[0.2em] text-neutral-400 uppercase"
				>
					Permanent handle
				</label>
				<div
					className={`flex items-center rounded-full border bg-white/10 px-4 focus-within:ring-2 ${tone === "error" ? "border-red-400 focus-within:ring-red-400" : "border-transparent focus-within:ring-white"}`}
				>
					<span className="text-neutral-400" aria-hidden>
						@
					</span>
					<input
						id={`${id}-input`}
						autoFocus={autoFocus}
						value={input}
						onBlur={() => setShowErrors(invalid)}
						onChange={(e) => {
							const next = e.target.value.replace(/\s/g, "").toLowerCase()
							setInput(next)
							if (showErrors && !handleProblem(normalizeHandle(next))) setShowErrors(false)
						}}
						maxLength={HANDLE_MAX + 1}
						autoComplete="off"
						autoCapitalize="none"
						spellCheck={false}
						placeholder="your_handle"
						aria-describedby={`${id}-notice ${id}-status ${id}-help`}
						aria-invalid={tone === "error"}
						className="w-full min-w-0 border-0 bg-transparent py-2.5 pl-1 text-white outline-none placeholder:text-neutral-500 focus:ring-0 focus:outline-none"
					/>
				</div>
				<p
					id={`${id}-status`}
					aria-live="polite"
					className={`min-h-5 text-sm ${tone === "ok" ? "text-emerald-400" : tone === "error" ? "text-red-400" : "text-neutral-400"}`}
				>
					{message}
				</p>
				<p id={`${id}-help`} className="break-words text-sm text-neutral-400">
					goodwatch.app/u/
					<span className="text-neutral-200">{status.handle || "your_handle"}</span>
				</p>
			</div>
			<button
				type="submit"
				disabled={disabled}
				className="rounded-full bg-white px-6 py-2.5 font-black text-black transition hover:bg-neutral-200 disabled:opacity-40"
			>
				{claim.isPending ? "Saving…" : submitLabel}
			</button>
		</form>
	)
}
