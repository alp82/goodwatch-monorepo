// The rating flow's core, shared by /taste/quiz (use-rating-flow.ts) and the living room TV (living-room/tv/
// use-tv-taste.ts), so the two can't diverge: the title queue from smart-titles without the titles the person answered
// before, the answers saved through useTasteScoring (guest progress for guests, the account for members) with the
// shared acknowledgement (ui/scoring/score-ack.ts), the totals, milestones and the guest lock (flow.ts), and the last
// answers, any of which opens again to be changed or cleared. `useFlowPicks` adds the picks the person's scores make.
// Each surface draws from what these return, in its own layout.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import { fetchSmartTitles } from "~/routes/api.smart-titles"
import { useUserData } from "~/routes/api.user-data"
import type { Score } from "~/server/scores.server"
import { useProductAnalytics, useProductExposure } from "~/telemetry/useProductAnalytics"
import { ACK_FAILED, type AckAnswer } from "~/ui/scoring/score-ack"
import type { ScoringMedia } from "~/ui/scoring/types"
import { ackView, useScoreAck } from "~/ui/scoring/use-score-ack"
import { accountAnsweredKeys, excludeIdsFor, storedAnswerIs } from "~/ui/taste/answered"
import { useTasteScoring } from "~/ui/taste/hooks/useTasteScoring"
import { useTitleQueue } from "~/ui/taste/hooks/useTitleQueue"
import { useKeptCards } from "~/ui/title-actions/hide-feedback"
import { canGuestRate } from "~/utils/guest-progress"
import { useHydrated } from "~/utils/hydrated"
import useLocale from "~/utils/locale"
import { titleKey } from "~/utils/title-key"
import type { InteractionType, TasteInteraction } from "~/ui/taste/types"
import {
	INITIAL_FLOW,
	isLocked,
	isReady,
	justLanded,
	lastAnswered,
	litMilestone,
	nextStep,
	ratingFlow,
	tally as tallyOf,
} from "./flow"
import { TitleWrites, answerPlan } from "./title-writes"
import { usePicks } from "./use-picks"
import { WORDS } from "./words"

const keyOf = (i: { media_type: string; tmdb_id: number }) => `${i.media_type}-${i.tmdb_id}`

/** What the line under the title says while an answer is on its way, held, or failed to save. */
function answerLine(answer: AckAnswer, failed: boolean, scoreLine: string | null) {
	if (failed) return ACK_FAILED
	if (answer.kind === "skip") return `${WORDS.unseen}. ${WORDS.unseenHint}`
	if (answer.kind === "want") return `${WORDS.wantToSee}. ${WORDS.wantToSeeHint}`
	if (answer.kind === "not-interested") return `${WORDS.notInterested}. ${WORDS.notInterestedHint}`
	return scoreLine
}

/** The answer just given, short: "Scored 8 · Great", "Haven't seen it", "Not interested" (the phone TV's header). */
function answerShort(answer: AckAnswer, scoreLine: string | null) {
	if (answer.kind === "skip") return WORDS.unseen
	if (answer.kind === "want") return WORDS.wantToSee
	if (answer.kind === "not-interested") return WORDS.notInterested
	return scoreLine
}

/** The mark an answer leaves (ui/taste/types.ts). */
const markOf = (answer: AckAnswer): InteractionType =>
	answer.kind === "want" ? "plan" : answer.kind

/** A title met in this flow, with its latest answer: the top row's posters. */
export type AnsweredTitle = {
	key: string
	title: ScoringMedia
	answer: TasteInteraction
}

