// PROTOTYPE (start page, round 3) - throwaway, never merge.
// The quiz of today's guest start page, for the variants: "Tap three you loved", then picks for you.
//
// Today's page: ui/start/spotlight (useLovedThree.ts holds the three loved titles and asks for the picks,
// TapThreePanel.tsx is the row of poster toggles, ForYouPanel.tsx the picks). Those are wired to the page's search
// (the titles to tap are a search's results), which the prototype doesn't have. So:
//
// - `useQuiz()` keeps the same rules with the same pieces (loved-three.ts `createLovedThree`, the 450 ms beat, the
//   pick as ui/taste/guest-pick.ts shapes it), for any titles a variant shows: sparks' titles or the start titles.
// - `<QuizTapThree>` is TapThreePanel's markup and classes (spotlight.css) around the real `LovedToggle` posters and
//   pager; `<QuizPicks>` is the spotlight card's For you state around the real `ForYouPanel`. `<QuizCard>` is both.
//
// The picks: today's page asks /api/guest-recommendations (Qdrant). The prototype's server has no Qdrant, so the kit
// asks /prototype/start-quiz-picks, which tries the same server function and otherwise answers from the title
// snapshot (quiz.server.ts). The cards then come from /api/intro?cards=, as on today's page.
import { HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useState } from "react"
import type { TitleCard } from "~/server/title-cards.server"
import { getFingerprintMeta } from "~/ui/fingerprint/fingerprintMeta"
import type { StartTitle } from "~/ui/living-room/living-room-data"
import { ForYouPanel } from "~/ui/start/spotlight/ForYouPanel"
import { LovedSlots } from "~/ui/start/spotlight/LovedSlots"
import { EdgeArrows, PageDots, SmallArrows, usePager } from "~/ui/start/spotlight/PosterPager"
import { DieIcon, FOR_YOU, LovedToggle, SeeAll, TAP_THREE } from "~/ui/start/spotlight/card-parts"
import { type LovedStore, type ToggleResult, createLovedThree } from "~/ui/start/spotlight/loved-three"
import { type LovedThreeState, guestLovedStore } from "~/ui/start/spotlight/useLovedThree"
import { LOVED_NEEDED } from "~/ui/start/stage/start-query"
import { type GuestPick, PICK_CARDS, answerKey, shownPick } from "~/ui/taste/guest-pick"
import type { TasteInteraction } from "~/ui/taste/types"
import { readGuestInteractions } from "~/utils/guest-progress"
import { titlePath } from "~/utils/helpers"
import { titleKey } from "~/utils/title-key"
import { type QuizRecsResponse, type SparkTitle, titleId } from "./types"

/** The beat between the third heart and the picks (ms), as on today's page. */
const BEAT_MS = 450
/** How many picks follow the first one, as on today's page. */
const ALSO = 9

/** A title the quiz can show: a spark's, or one of the page's start titles (`props.titles`). */
export type QuizInput = SparkTitle | StartTitle

/** The picks: asked for, or here. `titles` is empty when nothing was left to pick. */
export type QuizPicks =
	| { status: "loading" }
	| {
			status: "ready"
			/** The picks, best first (up to ten), as spark titles: ready for `<SparkPoster>`. */
			titles: SparkTitle[]
			/** Why each fits, by `titleId(title)`: up to three of the title's qualities with the site's colors. */
			why: Record<string, { label: string; color: string }[]>
			/** The pick as today's page holds it (title cards with services), for the real panel. */
			pick: GuestPick
			/** "fallback": computed from the title snapshot because the real recommendations didn't answer. */
			source: "real" | "fallback"
	  }

