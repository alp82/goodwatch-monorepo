// "Want to say why?" after a score on a title page (Talk spec, section 8): a short line near the bottom of the screen
// that opens the review side of Talk's composer. It shows once per new score, and only without a review.
import { XMarkIcon } from "@heroicons/react/24/outline"
import { useEffect, useRef, useState } from "react"
import { useUserScore } from "~/hooks/useUserDataAccessors"
import { scoreLabels } from "~/utils/ratings"
import { OPEN_REVIEW_EVENT } from "./Composer"

export function ReviewNudge({
	mediaType,
	tmdbId,
}: {
	mediaType: "movie" | "show"
	tmdbId: number
}) {
	const data = useUserScore(mediaType, tmdbId)
	const score = data?.score ?? null
	const review = (data as { review?: string | null } | null)?.review ?? null
	const seen = useRef<number | null | undefined>(undefined)
	const [shown, setShown] = useState<number | null>(null)

	useEffect(() => {
		if (seen.current === undefined) {
			seen.current = score
			return
		}
		if (score && score !== seen.current && !review) setShown(score)
		seen.current = score
	}, [score, review])
	useEffect(() => {
		if (!shown) return
		const timer = window.setTimeout(() => setShown(null), 10_000)
		return () => window.clearTimeout(timer)
	}, [shown])

	if (!shown) return null
	return (
		<output className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-gray-900/95 p-3 pl-4 shadow-2xl ring-1 ring-white/15 backdrop-blur sm:bottom-6">
			<p className="min-w-0 flex-1 text-sm text-gray-200">
				<span className="font-semibold text-white">{scoreLabels[shown]}.</span> Want to say why?
			</p>
			<button
				type="button"
				onClick={() => {
					setShown(null)
					window.dispatchEvent(new Event(OPEN_REVIEW_EVENT))
				}}
				className="h-9 shrink-0 cursor-pointer rounded-full bg-amber-400 px-4 text-sm font-bold text-gray-950 hover:bg-amber-300"
			>
				Write a review
			</button>
			<button
				type="button"
				aria-label="Close"
				onClick={() => setShown(null)}
				className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white"
			>
				<XMarkIcon className="h-5 w-5" />
			</button>
		</output>
	)
}
