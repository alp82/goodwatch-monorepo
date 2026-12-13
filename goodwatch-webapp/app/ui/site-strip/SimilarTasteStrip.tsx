import { useNavigate } from "@remix-run/react"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { SIMILAR_TASTE_NAME, CONFIRM_VISIBILITY_PATH } from "~/domain/profile"
import { queryKeyAccountSummary } from "~/ui/account/useAccountSummary"
import { SiteStrip, STRIP_BUTTON, STRIP_QUIET } from "./SiteStrip"

async function record(similarTasteNotice: "shown" | "seen") {
	const response = await fetch("/api/profile/settings", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ similarTasteNotice }),
		keepalive: true,
	})
	if (!response.ok || !(await response.json()).ok) throw new Error("Could not save notice")
}

export function SimilarTasteStrip({ shown, className }: { shown: boolean; className?: string }) {
	const container = useRef<HTMLDivElement>(null)
	const client = useQueryClient()
	const navigate = useNavigate()
	const [state, setState] = useState<"idle" | "opening" | "saving" | "error" | "done">("idle")
	// A loader, preload or background tab must never start the seven days.
	useEffect(() => {
		const node = container.current
		if (shown || !node || typeof IntersectionObserver === "undefined") return
		let visible = false
		const stop = () => {
			observer.disconnect()
			document.removeEventListener("visibilitychange", check)
		}
		const check = () => {
			if (!visible || document.visibilityState !== "visible") return
			stop()
			// On failure the clock stays stopped. The next visit can retry.
			void record("shown").catch(() => {})
		}
		const observer = new IntersectionObserver(
			([entry]) => {
				visible = entry.isIntersecting && entry.intersectionRatio >= 0.5
				check()
			},
			{ threshold: 0.5 },
		)
		observer.observe(node)
		document.addEventListener("visibilitychange", check)
		return stop
	}, [shown])
	async function acknowledge(choose: boolean) {
		// Collapse before Edit profile scrolls to the switch, even on a slow save.
		setState(choose ? "opening" : "saving")
		if (choose) navigate(CONFIRM_VISIBILITY_PATH)
		try {
			await record("seen")
			setState("done")
			void client.invalidateQueries({ queryKey: queryKeyAccountSummary })
		} catch {
			setState("error")
		}
	}
	if (state === "done") return null
	return (
		<div ref={container} hidden={state === "opening"} className={className}>
			<SiteStrip
				label={SIMILAR_TASTE_NAME}
				title={`Other members will soon see you under ${SIMILAR_TASTE_NAME}`}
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
