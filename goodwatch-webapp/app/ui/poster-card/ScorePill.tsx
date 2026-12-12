// The score pill in a poster's top-right corner, in list rows and in the quick view's header: one dark pill holding the
// GoodWatch score (its block in the score's colour), the viewer's own score ("you 8", the number in its score colour),
// and one state icon after a hairline (Wishlist, Seen, or a show's status). A fixed size shows all three (S:
// no icon). The viewer's score never shows alone: GoodWatch's number is always beside it.
//
// In a poster card ("auto"), by the card's own width:
// - with your score: GoodWatch and yours at every width, no icon;
// - without it: GoodWatch, and the state icon from 7.5rem;
// - "you" goes under 6.5rem (104 px), read out only;
// - the M look from 6.5rem, the S look under it (never the L look); the GoodWatch logo only beside a lone GoodWatch
//   number, from 8rem.
import {
	BookmarkIcon,
	EyeIcon,
	NoSymbolIcon,
	PauseIcon,
	PlayIcon,
	XMarkIcon,
} from "@heroicons/react/20/solid"
import gwLogo from "~/img/goodwatch-logo.webp?no-inline"
import type { Score } from "~/server/scores.server"
import { assetUrl } from "~/utils/asset-url"
import {
	getVibeColorValue,
	goodwatchScoreDisplay,
	goodwatchVibeIndex,
	hasGoodwatchScore,
} from "~/utils/ratings"
import { type PillMark, pillMark, useTitleMarks } from "./marks"
import { pillParts } from "./pill-parts"
import type { PartSize } from "./size"

// The colour of the viewer's score, as on the profile (ui/profile/parts.tsx `vibe`). Not imported from there: that
// module brings the profile's parts along, to every page with a poster card.
const vibe = (score: number) =>
	getVibeColorValue(Math.max(1, Math.min(10, Math.round(score))) as Score)

const MARK_LOOK: Record<PillMark, { Icon: typeof PlayIcon; tint: string; name: string }> = {
	hidden: { Icon: NoSymbolIcon, tint: "text-pink-400", name: "Not interested" },
	want: {
		Icon: BookmarkIcon,
		tint: "text-amber-400",
		name: "On your Wishlist",
	},
	watching: { Icon: PlayIcon, tint: "text-sky-300", name: "Watching" },
	on_hold: { Icon: PauseIcon, tint: "text-violet-300", name: "On hold" },
	dropped: { Icon: XMarkIcon, tint: "text-pink-300", name: "Dropped" },
	seen: { Icon: EyeIcon, tint: "text-green-300", name: "Seen" },
}

/** The icon of a pill mark, for other surfaces that show the same state. */
export function PillMarkIcon({ mark, className = "" }: { mark: PillMark; className?: string }) {
	const { Icon, tint, name } = MARK_LOOK[mark]
	return (
		<Icon
			className={`shrink-0 ${tint} ${className}`}
			aria-label={name}
			aria-hidden={false}
			role="img"
		/>
	)
}

// Each part's classes per size; "auto" steps through them with the card's container queries (S < 6.5rem ≤ M < 11rem ≤ L).
const LOOK = {
	S: {
		h: "h-5",
		lh: "leading-5",
		num: "text-[12px]",
		you: "text-[9px]",
		icon: "size-3.5",
		px: "px-1",
		markPx: "px-1",
		rule: "h-3",
	},
	M: {
		h: "h-6",
		lh: "leading-6",
		num: "text-[14px]",
		you: "text-[10px]",
		icon: "size-4",
		px: "px-1",
		markPx: "px-1",
		rule: "h-3",
	},
	L: {
		h: "h-7",
		lh: "leading-7",
		num: "text-[16px]",
		you: "text-[11px]",
		icon: "size-[18px]",
		px: "px-2",
		markPx: "px-1.5",
		rule: "h-4",
	},
	auto: {
		h: "poster-score-height",
		lh: "leading-5 @min-[6.5rem]/card:leading-6",
		num: "poster-score-number",
		you: "text-[9px] @min-[6.5rem]/card:text-[10px]",
		icon: "size-3.5 @min-[6.5rem]/card:size-4",
		px: "px-1",
		markPx: "px-1",
		rule: "h-3",
	},
} as const

