// The person's Seen and score, one control: two halves of one frame, because they go together. The title page's
// hero has it in its ratings, the quick view (ui/quick-view) in its footer, through TitleControl. A movie is [Seen | score]; a show a member tracks is [status ▾ | score]; a show for a guest, or one
// without an episode list, is [Seen | score] too.
//
// - Seen on a movie that isn't Seen records a watch for now (the watch log's toast offers another date), then asks
//   for the score; the picker then offers to change the watch's date. On a Seen movie it opens the watch log, as
//   before: pressing Seen never removes a watch.
// - The score half opens the score picker (ScoreDialog), with a member's review field open under its keys
//   (ReviewScoreDialog). Beside a member's score, "Review it" (or "Edit review") opens it with the field focused. For a movie, the picker's title carries a Seen switch: on
//   records a watch, off asks first (NotSeenConfirm), because the score and the logged watches go with it. Clear
//   score asks the same when the score's watch is the movie's only one, since the movie stops being Seen with it.
// - A score marks a movie Seen (rating records a watch). A show's score never changes its status: after a first
//   score on a show that isn't started, the picker asks "How far are you?" (ui/tracking/HeroStatus.tsx).
//
// The picker, the question, the confirmation, and the tracked status with its menu load on first use.
//
// The title page's control (`onPage`) also answers the page's own window events: the tracked show's prompt to rate
// opens its picker, and a score that is due is said in its score half. A copy elsewhere (the quick view) keeps out;
// for a tracked show it hosts the toasts and the date dialog of the show's tracking itself, which the title page's
// hero hosts there.
import { Suspense, lazy, useEffect, useRef, useState } from "react"
import { useSeenToggle } from "~/hooks/useSeenToggle"
import { useUserScore, useWatchState } from "~/hooks/useUserDataAccessors"
import UserAction from "~/ui/auth/UserAction"
import {
	HALF_FOCUS,
	LEFT_HALF,
	RIGHT_HALF,
	ReviewFace,
	ScoreFace,
	SeenFace,
	SeenSwitch,
	SplitFrame,
	StatusFace,
} from "~/ui/details/hero/seen-score-faces"
import { SEEN_INSTRUCTIONS, useTitleActions } from "~/ui/title-actions/useTitleActions"
import { useEpisodeTracking } from "~/ui/tracking/gate"
import { STATUS_LOOK } from "~/ui/tracking/status-look"
import { useScoreAction } from "~/ui/user/actions/ScoreAction"
import { useUser } from "~/utils/auth"
import type { ReviewDraft } from "~/ui/talk/review-draft"
import { useOpenedOnce } from "~/utils/first-use"
import { useHydrated } from "~/utils/hydrated"
import { scoreLabels } from "~/utils/ratings"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import { useReplayedTap } from "~/utils/useReplayedTap"

const loadScoreDialog = () => import("~/ui/scoring/ReviewScoreDialog")
const ScoreDialog = lazy(reloadOnStaleChunk(loadScoreDialog))
const preloadScoreDialog = () => {
	void loadScoreDialog().catch(() => {})
}
const NotSeenConfirm = lazy(reloadOnStaleChunk(() => import("~/ui/details/hero/NotSeenConfirm")))
const loadHeroStatus = () => import("~/ui/tracking/HeroStatus")
const HeroStatus = lazy(reloadOnStaleChunk(loadHeroStatus))
const HowFar = lazy(
	reloadOnStaleChunk(() => loadHeroStatus().then((module) => ({ default: module.HowFar }))),
)
const TrackingHost = lazy(
	reloadOnStaleChunk(() => loadHeroStatus().then((module) => ({ default: module.TrackingHost }))),
)

/** Sent on `window` to open the picker from elsewhere on the page: the prompt to rate of a tracked show. */
const OPEN_SCORE_EVENT = "gw:open-score"
/** Sent on `window` when the server has answered a score, so that what depends on it can be read again. */
export const SCORE_SAVED_EVENT = "gw:score-saved"
/**
 * Sent by a tracked show's hero (ui/tracking/HeroTracking.tsx) when a score is due or no longer due: its detail is
 * "partway" after a few episodes, "all" once every episode is watched, or null. The score half then says so.
 */
export const RATE_DUE_EVENT = "gw:rate-due"

export function openScorePicker() {
	preloadScoreDialog()
	window.dispatchEvent(new Event(OPEN_SCORE_EVENT))
}

