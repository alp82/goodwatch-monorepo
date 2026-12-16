// TV uses the web's score strip (ui/scoring/ScoreStrip.tsx): the ten exact scores in one row, each a square block
// in a dim tint of its score's color with that color as its bottom edge, the chosen one in its full color with a white
// ring and round corners. No words over the numbers, and no Clear: the TV never takes a score back. The phone's
// edition is the same row, every key a touch target.
// Item registers each key with the remote navigation machine. An answer just given lights and holds the same way as
// on /taste/quiz (ui/scoring/score-ack.ts, the `score-ack` classes of main.css).
import type { ReactNode } from "react"
import type { Score } from "~/server/scores.server"
import { mediaTextAttributes } from "~/ui/media-text/media-text"
import { SCORES } from "~/ui/scoring/score-model"
import { scoreKeyStyle } from "~/ui/scoring/ScoreStrip"
import { scoreLabels } from "~/utils/ratings"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { MediaFact } from "./MediaFact"
import {
	Ambient,
	CornerBar,
	Expand,
	ExpandCorner,
	Img,
	Item,
	PHONE_HEAD,
	PhoneHeader,
	type PhoneHeaderLine,
	Shade,
	backdropSize,
	keySize,
	useTvView,
} from "./kit"
import { stripSays } from "./tv-strip"
import type { TvQuizAnswered } from "./tv-taste"

export function RatingStrip({
	items,
	value = null,
	acknowledged = false,
}: {
	items: readonly string[]
	value?: number | null
	/** `value` is an answer just given and held: its key lights (`score-ack`). */
	acknowledged?: boolean
}) {
	const { canvas } = useTvView()
	const phone = canvas.edition === "phone"
	// The phone's keys: each a touch target, 44 px or more on the phone's screen.
	const height = phone ? keySize(canvas, 50) : 64
	return (
		<fieldset
			className={`grid grid-cols-10 ${phone ? "gap-1" : "gap-2"}`}
			style={{ gridTemplateColumns: "repeat(10, minmax(0, 1fr))" }}
		>
			<legend className="sr-only">Your score</legend>
			{SCORES.map((score) => {
				const id = `score:${score}`
				if (!items.includes(id)) return null
				const picked = value === score
				return (
					<Item
						key={id}
						id={id}
						label={`${score}, ${scoreLabels[score]}`}
						pressed={picked}
						className={`tvc-num flex min-w-0 items-center justify-center ${phone ? "text-[18px]" : "text-[30px]"} ${
							picked ? `tvc-picked ${acknowledged ? "score-ack" : ""}` : "text-white/80"
						}`}
						style={{ ...scoreKeyStyle(score as Score, picked), height }}
					>
						{score}
					</Item>
				)
			})}
		</fieldset>
	)
}

/** A long question is set smaller, so it stays on two lines. */
const questionSize = (question: string, large: number, small: number) =>
	question.length > 16 ? small : large

/**
 * A question over a title's picture, and the strip to answer it with, the width of the picture. The bar stands in
 * the picture's corner; the Expand key, where the screen has a page (Rate titles), in the opposite one on the desktop
 * and at the end of the keys under the strip on the phone. An answer just given (`answered`) lights on the strip,
 * the line under the question says what it was, and once it is held the title leaves for the next one.
 */