export interface Quiz {
	/** The loved titles, in the order they were tapped (at most three). */
	loved: SparkTitle[]
	/** Three. */
	needed: number
	/** How many are still to tap. */
	left: number
	isLoved(title: Pick<QuizInput, "media_type" | "tmdb_id">): boolean
	/** Loves the title, or takes it back. "full" when three are loved already; "refused" only with `save`. */
	toggle(title: QuizInput): ToggleResult
	/** Empties the three slots and forgets the picks. */
	reset(): void
	/** Three are loved and the short beat is over: show the picks (or their loading state). */
	done: boolean
	/** Null until `done`. */
	picks: QuizPicks | null
	/** The same state in the shape today's panels take (`<QuizTapThree>`, `<QuizPicks>` read it). */
	panel: LovedThreeState
}

const memoryStore: LovedStore<TasteInteraction[]> = {
	snapshot: () => [],
	love: () => true,
	restore: () => {},
}

/** The title as the title card the real poster toggle and panels take. */
export function quizCard(title: QuizInput): TitleCard {
	const score =
		"score" in title ? title.score : title.goodwatch_overall_score_normalized_percent
	return {
		key: titleKey(title.media_type, title.tmdb_id),
		media_type: title.media_type,
		tmdb_id: title.tmdb_id,
		title: title.title,
		poster_path: title.poster_path,
		backdrop_path: "backdrop_path" in title ? title.backdrop_path : null,
		release_year: title.release_year,
		runtime: null,
		tagline: null,
		goodwatch_overall_score_normalized_percent: score ?? null,
		goodwatch_overall_score_voting_count: null,
		match: null,
		reasons: [],
		services: null,
		seen: false,
		wantToSee: false,
		notInterested: false,
		rating: null,
	}
}

const sparkTitleOf = (card: TitleCard): SparkTitle | null =>
	card.poster_path && (card.media_type === "movie" || card.media_type === "show")
		? {
				media_type: card.media_type,
				tmdb_id: card.tmdb_id,
				title: card.title,
				release_year: card.release_year,
				poster_path: card.poster_path,
				backdrop_path: card.backdrop_path,
				score:
					card.goodwatch_overall_score_normalized_percent == null
						? null
						: Math.floor(card.goodwatch_overall_score_normalized_percent),
				href: titlePath(card.media_type, card.tmdb_id, card.title),
			}
		: null

type Found = { pick: GuestPick; source: "real" | "fallback" }

/** The pick for the loved titles, as ui/taste/guest-pick.ts `findPick` makes it. Never throws. */
async function findQuizPick(
	loved: readonly TitleCard[],
	answered: ReadonlySet<string>,
	source: "auto" | "free",
	signal: AbortSignal,
): Promise<Found> {
	try {
		const params = new URLSearchParams({
			loved: loved.map((t) => `${t.media_type}:${t.tmdb_id}`).join(","),
			exclude: [...answered]
				.slice(-60)
				.map((key) => key.replace("-", ":"))
				.join(","),
			limit: "8",
		})
		if (source === "free") params.set("source", "free")
		const asked = await fetch(`/prototype/start-quiz-picks?${params}`, { signal })
		if (!asked.ok) throw new Error(`quiz picks ${asked.status}`)
		const data = (await asked.json()) as QuizRecsResponse
		const seen = new Set<string>()
		const recs = data.recommendations
			.filter((r) => {
				const key = answerKey(r)
				if (seen.has(key) || answered.has(key)) return false
				seen.add(key)
				return true
			})
			.slice(0, PICK_CARDS)
		if (!recs.length) throw new Error("no recommendations")
		const read = await fetch(
			`/api/intro?cards=${recs.map((r) => `${r.media_type}:${r.tmdb_id}`).join(",")}`,
			{ signal },
		)
		if (!read.ok) throw new Error(`intro cards ${read.status}`)
		const cards: TitleCard[] = ((await read.json()).cards ?? []).filter(
			(c: TitleCard) => !answered.has(answerKey(c)),
		)
		const order = (c: TitleCard) =>
			recs.findIndex((r) => r.tmdb_id === c.tmdb_id && r.media_type === c.media_type)
		cards.sort((a, b) => order(a) - order(b))
		const found = shownPick({ top: null, more: [], fallback: false, cards }, answered, ALSO)
		if (!found.top) throw new Error("no card with a picture")
		return {
			pick: {
				...found,
				fingerprints: Object.fromEntries(
					recs
						.filter((r) => r.fingerprint_keys?.length)
						.map((r) => [answerKey(r), r.fingerprint_keys as string[]]),
				),
			},
			source: data.source,
		}
	} catch (error) {
		if (!signal.aborted) console.error("Start prototype: the quiz found no picks", error)
		return { pick: { top: null, more: [], fallback: true }, source: "fallback" }
	}
}

