import type { MetaFunction } from "@remix-run/node"
import { useState } from "react"
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline"
import { SettingsPage } from "~/ui/settings/SettingsPage"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
export { pageHeaders as headers } from "~/utils/headers"
export const meta: MetaFunction = () => [
	{ title: "Export | Settings | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

export default function SettingsExport() {
	const [state, setState] = useState<"ready" | "loading" | "failed" | "busy" | "saved">("ready")
	async function download() {
		setState("loading")
		try {
			const response = await fetch("/api/export", {
				method: "POST",
				headers: { "X-GoodWatch-Action": "1" },
			})
			if (response.status === 429) return setState("busy")
			if (!response.ok || !response.headers.get("Content-Type")?.includes("application/json"))
				throw new Error()
			const url = URL.createObjectURL(await response.blob())
			const link = document.createElement("a")
			link.href = url
			link.download = "goodwatch.json"
			link.click()
			setTimeout(() => URL.revokeObjectURL(url), 60000)
			setState("saved")
		} catch {
			setState("failed")
		}
	}
	return (
		<SettingsPage title="Export" intro="Keep a copy of your GoodWatch library.">
			<section className="max-w-xl rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6">
				<h3 className="text-lg font-semibold text-white">Your library as JSON</h3>
				<p className="mt-2 text-sm leading-6 text-gray-300">
					Includes your scores and reviews, watch history, show progress, Want to See and your
					lists. Movies and shows are identified by their TMDB IDs.
				</p>
				<p className="mt-3 text-sm text-gray-400">
					The file includes private lists. Keep it somewhere safe.
				</p>
				<PrimaryButton
					variant="pill"
					disabled={state === "loading"}
					onClick={download}
					className="mt-5 inline-flex min-h-11 items-center gap-2 px-5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 disabled:opacity-60"
				>
					<ArrowDownTrayIcon className="size-5" aria-hidden />
					{state === "loading" ? "Preparing file…" : "Download JSON"}
				</PrimaryButton>
				<output className="block text-sm text-gray-300">
					{state === "failed" ? (
						<span className="block mt-3 text-red-300">
							Couldn’t download your file. Check that you’re signed in and try again.
						</span>
					) : state === "busy" ? (
						<span className="block mt-3 text-red-300">
							You’ve downloaded several copies just now. Try again in a few minutes.
						</span>
					) : state === "saved" ? (
						<span className="block mt-3">
							Download started. Look for goodwatch.json in your downloads.
						</span>
					) : null}
				</output>
			</section>
		</SettingsPage>
	)
}