export function RatingScreen({
	items,
	backdrop,
	poster,
	kicker,
	question,
	questionLanguage,
	questionMedia,
	line,
	value,
	answered,
	titleKey,
	children,
	title,
	headerLine,
}: {
	/** The screen's items, from `tvItems`. */
	items: readonly string[]
	/** The title's backdrop, a TMDB path. */
	backdrop?: string | null
	/** What stands over the question: "Seen it", "3 more liked to your taste". */
	kicker: string
	questionLanguage?: string
	questionMedia?: { text: string; lang: string; at?: number }
	question: string
	/** What stands under the question while the focus is not on the strip. */
	line?: string | null
	/** The score the title has already. */
	value?: number | null
	/** The keys under the strip: Rate titles' two marks and Your taste. */
	children?: ReactNode
	/** The title's poster, a TMDB path: beside the question on the desktop. */
	poster?: string | null
	/** The answer just given for this title. */
	answered?: TvQuizAnswered
	/** The title asked about: a new one rises in. */
	titleKey?: string
	/** The title's name with its year, for the phone's header: Rate titles' question is the title. */
	title?: string
	/** The phone's header, under the title: the next step, a milestone, or the answer just given. */
	headerLine?: PhoneHeaderLine
}) {
	const { canvas, focused } = useTvView()
	const P = canvas.edition === "phone"
	const given = answered?.line ?? null
	const says = given ?? stripSays(focused)
	const sayClass = answered?.failed ? "text-red-300" : given ? "text-amber-300" : ""
	const motion = answered?.leaving ? "score-ack-leave" : "score-ack-enter"
	const shownValue = answered?.score ?? value
	const lit = answered?.score != null
	const expands = items.includes("expand")
	return (
		<>
			{backdrop && <Ambient src={tmdbImageUrl(backdrop, backdropSize(canvas))} />}
			<Shade dim={0.82} />
			{P ? (
				// The phone: the question in the header, where the screen's name stands, and under it the band to answer
				// with, as large as a thumb needs, and the keys under the band. Nothing else: no kicker, no line under
				// the question (the header's second line says the next step, or the answer just given for its moment,
				// and the band lights). Nothing ever takes the title's place: the person must always see what they are
				// asked about. A save that failed says so over the band, or in the header's line where it has one.
				// A screen without keys under the band (the rating) has room for the question over the band too.
				<div
					className="absolute inset-x-0 bottom-0 flex flex-col justify-end gap-1.5 px-4 pb-2.5"
					style={{ top: PHONE_HEAD }}
				>
					<div aria-live="polite" className="sr-only">
						{given}
					</div>
					{answered?.failed && !headerLine && (
						<div
							aria-hidden
							className="shrink-0 text-[16px] font-semibold leading-tight text-red-300"
						>
							{given}
						</div>
					)}
					{!(children || expands) && (
						<div
							key={titleKey}
							className={`flex min-h-0 flex-1 items-center ${titleKey ? motion : ""}`}
						>
							<div
								className="line-clamp-2 font-bold leading-[1.1] tracking-tight"
								{...mediaTextAttributes(questionLanguage ?? "en")}
								style={{ fontSize: 22 }}
							>
								<MediaFact text={question} media={questionMedia} />
							</div>
						</div>
					)}
					<div className="shrink-0">
						<RatingStrip items={items} value={shownValue} acknowledged={lit} />
					</div>
					{(children || expands) && (
						<div className="flex shrink-0 items-center gap-1.5">
							{children}
							{expands && <Expand compact />}
						</div>
					)}
				</div>
			) : (
				<div className="absolute inset-0 flex flex-col justify-center px-14 pt-16">
					<div key={titleKey} className={`flex items-end gap-8 ${titleKey ? motion : ""}`}>
						{poster && (
							<Img
								src={tmdbImageUrl(poster, "w342")}
								className="h-[210px] w-[140px] shrink-0 rounded-[14px] shadow-[0_14px_34px_rgba(0,0,0,.55)]"
							/>
						)}
						<div className="min-w-0 flex-1">
							<div className="text-[24px] font-bold uppercase tracking-[0.16em] text-white/75">
								{kicker}
							</div>
							<div
								className="mt-2 line-clamp-2 font-bold leading-[1.02] tracking-tight"
								{...mediaTextAttributes(questionLanguage ?? "en")}
								style={{ fontSize: questionSize(question, 72, 54) }}
							>
								<MediaFact text={question} media={questionMedia} />
							</div>
							<div
								aria-live="polite"
								className={`mt-3 h-[40px] truncate text-[30px] text-white/85 ${given ? "font-bold" : ""} ${sayClass}`}
							>
								{says ?? line}
							</div>
						</div>
					</div>
					<div className="mt-7">
						<RatingStrip items={items} value={shownValue} acknowledged={lit} />
					</div>
					{children && <div className="mt-7 flex gap-4">{children}</div>}
					{expands && <ExpandCorner items={items} />}
				</div>
			)}
			{/* The bar is last in the markup, as in `tvItems`: the items are met in reading order. On the phone it names
			    the title asked about, always, and under it what `headerLine` says. */}
			{P ? (
				<PhoneHeader
					items={items}
					name={children || expands ? (title ?? question) : undefined}
					line={headerLine}
				/>
			) : (
				<CornerBar items={items} />
			)}
		</>
	)
}