/**
 * "Tap three you loved" for any titles on the page. Tap three, a short beat, then `picks` (loading, then ready).
 *
 * `save` (off by default) stores each loved title as the guest's score of 9, as today's page does, so sign-up carries
 * it; the guest's store takes 20 ratings and then refuses ("refused", with the site's own prompt), which a prototype
 * that is tried over and over runs into. Without it the loved titles live in this hook only.
 * `source: "free"` never tries the real recommendations (the title snapshot answers).
 */
export function useQuiz({
	save = false,
	source = "auto",
}: { save?: boolean; source?: "auto" | "free" } = {}): Quiz {
	const [{ loved, round }, setLoved] = useState<{ loved: readonly TitleCard[]; round: number }>({
		loved: [],
		round: 0,
	})
	const three = useMemo(
		() =>
			createLovedThree<TitleCard, TasteInteraction[]>({
				store: save ? guestLovedStore : memoryStore,
				onChange: (next) =>
					setLoved((p) => ({
						loved: next,
						// A title that left makes the same three a new choice: the old beat and picks never show for it.
						round: next.length < p.loved.length ? p.round + 1 : p.round,
					})),
			}),
		[save],
	)
	const lovedKey = `${round}:${loved.map((t) => t.key).join(",")}`
	const full = loved.length >= LOVED_NEEDED
	const [beat, setBeat] = useState<string | null>(null)
	const [found, setFound] = useState<({ key: string } & Found) | null>(null)

	// lovedKey names the loved titles and their round.
	// biome-ignore lint/correctness/useExhaustiveDependencies: as in useLovedThree.ts
	useEffect(() => {
		if (!full || found?.key === lovedKey) return
		const abort = new AbortController()
		const timer = setTimeout(() => setBeat(lovedKey), BEAT_MS)
		const answered = new Set([
			...(save ? readGuestInteractions().map(answerKey) : []),
			...loved.map(answerKey),
		])
		void findQuizPick(loved, answered, source, abort.signal).then((answer) => {
			if (!abort.signal.aborted) setFound({ key: lovedKey, ...answer })
		})
		return () => {
			clearTimeout(timer)
			abort.abort()
		}
	}, [full, lovedKey])

	const done = full && beat === lovedKey
	const ready = done && found?.key === lovedKey ? found : null
	const picks = useMemo<QuizPicks | null>(() => {
		if (!done) return null
		if (!ready) return { status: "loading" }
		const { top, more } = ready.pick
		const titles = (top ? [top, ...more] : []).flatMap((card) => sparkTitleOf(card) ?? [])
		const why: Record<string, { label: string; color: string }[]> = {}
		for (const title of titles) {
			const keys = ready.pick.fingerprints?.[answerKey(title)] ?? []
			why[titleId(title)] = keys.slice(0, 3).map((key) => {
				const meta = getFingerprintMeta(key)
				return { label: meta.label, color: meta.color }
			})
		}
		return { status: "ready", titles, why, pick: ready.pick, source: ready.source }
	}, [done, ready])

	const toggle = useCallback((card: TitleCard) => three.toggle(card), [three])
	const reset = useCallback(() => three.reset(), [three])
	const lovedTitles = useMemo(() => loved.flatMap((card) => sparkTitleOf(card) ?? []), [loved])

	const panel: LovedThreeState = {
		loved,
		returnView: null,
		saveForReturn: () => {},
		done,
		picks: !done ? null : ready ? { status: "ready", pick: ready.pick } : { status: "loading" },
		isLoved: three.isLoved,
		toggle,
		reset,
		onChoice: () => three.choice(),
	}
	return {
		loved: lovedTitles,
		needed: LOVED_NEEDED,
		left: Math.max(0, LOVED_NEEDED - loved.length),
		isLoved: (title) => three.isLoved({ key: titleKey(title.media_type, title.tmdb_id) }),
		toggle: (title) => three.toggle(quizCard(title)),
		reset,
		done,
		picks,
		panel,
	}
}

