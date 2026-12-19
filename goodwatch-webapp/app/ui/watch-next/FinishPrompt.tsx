// After "I watched it": the score control in a dialog, its Seen switch on (off takes the watch back), with Rate later,
// and the toast that names what rose into the hero, with Undo. A member gets an optional "Why?" under the score on the
// same sheet, with one Done (ui/scoring/ReviewScoreDialog.tsx); a guest's dialog closes with the score.
import { Suspense, lazy, useMemo, useState } from "react"
import type { WatchNext } from "~/server/watch-next.server"
import { SeenSwitch } from "~/ui/details/hero/seen-score-faces"
import { UndoToast } from "~/ui/title-actions/UndoToast"
import { useUser } from "~/utils/auth"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import type { Finished } from "./useFinish"

const TitleScoreDialog = lazy(reloadOnStaleChunk(() => import("~/ui/scoring/TitleScoreDialog")))

// The date line of the dialog, with the date choice behind its "Change": loaded when the dialog first shows it.
const WatchedLine = lazy(reloadOnStaleChunk(() => import("~/ui/watch-log/WatchedLine")))

export function FinishPrompt({
	finished,
	onClose,
	onUnwatch,
}: {
	finished: Finished | null
	onClose: (scored: boolean) => void
	/** The Seen switch turned off: take the watch back, and the score when one was given here (`scored`). */
	onUnwatch: (scored: boolean) => void
}) {
	const title = finished?.title
	const { user } = useUser()
	/** A score given in this dialog: Done and Close then say so. */
	const [scored, setScored] = useState<number | null>(null)
	const scoredHere = scored != null && scored === finished?.id
	// One promise per "I watched it", so the line doesn't start over when the dialog renders again.
	const watchId = useMemo(
		() => finished?.undo?.then((undo) => undo?.watchId ?? null) ?? null,
		[finished?.undo],
	)
	if (!title) return null
	return (
		<Suspense fallback={null}>
			<TitleScoreDialog
				open
				media={{
					mediaType: title.media_type,
					details: { tmdb_id: title.tmdb_id, title: title.title },
				}}
				onClose={() => onClose(scoredHere)}
				onRated={() => {
					if (user && finished) setScored(finished.id)
					else onClose(true)
				}}
				origin={user ? "finish" : null}
				together
				pill
				aside={<SeenSwitch on onPress={() => onUnwatch(scoredHere)} />}
				footer={
					<>
						{title.media_type === "movie" && watchId && (
							<Suspense fallback={null}>
								<WatchedLine movieId={title.tmdb_id} watchId={watchId} />
							</Suspense>
						)}
						{!scoredHere && (
							<div className="mt-4 flex justify-end">
								<button
									type="button"
									onClick={() => onClose(false)}
									className="cursor-pointer rounded-lg px-3 py-2 text-sm text-gray-300 hover:bg-white/10"
								>
									Rate later
								</button>
							</div>
						)}
					</>
				}
			/>
		</Suspense>
	)
}

export function FinishToast({
	toast,
	data,
	onUndo,
	onDismiss,
}: {
	toast: Finished | null
	data: WatchNext | null
	onUndo: () => void
	onDismiss: () => void
}) {
	const next = data?.hero && data.hero.key !== toast?.title.key ? data.hero : null
	return (
		<UndoToast
			toast={
				toast && {
					id: toast.id,
					text: next ? `Watch next: ${next.title}` : `${toast.title.title} moved to Seen`,
				}
			}
			onUndo={onUndo}
			onDismiss={onDismiss}
			// Phones: above the slab (its buttons and the navigation).
			className="bottom-40 lg:bottom-6"
		/>
	)
}