/** What the control reads of a title. `MovieResult` and `ShowResult` have it; a quick view builds it. */
export interface ControlMedia {
	mediaType: "movie" | "show"
	details: {
		tmdb_id: number
		title: string
		poster_path?: string | null
		release_year?: string | number | null
		number_of_episodes?: number | null
		in_production?: boolean
	}
}

/**
 * What the person changed with the control, for a surface that answers it (the explorer's confirmations). "seen"
 * that asked for the score comes once the picker closes, and only when the title is Seen by then: the movie watch
 * log records the watch on its own, and the picker's switch can take it back.
 */
export type TitleChange = "want" | "unwant" | "seen" | "unseen" | "scored"

export default function SeenScore({
	media,
	className = "",
	onPage = true,
	layer,
	onChange,
}: {
	media: ControlMedia
	className?: string
	/** The title page's own control: taller from lg up, and it answers the page's window events. */
	onPage?: boolean
	/** The score picker's stacking layer, above a surface that is itself an overlay. */
	layer?: string
	onChange?: (change: TitleChange) => void
}) {
	const { mediaType } = media
	const tmdbId = media.details.tmdb_id
	const movie = mediaType === "movie"
	const { user } = useUser()
	const hydrated = useHydrated()
	const scored = useUserScore(mediaType, tmdbId)
	const score = scored?.score ?? null
	const reviewed = Boolean(scored?.review?.trim())
	const entry = useWatchState(mediaType, tmdbId)
	const tracked = useEpisodeTracking(media)
	const { rate, isPending } = useScoreAction(media)
	const a = useTitleActions(media)

	const [open, setOpen] = useState(false)
	/** The picker was opened from Review it: the field takes the focus. */
	const [writing, setWriting] = useState(false)
	/** The picker was opened by marking the title Seen: it offers to skip. */
	const [afterSeen, setAfterSeen] = useState(false)
	/** A first score on a show that isn't started: the picker asks how far next. */
	const [howFar, setHowFar] = useState(false)
	/** Asking before the movie stops being Seen: from the switch, or from Clear score when the score's watch is the only one. */
	const [confirming, setConfirming] = useState<"switch" | "clear" | null>(null)
	const opened = useOpenedOnce(open)
	const scoreButton = useRef<HTMLButtonElement>(null)
	const seenButton = useRef<HTMLButtonElement>(null)
	const root = useRef<HTMLDivElement>(null)

	/** The words written in the picker's review field while it is open. */
	const written = useRef<ReviewDraft | null>(null)
	/**
	 * Words carried past the picker while Change date has it closed for the watch log: the next opening for this
	 * title starts with them. Any other close lets them go, as closing does.
	 */
	const carried = useRef<{ key: string; draft: ReviewDraft } | null>(null)
	const draftKey = `${mediaType}:${tmdbId}`

	/** Seen was marked and the picker asked for the score: the surface hears of it once the picker is done. */
	const seenLater = useRef(false)
	/** The picker that Seen opened is done: "seen" is said once the title is Seen (at once, when it already is). */
	const [awaitSeen, setAwaitSeen] = useState(false)
	const close = () => {
		written.current = null
		carried.current = null
		setOpen(false)
		setWriting(false)
		setAfterSeen(false)
		setHowFar(false)
		if (seenLater.current) {
			seenLater.current = false
			setAwaitSeen(true)
		}
	}
	useEffect(() => {
		if (!awaitSeen || open || !a.seen) return
		setAwaitSeen(false)
		onChange?.("seen")
	}, [awaitSeen, open, a.seen])
	/** Seen asks for the score of a title without one; with a score the surface hears of it once it is Seen. */
	const askAfterSeen = () => {
		preloadScoreDialog()
		seenLater.current = true
		setAfterSeen(true)
		setOpen(true)
	}

	const [due, setDue] = useState<"partway" | "all" | null>(null)
	useEffect(() => {
		if (!onPage) return
		const onDue = (event: Event) => setDue((event as CustomEvent<"partway" | "all" | null>).detail)
		window.addEventListener(RATE_DUE_EVENT, onDue)
		return () => window.removeEventListener(RATE_DUE_EVENT, onDue)
	}, [onPage])

	useEffect(() => {
		if (!onPage) return
		const onOpen = () => setOpen(true)
		window.addEventListener(OPEN_SCORE_EVENT, onOpen)
		return () => window.removeEventListener(OPEN_SCORE_EVENT, onOpen)
	}, [onPage])

	const wasPending = useRef(false)
	useEffect(() => {
		if (onPage && wasPending.current && !isPending)
			window.dispatchEvent(new Event(SCORE_SAVED_EVENT))
		wasPending.current = isPending
	}, [isPending, onPage])

	// The hero is in the server's HTML, so a tap can come before the app's script; the mark carries what Seen showed.
	useReplayedTap("seen", (el) => Boolean(root.current?.contains(el)))
	// The score half too: a tap from before the app was there opens the picker once it is ready.
	useReplayedTap("score", (el) => Boolean(root.current?.contains(el)))

	// Marking a title Seen asks for its score next (useTitleActions decides when). The surface hears of that Seen once
	// the picker is done, also when the movie watch log's host took the press and records the watch itself.
	const pressSeen = (event: { currentTarget: EventTarget | null }) => {
		let asked = false
		const toggled = a.toggleSeen(event, () => {
			asked = true
			askAfterSeen()
		})
		// Otherwise, with the movie watch log, the press opened the log of a Seen movie: nothing changed yet.
		if (!asked && toggled) onChange?.(a.seen ? "unseen" : "seen")
	}

	// A show's Seen from its status (the tracked half's menus), away from the title page: it asks for the score as
	// Seen does everywhere, and the surface hears of it. The title page's hero says when a score is due instead.
	const seenFromStatus = onPage
		? undefined
		: () => {
				if (score === null) askAfterSeen()
				else setAwaitSeen(true)
			}

	// The score dialog's switch. Off takes a single watch from a movie without a score at once; with a score or more
	// watches to lose, it asks first.
	const seenToggle = useSeenToggle(mediaType, tmdbId)
	const pressSwitch = () => {
		if (!a.seen) a.toggleSeen(null, null)
		else if (score === null && seenToggle.watches <= 1) seenToggle.toggle("remove")
		else setConfirming("switch")
	}
	// Clearing the score takes its watch: a movie with no other watch stops being Seen, so that asks first.
	const clearAsks = movie && Boolean(user) && score !== null && seenToggle.watches <= 1
	const clearScore = () => {
		if (clearAsks) setConfirming("clear")
		else rate(null)
	}

	const seenHalf = (
		<UserAction instructions={SEEN_INSTRUCTIONS}>
			<button
				ref={seenButton}
				type="button"
				aria-pressed={a.seen}
				aria-label={
					a.seen ? (movie ? "Seen. Open your watches" : "Seen. Take it back") : "Mark as Seen"
				}
				data-seen-half={a.seen ? "on" : "off"}
				data-replay-tap={`seen:${a.seen ? "on" : "off"}`}
				disabled={a.seenPending}
				onPointerEnter={a.seenLog?.onPointerEnter}
				onFocus={a.seenLog?.onFocus}
				onClick={pressSeen}
				className={`flex h-full cursor-pointer rounded-l-xl hover:brightness-110 disabled:cursor-wait ${a.seen ? "" : "hover:bg-white/10"} ${HALF_FOCUS}`}
			>
				<SeenFace seen={a.seen} count={a.seenLog?.count ?? null} />
			</button>
		</UserAction>
	)

	// A tracked show's status, as the member data has it, until its tracking is read.
	const show = media.mediaType === "show" ? media : null
	const episodes = show?.details.number_of_episodes
	const firstStatus = (
		<span className={`flex h-full ${LEFT_HALF}`}>
			<StatusFace
				tone={entry?.state ?? "none"}
				label={entry ? STATUS_LOOK[entry.state].word : "Not started"}
				detail={
					entry
						? entry.episodesWatched && episodes
							? `${entry.episodesWatched}/${episodes}`
							: null
						: "Set status"
				}
			/>
		</span>
	)
	const left = !tracked ? (
		seenHalf
	) : hydrated ? (
		<Suspense fallback={firstStatus}>
			<HeroStatus media={media} first={firstStatus} seenHalf={seenHalf} onSeen={seenFromStatus} />
		</Suspense>
	) : (
		firstStatus
	)

	const ask =
		due === "all"
			? "How was it?"
			: !show || !entry
				? "Rate it"
				: entry.state === "watching" || entry.state === "on_hold"
					? "Rate it so far"
					: "Rate it"
	return (
		// A container: where a tracked show's status and score don't fit side by side, they stack (SplitFrame).
		<div ref={root} className={`@container/seen ${className}`}>
			<SplitFrame
				big={onPage}
				score={score}
				left={left}
				right={
					<>
						<button
							ref={scoreButton}
							type="button"
							data-own-score={score ?? "none"}
							data-replay-tap={`score:${score ?? "none"}`}
							aria-haspopup="dialog"
							aria-expanded={open}
							aria-label={
								score
									? `${score}. Your score. ${scoreLabels[score]}. Change it`
									: `Rate this ${mediaType}. Your score. ${ask}`
							}
							onClick={() => {
								// Words carried past Change date: back in the field, with the focus.
								if (carried.current?.key === draftKey) setWriting(true)
								setOpen(true)
							}}
							onPointerEnter={preloadScoreDialog}
							onTouchStart={preloadScoreDialog}
							onFocus={preloadScoreDialog}
							className={`flex min-w-0 flex-1 cursor-pointer hover:bg-white/[0.06] ${user && score ? "stacked:rounded-bl-xl" : RIGHT_HALF} ${HALF_FOCUS}`}
						>
							<ScoreFace score={score} ask={ask} due={Boolean(due) && !score} />
						</button>
						{user && score && (
							<button
								type="button"
								data-review-it={reviewed ? "edit" : "new"}
								aria-haspopup="dialog"
								aria-label={reviewed ? "Edit your review" : "Review it"}
								onClick={() => {
									preloadScoreDialog()
									setWriting(true)
									setOpen(true)
								}}
								onPointerEnter={preloadScoreDialog}
								onTouchStart={preloadScoreDialog}
								onFocus={preloadScoreDialog}
								className={`flex shrink-0 cursor-pointer rounded-r-xl border-l border-white/10 hover:bg-white/[0.06] stacked:rounded-tr-none ${HALF_FOCUS}`}
							>
								<ReviewFace reviewed={reviewed} />
							</button>
						)}
					</>
				}
			/>
			{tracked && hydrated && !onPage && (
				<Suspense fallback={null}>
					<TrackingHost media={media} />
				</Suspense>
			)}
			{opened && (
				<Suspense fallback={null}>
					<ScoreDialog
						title={media.details.title}
						open={open}
						value={score}
						busy={isPending}
						opener={scoreButton}
						layer={layer}
						// A member is asked why after a score (ui/scoring/ReviewScoreDialog.tsx).
						ask={user ? { mediaType, tmdbId, origin: "score", startWithWhy: writing } : null}
						clearConfirmed={clearAsks}
						keptDraft={carried.current?.key === draftKey ? carried.current.draft : null}
						onDraft={(draft) => {
							written.current = draft
						}}
						aside={
							movie && user && !howFar ? (
								<SeenSwitch on={a.seen} disabled={a.seenPending} onPress={pressSwitch} />
							) : undefined
						}
						step={
							howFar ? (
								<Suspense fallback={null}>
									<HowFar media={media} score={score} onDone={close} />
								</Suspense>
							) : undefined
						}
						footer={
							afterSeen ? (
								<div className="mt-4 flex items-center justify-between gap-3 text-sm">
									{movie ? (
										<span className="min-w-0 text-gray-400">
											Watched just now.{" "}
											<button
												type="button"
												data-change-date
												onClick={() => {
													// The watch log opens beside the Seen half, where its date is changed. The words
													// written so far wait for the picker's next opening.
													const words = written.current
													close()
													if (words) carried.current = { key: draftKey, draft: words }
													a.toggleSeen({ currentTarget: seenButton.current }, null)
												}}
												className="cursor-pointer font-semibold text-white underline decoration-white/30 underline-offset-2 hover:decoration-white"
											>
												Change date
											</button>
										</span>
									) : (
										<span />
									)}
									<button
										type="button"
										data-skip-score
										onClick={close}
										className="cursor-pointer text-sm text-gray-400 underline decoration-white/20 underline-offset-2 hover:text-white"
									>
										Skip for now
									</button>
								</div>
							) : undefined
						}
						onRate={(value) => {
							// A guest at the rating limit gets the sign-up prompt instead, and the picker is done.
							const sent = rate(value)
							if (!sent) {
								close()
								return false
							}
							seenLater.current = false
							setAwaitSeen(false)
							onChange?.("scored")
							return sent
						}}
						onRated={(before) => {
							if (tracked && !entry && before === null) setHowFar(true)
							else close()
						}}
						onClear={clearScore}
						onClose={close}
					/>
				</Suspense>
			)}
			{confirming && (
				<Suspense fallback={null}>
					<NotSeenConfirm
						media={media}
						score={score}
						poster={media.details.poster_path || null}
						year={media.details.release_year ? String(media.details.release_year) : null}
						onDone={() => setConfirming(null)}
						anchor={() =>
							document.querySelector(
								`[data-score-dialog] ${confirming === "clear" ? "[data-clear-score]" : "[data-seen-switch]"}`,
							)
						}
					/>
				</Suspense>
			)}
		</div>
	)
}