// ---------------------------------------------------------------------------------------------------------
// The real look

/** Today's card heights (ui/start/stage/placement.ts `card`): 330 px on phones, 380 from 640 px, 410 from 1024 px. */
const BOX = "h-[330px] sm:h-[380px] lg:h-[410px]"
/** Today's card grows for the picks (for-you-accordion.css): 560 px on phones, 480 px from 640 px. */
const PICKS_BOX = "h-[560px] sm:h-[480px]"

type BoxProps = {
	/** Replaces the box's height classes (today's card heights by default). The panel fills the box. */
	className?: string
	style?: CSSProperties
}

/**
 * The tap-three panel as on today's page: a dark rounded panel, a heading with three hearts, and one row of real
 * poster cards that are the loved toggles (tap: amber ring, a heart, the others dim; tap again or the heart to undo).
 * It fills its box's height and the posters fill the panel's, so the box's height sets the poster size.
 */
export function QuizTapThree({
	quiz,
	titles,
	heading = TAP_THREE,
	line = "Pick three titles you’ve seen and loved.",
	hue = "#fbbf24",
	seeAllHref,
	onShuffle,
	shuffleLabel = "Other titles",
	className = BOX,
	style,
}: {
	quiz: Quiz
	/** The titles to tap (the first 24 show). */
	titles: readonly QuizInput[]
	heading?: ReactNode
	line?: ReactNode
	/** The panel's accent (a thin line and a glow at the top): the spark's hue, amber by default. */
	hue?: string
	/** A "See all" link in the header and after the last poster. */
	onShuffle?: () => void
	/** The die button beside the heading; shown when `onShuffle` is given. */
	shuffleLabel?: string
	seeAllHref?: string
} & BoxProps) {
	const loved = quiz.panel
	const cards = useMemo(() => titles.slice(0, 24).map(quizCard), [titles])
	const nav = usePager()
	const count = loved.loved.length
	const full = count >= LOVED_NEEDED
	return (
		<div className={className} style={style}>
			<div className="tap-panel" data-personalize="" style={{ "--tap-hue": hue } as CSSProperties}>
				<div className="tap-head">
					<div className="tap-words">
						<div className="tap-title-row">
							<h2 className="tap-title">{heading}</h2>
							{onShuffle ? (
								<button
									type="button"
									onClick={onShuffle}
									className="tap-die"
									aria-label={shuffleLabel}
									title={shuffleLabel}
								>
									<DieIcon className="h-[18px] w-[18px]" />
									<span className="tap-die-label">{shuffleLabel}</span>
								</button>
							) : null}
						</div>
						<div className="tap-line">
							<span className="sq-pick-purpose">{line}</span>
						</div>
					</div>
					<div className="tap-progress">
						<span className="sr-only" aria-live="polite">
							{count} of {LOVED_NEEDED} loved
						</span>
						<span className="tap-hearts">
							{Array.from({ length: LOVED_NEEDED }, (_, i) => {
								const card = loved.loved[i]
								return card ? (
									<button
										key={card.key}
										type="button"
										className="tap-heart-undo"
										onClick={() => loved.toggle(card)}
										aria-label={`Remove ${card.title}`}
										title={`Remove ${card.title}`}
									>
										<HeartIcon aria-hidden className="tap-heart" data-on="" />
									</button>
								) : (
									// biome-ignore lint/suspicious/noArrayIndexKey: places
									<HeartIcon key={i} aria-hidden className="tap-heart" />
								)
							})}
						</span>
						<span aria-hidden className="tap-progress-text">
							{count === 0 ? "Loved none yet" : `${LOVED_NEEDED - count} more`}
						</span>
					</div>
					{seeAllHref ? <SeeAll href={seeAllHref} className="tap-see max-sm:hidden" /> : null}
				</div>
				<div className="tap-body">
					<div className="tap-posters">
						<div ref={nav.ref} className="tap-row">
							{cards.map((card, i) => {
								const on = loved.isLoved(card)
								return (
									<div
										key={card.key}
										className={`tap-c ${count && !full && !on ? "spotlight-dim" : ""}`}
										style={{ "--i": i } as CSSProperties}
									>
										<LovedToggle
											card={card}
											on={on}
											full={full}
											onToggle={() => loved.toggle(card)}
											priority={false}
										/>
									</div>
								)
							})}
							{seeAllHref ? (
								<div className="tap-c tap-all">
									<SeeAll href={seeAllHref} />
								</div>
							) : null}
						</div>
						<EdgeArrows nav={nav} name="titles" className="max-sm:hidden" top="50%" />
						<div className="tap-dots">
							<PageDots nav={nav} max={Number.POSITIVE_INFINITY} />
							<SmallArrows nav={nav} name="titles" />
						</div>
					</div>
				</div>
			</div>
		</div>
	)
}

