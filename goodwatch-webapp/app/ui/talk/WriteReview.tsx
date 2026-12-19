// Talk's invitation to review a title, at the top of its stream. A member without a review gets "Write a review",
// which opens the score picker with its review field open under the keys (ReviewScoreDialog). A review already on Talk
// shows nothing here: its card in the stream has it, with Edit and Delete, and an imported one waits in ImportPrompt.
// Only a private note, which has no card, shows small (ReviewPreview) and opens in place. A guest gets "Be the first to
// review" with the site's Create account call to action.
import { FingerPrintIcon, PencilSquareIcon } from "@heroicons/react/20/solid"
import { useQueryClient } from "@tanstack/react-query"
import { Link, useLocation } from "@remix-run/react"
import { Suspense, lazy, useEffect, useRef, useState } from "react"
import { useUserScore } from "~/hooks/useUserDataAccessors"
import type { Score } from "~/server/scores.server"
import { CtaPill } from "~/ui/start/taste/SaveTaste"
import "~/ui/start/taste/cta-go.css"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import { myReviewKey, useMyReview } from "./my-review"
import { ReviewPreview, ScoreSquare, whyQuestion } from "./ReviewWords"
import type { TalkContext } from "./TalkStream"

const TitleScoreDialog = lazy(reloadOnStaleChunk(() => import("~/ui/scoring/TitleScoreDialog")))

const BOX =
	"flex flex-col gap-4 rounded-2xl px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"

export function WriteReview({
	ctx,
	mediaType,
	tmdbId,
}: {
	ctx: TalkContext
	mediaType: "movie" | "show"
	tmdbId: number
}) {
	const client = useQueryClient()
	const scored = useUserScore(mediaType, tmdbId)
	const score = (scored?.score as Score | undefined) ?? null
	const mine = useMyReview(mediaType, tmdbId)
	const [writing, setWriting] = useState(false)
	const [editing, setEditing] = useState(false)
	// A review changed in the stream (its card's edit, delete) shows here too.
	const ownNow = ctx.stream ? `${ctx.stream.myReview?.state}:${ctx.stream.myReview?.text}` : null
	const ownBefore = useRef(ownNow)
	useEffect(() => {
		const before = ownBefore.current
		ownBefore.current = ownNow
		if (before != null && ownNow != null && before !== ownNow)
			void client.invalidateQueries({ queryKey: myReviewKey(mediaType, tmdbId) })
	}, [ownNow, client, mediaType, tmdbId])

	const state = ctx.stream?.myReview?.state ?? mine.data?.state
	if (state && state !== "private") return null
	// With words written there is usually nothing to show here, so no placeholder that would fold away again.
	if (mine.isPending)
		return scored?.review ? null : <div aria-busy className="h-24 rounded-2xl bg-white/[0.03]" />
	const title = { mediaType, tmdbId }
	if (mine.data)
		return (
			<ReviewPreview
				title={title}
				score={score}
				review={mine.data}
				origin="talk"
				open={editing}
				onOpen={() => setEditing(true)}
				onFold={() => setEditing(false)}
				onSaved={() => setEditing(false)}
				lead={score != null ? <ScoreSquare score={score} small /> : undefined}
			/>
		)
	return (
		<div className={`${BOX} bg-white/[0.04] ring-1 ring-white/10`} data-write-review>
			<div className="flex min-w-0 items-center gap-3">
				{score != null && <ScoreSquare score={score} />}
				<div className="min-w-0">
					<p className="text-lg font-bold text-white">
						{score != null ? whyQuestion(score) : `Seen ${ctx.titleName}?`}
					</p>
					<p className="mt-0.5 text-sm text-gray-400">
						{score != null
							? "A few words are enough. They show here for everyone."
							: "Score it and say why in a few words."}
					</p>
				</div>
			</div>
			<div className="shrink-0 self-start sm:self-auto">
				<CtaPill icon={<PencilSquareIcon />} onClick={() => setWriting(true)}>
					Write a review
				</CtaPill>
			</div>
			{writing && (
				<Suspense fallback={null}>
					<TitleScoreDialog
						open
						media={{ mediaType, details: { tmdb_id: tmdbId, title: ctx.titleName } }}
						origin="talk"
						startWithWhy
						pill
						onClose={() => setWriting(false)}
					/>
				</Suspense>
			)}
		</div>
	)
}

/** A guest's invitation: the first review, or one more, with Create account that comes back to Talk. */
export function GuestInvite({ titleName, posts }: { titleName: string; posts: number }) {
	const { pathname } = useLocation()
	const back = encodeURIComponent(`${pathname}#talk`)
	return (
		<div className={`${BOX} border border-dashed border-white/15`} data-talk-invite>
			<div className="min-w-0">
				<p className="text-lg font-bold text-white">
					{posts ? `Review ${titleName}` : `Be the first to review ${titleName}`}
				</p>
				<p className="mt-1 text-sm text-gray-400">
					Score it, say why in a few words, and it shows here for everyone.
				</p>
			</div>
			<div className="flex shrink-0 flex-col items-start gap-2 sm:items-center">
				<CtaPill to={`/sign-up?redirectTo=${back}`} icon={<FingerPrintIcon />}>
					Create account
				</CtaPill>
				<p className="text-xs text-gray-400">
					Have one?{" "}
					<Link
						to={`/sign-in?redirectTo=${back}`}
						className="font-semibold text-amber-300 underline-offset-4 hover:underline"
					>
						Sign in
					</Link>
				</p>
			</div>
		</div>
	)
}