export function useRatingCore({
	titles,
	member,
	enabled = true,
	tasteOpen,
	exposure,
	source,
}: {
	/** The first titles to ask about, from smart-titles. */
	titles: ScoringMedia[]
	member: boolean
	/** False holds back the title fetch (the TV holds the core on screens that don't ask). */
	enabled?: boolean
	/** The taste is on show: the milestone has been seen. */
	tasteOpen: boolean
	/** "taste quiz started" fires once per key; null while the flow is not on show. */
	exposure: string | null
	/** The analytics source: "rating_flow" on the web, "tv_rating_flow" on the TV. */
	source: string
}) {
	const track = useProductAnalytics({ source })
	useProductExposure("taste quiz started", exposure, { source })
	const { interactions, saveScore, saveSkip, saveNotInterested, saveWantToSee, clearAnswer } =
		useTasteScoring({ isAuthenticated: member })
	// A member's account, or a guest's browser progress in the same shape.
	const { data: userData } = useUserData()
	// The account as of the latest draw, read when a save starts (the same answer again saves nothing only when the
	// account is confirmed to hold it).
	const latestUserData = useRef(userData)
	latestUserData.current = userData
	const hydrated = useHydrated()
	const { locale } = useLocale()

	// ---------------------------------------------------------------- totals and milestones

	// Every score the person holds: a guest's are in this browser (read after hydration), a member's on the account
	// (the score mutation puts a new one in at once).
	const known = member ? userData !== undefined : hydrated
	const scores = userData?.scores
	const totals = useMemo(() => tallyOf(Object.values(scores ?? {}).map((s) => s?.score)), [scores])
	const [state, send] = useReducer(ratingFlow, INITIAL_FLOW)
	useEffect(() => {
		if (known) send({ type: "tally", tally: totals, member })
	}, [known, totals, member])
	useEffect(() => {
		if (tasteOpen) send({ type: "taste-opened" })
	}, [tasteOpen])
	const milestoneAt = state.milestone?.rated
	const milestoneKind = state.milestone?.kind
	useEffect(() => {
		if (milestoneAt == null) return
		track("taste quiz completed", {
			rating_count: milestoneAt,
			milestone: milestoneKind,
		})
	}, [milestoneAt, milestoneKind, track])

	// ---------------------------------------------------------------- the titles to ask about

	// Every title the person has answered (scored, Haven't seen it, Not interested, Want to See, watched): never asked
	// again, also after the flow mounts again.
	const answeredKeys = useMemo(() => {
		const keys = accountAnsweredKeys(userData)
		for (const i of interactions) keys.add(keyOf(i))
		return keys
	}, [userData, interactions])
	// This visit's answers (all of a guest's in this browser), oldest first, for the request for more titles; the
	// server leaves out a member's account itself. Read when the request is sent, so a new answer doesn't make a new
	// fetcher (which would fetch again at once).
	const answeredInOrder = useRef<string[]>([])
	answeredInOrder.current = [...interactions]
		.sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))
		.map(keyOf)
	// A new fetcher when `enabled` turns true makes the queue ask again.
	const fetchMoreTitles = useCallback(
		(queued: readonly string[]) =>
			enabled
				? fetchSmartTitles({
						count: 20,
						language: locale.language,
						excludeIds: excludeIdsFor(answeredInOrder.current, queued),
					})
				: Promise.resolve([] as ScoringMedia[]),
		[enabled, locale.language],
	)
	const queue = useTitleQueue({
		initialTitles: titles,
		isAuthenticated: member,
		interactions,
		answeredKeys,
		fetchMoreTitles,
		prefetchThreshold: 5,
		batchSize: 20,
	})

	// Titles met in this flow, for the rows of Your ratings without asking the server for them again.
	const met = useRef(new Map<string, ScoringMedia>())
	for (const t of titles) met.current.set(keyOf(t), t)
	if (queue.current) met.current.set(keyOf(queue.current), queue.current)

	// ---------------------------------------------------------------- answers

	// An answer lights at once, is saved, and holds for a moment before the next title. Presses while it is on its
	// way or held change nothing; a failed save keeps the title and offers the next one.
	const ack = useScoreAck()
	// One write at a time per title (title-writes.ts): giving, changing and clearing an answer. Its lock ends when the
	// write settles, not when the acknowledgement is cancelled, so a late clear never deletes a newer answer and a late
	// score never brings back a cleared one. A title with a write on its way is busy: presses on it change nothing.
	const [, redraw] = useReducer((n: number) => n + 1, 0)
	const writes = useRef<TitleWrites>()
	if (!writes.current) writes.current = new TitleWrites(redraw)
	const titleWrites = writes.current
	// A title answered before, opened again from the top row to change or clear its answer. Answering it goes back to
	// the queue, which kept its place.
	const [reopened, setReopened] = useState<ScoringMedia | null>(null)
	// The title whose clear failed (the page says so; the answer stays), until it is opened again or closed.
	const [clearFailed, setClearFailed] = useState<string | null>(null)
	const title = reopened ?? queue.current
	const advance = useCallback(() => {
		if (reopened) setReopened(null)
		else queue.advance()
	}, [reopened, queue.advance])
	// The queue can fill before the person's marks arrive: step past titles already answered, but not the one whose
	// answer was just given (it stays while held or failed, and the hold moves on), nor one opened again.
	const answering = ack.state.phase !== "idle" && title && ack.state.key === keyOf(title)
	const current = queue.current
	useEffect(() => {
		if (!reopened && current && !answering && answeredKeys.has(keyOf(current))) queue.advance()
	}, [reopened, current, answering, answeredKeys, queue.advance])

	/** The latest answer of a title, as this flow knows it (a guest's browser, a member's answers in this visit). */
	const answerOf = useCallback(
		(key: string) => {
			let found: TasteInteraction | undefined
			for (const i of interactions)
				if (keyOf(i) === key && (!found || (i.timestamp ?? 0) >= (found.timestamp ?? 0))) found = i
			return found ?? null
		},
		[interactions],
	)
	const reopenedAnswer = reopened ? answerOf(keyOf(reopened)) : null

	/**
	 * Gives `given` to the title on show. On a title opened again the earlier answer goes first, unless the new one
	 * replaces it anyway (a score over a score, any answer of a guest, whose browser keeps one per title); the same
	 * answer again saves nothing.
	 */
	const give = useCallback(
		(given: AckAnswer, save: (media: ScoringMedia) => Promise<void>) => {
			if (!title) return
			const key = keyOf(title)
			if (ack.busy || titleWrites.busy(key)) return
			const before = reopened ? reopenedAnswer : null
			const mark = markOf(given)
			const score = given.kind === "score" ? given.score : undefined
			setClearFailed(null)
			ack.answer(
				key,
				given,
				() =>
					titleWrites.run(key, async () => {
						const plan = answerPlan({
							before,
							given: { type: mark, score },
							member,
							stored: storedAnswerIs(latestUserData.current, key, mark, score),
						})
						if (plan === "nothing") return
						if (plan === "clear-then-save" && before) await clearAnswer(title, before.type)
						await save(title)
					}) ?? Promise.reject(new Error("A write for this title is on its way")),
				advance,
			)
		},
		[title, ack, titleWrites, reopened, reopenedAnswer, member, clearAnswer, advance],
	)

	// A guest at the limit: scores wait for sign-up. The page shows its locked panel instead of the score control
	// (never the site's limit dialog); a score on a title already scored is a change and goes through.
	const locked = isLocked(state.tally, member)
	const rate = useCallback(
		(score: Score) => {
			if (!title) return
			if (!member && !canGuestRate(title.media_type, title.tmdb_id)) return
			give({ kind: "score", score }, (media) => saveScore(media, score))
		},
		[title, member, give, saveScore],
	)
	const unseen = useCallback(() => give({ kind: "skip" }, saveSkip), [give, saveSkip])
	const wantToSee = useCallback(() => give({ kind: "want" }, saveWantToSee), [give, saveWantToSee])
	const notInterested = useCallback(
		() => give({ kind: "not-interested" }, saveNotInterested),
		[give, saveNotInterested],
	)
	/**
	 * Changes or clears the score of a title scored before in this flow (the score picker of Say why): saved the flow's
	 * way (a quiz score, recorded in this visit's answers) after the title's writes on their way settle. Rejects when
	 * it isn't saved.
	 */
	const rescore = useCallback(
		(media: ScoringMedia, score: Score | null) =>
			titleWrites.queue(keyOf(media), () =>
				score === null ? clearAnswer(media, "score") : saveScore(media, score),
			),
		[titleWrites, clearAnswer, saveScore],
	)
	/** After a failed save: on to the next title without saving the answer. */
	const pass = useCallback(() => {
		if (title) ack.pass(keyOf(title), advance)
	}, [title, ack, advance])

	// ---------------------------------------------------------------- the last answers

	/** The newest answers to titles met in this flow, newest first (flow.ts, `lastAnswered`). */
	const recent: AnsweredTitle[] = useMemo(
		() =>
			lastAnswered(interactions, met.current).flatMap((answer) => {
				const key = keyOf(answer)
				const t = met.current.get(key)
				return t ? [{ key, title: t, answer }] : []
			}),
		[interactions],
	)

	/** Opens an answered title again; its answer stays until a new one is given or it is cleared. */
	const reopen = useCallback(
		(key: string) => {
			const t = met.current.get(key)
			if (!t) return
			// Ends the acknowledgement only: a write on its way keeps the title busy until it settles.
			ack.cancel()
			setClearFailed(null)
			setReopened(t)
		},
		[ack],
	)
	/** Back to the new titles without answering the one opened again. */
	const closeReopened = useCallback(() => {
		ack.cancel()
		setClearFailed(null)
		setReopened(null)
	}, [ack])

	/** Clears the answer of the title opened again: it stays on show, unanswered, to be answered or left. */
	const clear = useCallback(() => {
		if (!reopened || !reopenedAnswer || ack.busy) return
		const key = keyOf(reopened)
		const clearing = titleWrites.run(key, () => clearAnswer(reopened, reopenedAnswer.type))
		if (!clearing) return
		setClearFailed(null)
		clearing.then(
			() => {},
			() => setClearFailed(key),
		)
	}, [reopened, reopenedAnswer, ack.busy, titleWrites, clearAnswer])

	const shown = ackView(ack.state, title ? keyOf(title) : null)
	const given =
		ack.state.phase !== "idle" && title && ack.state.key === keyOf(title) ? ack.state.answer : null
	const answered = {
		...shown,
		/** Whether an answer is on its way or held, or a write for the title on show is: the marks wait. */
		busy: ack.busy || titleWrites.busy(title ? keyOf(title) : null),
		/** What was given, in full, or that it could not be saved. */
		line: given ? answerLine(given, shown.failed, shown.line) : null,
		/** What was given, in a few words; null after a failed save (`line` says so). */
		short: given && !shown.failed ? answerShort(given, shown.line) : null,
	}

	return {
		member,
		/** Totals known yet: until then the strips stay empty rather than say 0. */
		tally: state.tally,
		ready: state.tally ? isReady(state.tally) : false,
		next: state.tally ? nextStep(state.tally, state.lastMilestoneAt, member) : null,
		/** A guest at the limit: more scores wait for sign-up (members never). Changing a score still goes through. */
		locked,
		lit: litMilestone(state),
		landed: justLanded(state),
		title,
		answered,
		loadingTitles: !title && queue.isLoading,
		/** No title because asking for more failed (not because there are none left). */
		titlesFailed: !title && queue.failed,
		retryTitles: queue.retry,
		rate,
		unseen,
		/** "Haven't seen it" with Want to See. */
		wantToSee,
		notInterested,
		rescore,
		pass,
		/** The last answers, newest first (up to flow.ts's LAST_ANSWERED), for the top row. */
		recent,
		reopen,
		/** The title opened again from the top row, its answer (null once cleared), and how clearing it went. */
		reopened: reopened
			? {
					key: keyOf(reopened),
					answer: reopenedAnswer,
					/** A write for it is on its way (a clear, or an answer given before it was opened again). */
					clearing: titleWrites.busy(keyOf(reopened)),
					clearFailed: clearFailed === keyOf(reopened),
				}
			: null,
		clear,
		closeReopened,
		/** Ends an answer on its way or held without moving on (the TV leaves its rating screen). */
		cancel: ack.cancel,
		/** Every score the person holds, by title key. */
		scores,
		interactions,
		answeredKeys,
		/** Titles met in this flow by key, so Your ratings asks the server only for older ones. */
		met: met.current,
	}
}