const shortTitle = (title: string) => title.replace(/:.*$/, "")
const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

/**
 * The picks as on today's page: the spotlight card's For you state (heading, "Because you loved ...", Change my
 * picks, the three loved posters) around the real ForYouPanel (its skeleton while loading, then the accordion of
 * recommendations with the sign-up bar, or "No picks for these three yet").
 */
export function QuizPicks({
	quiz,
	heading = FOR_YOU,
	className = PICKS_BOX,
	style,
}: { quiz: Quiz; heading?: ReactNode } & BoxProps) {
	const names = quiz.loved.map((t) => shortTitle(t.title))
	return (
		<div className={className} style={{ "--spotlight-radius": "24px", ...style } as CSSProperties}>
			<div className="spotlight-card">
				<div className="spotlight-head spotlight-pad">
					<div className="min-w-0 flex-1">
						<h2 className="spotlight-title min-w-0 truncate font-extrabold tracking-tight text-white">
							{heading}
						</h2>
						<div className="mt-0.5 flex min-w-0 text-[13px] leading-5 text-gray-300 sm:mt-1 sm:text-sm">
							<span className="min-w-0 truncate">
								Because you loved <b className="font-semibold text-white">{joinNames(names)}</b>
							</span>
						</div>
					</div>
					<button
						type="button"
						onClick={quiz.reset}
						aria-label="Choose three different titles"
						className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-lg px-2.5 text-sm font-semibold text-amber-400 hover:bg-amber-400/10 hover:text-amber-300 sm:px-3"
					>
						Change my picks
					</button>
					<LovedSlots loved={quiz.panel.loved} onUndo={quiz.panel.toggle} />
				</div>
				<div className="relative min-h-0 flex-1">
					<ForYouPanel picks={quiz.panel.picks} returnView={null} onOpenDetails={() => {}} />
				</div>
			</div>
		</div>
	)
}

/**
 * Both steps in one place: the tap-three panel until three are loved, then the picks. As on today's page the box
 * grows for the picks (`picksClassName`, 480 px, 560 px on phones); leave room under it or set both heights.
 */
export function QuizCard({
	picksClassName,
	picksStyle,
	...props
}: Parameters<typeof QuizTapThree>[0] & { picksClassName?: string; picksStyle?: CSSProperties }) {
	return props.quiz.done ? (
		<QuizPicks quiz={props.quiz} className={picksClassName} style={picksStyle} />
	) : (
		<QuizTapThree {...props} />
	)
}
