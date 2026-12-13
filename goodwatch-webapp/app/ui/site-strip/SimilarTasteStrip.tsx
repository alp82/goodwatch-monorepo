import { useNavigate } from "@remix-run/react"
import { useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { SIMILAR_TASTE_NAME, CONFIRM_VISIBILITY_PATH } from "~/domain/profile"
import { queryKeyAccountSummary } from "~/ui/account/useAccountSummary"
import { SiteStrip, STRIP_BUTTON, STRIP_QUIET } from "./SiteStrip"

async function record() {
	const response = await fetch("/api/profile/settings", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ similarTasteNotice: "seen" }),
		keepalive: true,
	})
	if (!response.ok || !(await response.json()).ok) throw new Error("Could not save notice")
}

export function SimilarTasteStrip({ className }: { className?: string }) {
	const client = useQueryClient()
	const navigate = useNavigate()
	const [state, setState] = useState<"idle" | "opening" | "saving" | "error" | "done">("idle")
	async function acknowledge(choose: boolean) {
		// Collapse before Edit profile scrolls to the switch, even on a slow save.
		setState(choose ? "opening" : "saving")
		if (choose) navigate(CONFIRM_VISIBILITY_PATH)
		try {
			await record()
			setState("done")
			void client.invalidateQueries({ queryKey: queryKeyAccountSummary })
		} catch {
			setState("error")
		}
	}
	if (state === "done") return null
	return (
		<div hidden={state === "opening"} className={className}>
			<SiteStrip
				label={SIMILAR_TASTE_NAME}
				title={`Other members can see you under ${SIMILAR_TASTE_NAME}`}
				actions={
					<>
						<button
							type="button"
							className={STRIP_BUTTON}
							disabled={state === "saving"}
							onClick={() => acknowledge(true)}
						>
							Edit privacy
						</button>
						<button
							type="button"
							className={STRIP_QUIET}
							disabled={state === "saving"}
							onClick={() => acknowledge(false)}
						>
							Got it
						</button>
					</>
				}
			>
				on their Taste page and in connected AI apps.
				{state === "error" && (
					<span role="alert" className="block text-amber-200">
						Couldn’t save. Try again.
					</span>
				)}
			</SiteStrip>
		</div>
	)
}