export interface ScorePillProps {
	/** The GoodWatch score as a percent; nothing for a title without one. */
	goodwatch?: number | null
	/** The viewer's own score. */
	score: Score | null
	/** The state icon at the end, see `pillMark`. */
	mark: PillMark | null
	size?: PartSize
	className?: string
}

/** The pill from given values. `TitleScorePill` reads them for a title. */
export function ScorePill({
	goodwatch,
	score,
	mark,
	size = "auto",
	className = "",
}: ScorePillProps) {
	const p = LOOK[size]
	const hasGw = hasGoodwatchScore(goodwatch)
	const scored = score != null
	const showMark = mark != null && size !== "S" && !(size === "auto" && scored)
	const parts = pillParts(size, scored, hasGw, showMark)
	const gwShows = hasGw && parts.gw !== "hidden"
	if (!gwShows && !scored && !showMark) return null
	const show = (cls: string) => cls || "inline-flex"

	const band = hasGw ? goodwatchVibeIndex(goodwatch) : 0
	// The middle score bands have lighter backgrounds.
	const gwText = band >= 40 && band <= 80 ? "text-black" : "text-white"
	const valueSize = size === "auto" ? "score-auto" : `poster-score-value ${p.h} ${p.px} ${p.num}`
	const gw = gwShows && (
		<span className={`${parts.gw} ${valueSize} bg-vibe-${band} ${gwText}`}>
			<img src={assetUrl(gwLogo)} alt="" loading="lazy" decoding="async" className={parts.logo} />
			<span className="sr-only">GoodWatch score </span>
			{goodwatchScoreDisplay(goodwatch)}
		</span>
	)
	const you = scored && (
		<span
			// On one baseline, not centred: centred, the small lowercase "you" sits lower than the digit.
			className={`inline-flex ${p.h} ${p.lh} items-baseline gap-1 ${p.px} ${p.num} font-black tabular-nums`}
			style={{ color: vibe(score) }}
		>
			<span className={`${parts.label} ${p.you} font-bold text-gray-300`}>
				you<span className="sr-only">r score</span>
			</span>
			{score}
		</span>
	)
	return (
		<span data-score-pill="" className={`${parts.pill} ${className}`.trim() || undefined}>
			{gw}
			{you}
			{showMark && (gw || you) && (
				<span
					className={`${show(parts.mark)} mx-px w-px self-center bg-white/25 ${p.rule}`}
					aria-hidden
				/>
			)}
			{showMark && (
				<span className={`${show(parts.mark)} ${p.h} items-center ${p.markPx}`}>
					<PillMarkIcon mark={mark} className={p.icon} />
				</span>
			)}
		</span>
	)
}

/**
 * The pill for a title, from the viewer's member data: their score, and the state icon. `skipScore` leaves the
 * viewer's score out, where the page shows it already.
 */
export function TitleScorePill({
	mediaType,
	tmdbId,
	goodwatch,
	size = "auto",
	skipScore = false,
	className,
}: {
	mediaType: "movie" | "show"
	tmdbId: number
	goodwatch?: number | null
	size?: PartSize
	/** Leaves the viewer's score out where the page says it already (their own Scores tier): GoodWatch's shows. */
	skipScore?: boolean
	className?: string
}) {
	const marks = useTitleMarks(mediaType, tmdbId)
	return (
		<ScorePill
			goodwatch={goodwatch}
			score={skipScore ? null : marks.score}
			// From the real score: a scored title stays without the Seen icon.
			mark={pillMark(marks)}
			size={size}
			className={className}
		/>
	)
}