export type RatingCore = ReturnType<typeof useRatingCore>

/**
 * The picks the person's scores make, while `enabled`. Picks come from every score the person holds. Guests send
 * their other marks along; a member's account is left out here (the recommendations can't see it, and it can be
 * long). Not interested on a pick takes it out at once; its card stays in place under its cover with Undo.
 */
export function useFlowPicks(
	core: Pick<RatingCore, "scores" | "interactions" | "answeredKeys">,
	enabled: boolean,
) {
	const { scores, interactions, answeredKeys } = core
	const scored = useMemo(
		() =>
			Object.entries(scores ?? {}).flatMap(([key, value]) => {
				const [media_type, id] = key.split("-")
				return value?.score
					? [
							{
								media_type: media_type as "movie" | "show",
								tmdb_id: Number(id),
								score: value.score,
							},
						]
					: []
			}),
		[scores],
	)
	const exclude = useMemo(
		() =>
			interactions
				.filter((i) => i.type !== "score")
				.map((i) => ({ media_type: i.media_type, tmdb_id: i.tmdb_id })),
		[interactions],
	)
	const { picks: listed, isLoading } = usePicks({
		scored,
		exclude,
		hide: answeredKeys,
		enabled,
	})
	const keyed = useMemo(
		() =>
			listed.map((pick) => ({
				key: titleKey(pick.media_type, pick.tmdb_id),
				pick,
			})),
		[listed],
	)
	const { cards, keeper } = useKeptCards(keyed)
	const picks = useMemo(() => cards.map((c) => c.pick), [cards])
	return { picks, picksKeeper: keeper, picksLoading: isLoading }
}
