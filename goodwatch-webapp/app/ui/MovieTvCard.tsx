// The poster card, on every surface that shows titles as posters (Discover, rows, person credits, franchises, Watch
// next, My movies tiers, and every scored poster on a profile). The poster links to the title page; over it sit the
// score pill (top right: the GoodWatch score, the viewer's score, one state icon), the age badge (top left, while an
// age limit is on), the title and year on a dark band at the foot with the logos of the viewer's own services above
// them (ui/poster-card/TitleBand.tsx) and, on another member's pages, that member's score as a filled square
// (`ownerScore`).
//
// What shows depends on the card's own width (`@container/card`, so the server's HTML is already right), and no part
// covers more than ~40% of it, except the pill: GoodWatch's number always stands beside the viewer's.
// | width            | pill                          | owner's square            | logos | pointer panel           |
// | from 11rem/176px | GoodWatch + you + icon        | top left, under the badge | 2     | full                    |
// | 7.5rem-11rem     | GoodWatch + you + icon        | top left, under the badge | 1     | full                    |
// | 6rem-7.5rem      | GoodWatch + you + icon        | top right, instead of it  | 1     | score row as a number   |
// | 4.5rem-6rem      | GoodWatch + you + icon        | top right, instead of it  | 0     | no score row            |
// | under 4.5rem     | GoodWatch + you + icon        | top right, instead of it  | 0     | none: a click opens it  |
// The age badge sits top left, under 4.5rem in the band above the title (beside the score it wouldn't fit).
// A title with a reported award win says the top body beside the year (ui/awards/AwardMarks.tsx); the marks load once
// per session after the page is up (ui/awards/marks-store.ts).
// The pill's rules are in ui/poster-card/ScorePill.tsx.
//
// With a pointer, the title actions (ui/poster-card/CardActions.tsx) load as their own chunk at the first interaction
// with the page and show as a panel on hover or focus; a click goes to the title page. On a touch screen, at any card
// width, a tap opens the title quick view (ui/quick-view/title-quick-view.tsx) on the card's list, where the same
// actions are its footer and its head goes to the title page. A page with its own view of the title (a quick view, a
// why sheet) passes `onOpen`: a click or a tap on the poster opens that view instead. The poster stays a link to the
// title page for a middle-click, a new tab, and crawlers. After Not interested the card keeps its place, greyed, with Undo, until the
// list is next loaded. A title already hidden (the Hidden titles page) starts under that cover, and its Undo is the
// page's.
import { Link } from "@remix-run/react"
import {
	type ComponentProps,
	type RefObject,
	Suspense,
	lazy,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react"
import type { RatingBadge } from "~/domain/age-content"
import type { StreamingHint } from "~/domain/streaming-hint"
import type { MovieDetails, TVDetails } from "~/server/details.server"
import type { DiscoverResult } from "~/server/discover.server"
import type { OnboardingResult } from "~/server/onboarding-media.server"
import type { TitleCard } from "~/server/title-cards.server"
import { Poster, type PosterProps } from "~/ui/Poster"
import { BandAward } from "~/ui/awards/AwardMarks"
import { useAwardMark } from "~/ui/awards/marks-store"
import { CARD, CARD_RAISED } from "~/ui/layers"
import MediaText from "~/ui/media-text/MediaText"
import { presentedText } from "~/ui/media-text/media-text"
import type { ActionsPlacement, OpenActions } from "~/ui/poster-card/CardActions"
import { HiddenCover } from "~/ui/poster-card/HiddenCover"
import { CompactProfileMark, TitleScorePill } from "~/ui/poster-card/ScorePill"
import { TitleBand } from "~/ui/poster-card/TitleBand"
import {
	type ServiceOffer,
	YourServiceLogos as ServerServiceLogos,
} from "~/ui/poster-card/services"
import { preloadTitleQuickView, useTitleQuickView } from "~/ui/quick-view/title-quick-view"
import { HiddenTileContext } from "~/ui/title-actions/hide-feedback"
import { touchPointerNow } from "~/ui/title-actions/pointer"
import { RatingMark } from "~/ui/title-card/RatingMark"
import { useUser } from "~/utils/auth"
import { onFirstInteraction } from "~/utils/first-interaction"
import { titleToDashed } from "~/utils/helpers"
import { type PresentedMedia, canonicalMediaTitle } from "~/utils/media-presentation"
import { extractRatings } from "~/utils/ratings"
import { reloadOnStaleChunk } from "~/utils/stale-chunk"
import { titleKey } from "~/utils/title-key"

export type { ActionsPlacement }

// Member service marks can render in the server HTML. A browser only needs their settings and logos
// when a signed-in viewer encounters a card with streaming offers.
const CardServiceLogos = import.meta.env.SSR
	? ServerServiceLogos
	: lazy(
			reloadOnStaleChunk(async () => ({
				default: (await import("~/ui/poster-card/services")).YourServiceLogos,
			})),
		)

const loadCardActions = reloadOnStaleChunk(() => import("~/ui/poster-card/CardActions"))
const CardActions = lazy(loadCardActions)

// Fetched at the first sign that a person uses the page, so the first hover or tap finds the actions loaded and a
// first view without interaction requests nothing.
let preloaded = false
function preloadCardActions() {
	if (preloaded) return
	preloaded = true
	onFirstInteraction(() => void loadCardActions().catch(() => {}))
}

/** The least a card needs, for a surface whose titles come in a shape of their own. */
export interface CardTitle extends PresentedMedia {
	tmdb_id: number
	title: string
	release_year?: number | string | null
	poster_path?: string | null
	/** GoodWatch score, 0 to 100. */
	goodwatch_overall_score_normalized_percent?: number | null
	/** The title's services where the viewer watches; the card shows the viewer's own among them. */
	streaming_links?: readonly ServiceOffer[] | null
	/** Where a new show streams before `streaming_links` has it; the card shows it for the viewer's own services. */
	streaming_hint?: StreamingHint | null
}

/** The Hidden titles page's card: the title is Not interested, and Undo takes that back. */
export interface HiddenState {
	onUndo: () => void
	/** Undo is on its way. */
	pending?: boolean
}

// Award data arrives after hydration. Only the title band needs to render when a card gains its mark.
function PosterTitleBand({
	mediaType,
	tmdbId,
	frame,
	...props
}: ComponentProps<typeof TitleBand> & {
	mediaType: "movie" | "show"
	tmdbId: number
	frame: RefObject<Element>
}) {
	const award = useAwardMark(mediaType, tmdbId, frame)
	return <TitleBand {...props} yearEnd={award ? <BandAward mark={award} /> : undefined} />
}

interface MovieTvCardProps {
	details: MovieDetails | TVDetails | DiscoverResult | OnboardingResult | TitleCard | CardTitle
	mediaType: "movie" | "show"
	prefetch?: boolean
	/**
	 * "none" for a page that keeps the router from asking for the title route when the card renders (the start page,
	 * whose scripts all wait for the first paint): the route is looked up at the click instead.
	 */
	discover?: "none"
	/** The title's age rating for the viewer, shown while an age limit is on. */
	rating?: RatingBadge | null
	/** The poster's displayed widths, when the card isn't in the grid. */
	posterSizes?: PosterProps["sizes"]
	/** The widest the poster is drawn, with `posterSizes`, when the cards are smaller than the grid's. */
	posterMaxWidth?: PosterProps["maxWidth"]
	/** The narrowest poster file in srcset, with `posterSizes` (PHONE_185_SLOT in utils/tmdb-image.ts). */
	posterMinWidth?: PosterProps["minWidth"]
	/** Set by a page for the cards it shows without scrolling. Every other poster loads lazily. */
	posterPriority?: PosterProps["priority"]
	phoneThumbnail?: boolean
	/** Wait for a visible poster before starting a landing page's scripts. */
	posterPaintBeforeScripts?: boolean
	/**
	 * For a card far down a long grid: the browser skips the poster and its badges until the card is near the
	 * viewport, so a lazy poster isn't requested screens ahead. The box keeps the poster's 2:3 shape meanwhile.
	 */
	skipOffscreen?: boolean
	/**
	 * Where the title actions sit on the poster; `false` leaves them off, for a surface that opens titles its own way.
	 */
	actions?: ActionsPlacement | false
	/**
	 * The page's own view of the title (a quick view, a why sheet), opened in place of the title page by a
	 * click or a tap on the poster.
	 */
	onOpen?: () => void
	/** Where the poster goes instead of the title page (a page about one side of titles links to that side's page). */
	href?: string
	/** The service the title is new on for the viewer (#489), by id: its logo leads, ringed. */
	newOn?: number | null
	/** The page shows the viewer's score already (their own Scores tier): the pill shows GoodWatch's instead. */
	skipScore?: boolean
	/** The title is hidden already: the card starts under its Not interested cover, without actions. */
	hidden?: HiddenState
	/**
	 * On another member's pages: their score for the title, as a filled square. Never on the viewer's own pages, where
	 * the pill's "you" says it.
	 */
	ownerScore?: (className: string) => React.ReactNode
}

/** A plain left click, which a page's own view may take; a modified one opens the link as the browser does. */
const plainClick = (event: React.MouseEvent) =>
	event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

type CardDetails = MovieTvCardProps["details"] &
	Pick<CardTitle, "streaming_links" | "streaming_hint">

export function MovieTvCard({
	details,
	mediaType,
	prefetch = false,
	discover,
	rating,
	posterSizes,
	posterMinWidth,
	posterMaxWidth,
	posterPriority,
	phoneThumbnail,
	posterPaintBeforeScripts,
	skipOffscreen = false,
	actions: actionsOn = "bottom",
	onOpen,
	href: hrefOverride,
	newOn,
	skipScore = false,
	hidden,
	ownerScore,
}: MovieTvCardProps) {
	const actions = hidden ? false : actionsOn
	const ratings = extractRatings(details)
	const frame = useRef<HTMLDivElement>(null)
	const [armed, setArmed] = useState(false)
	const [open, setOpen] = useState<OpenActions>(null)
	const [tileShown, setTile] = useState(false)
	const tile = tileShown || Boolean(hidden)
	const arm = useCallback(() => setArmed(true), [])
	useEffect(() => {
		if (actions) preloadCardActions()
	}, [actions])

	// A grid whose list reloads keeps this card in place while its Not interested cover shows.
	const keeper = useContext(HiddenTileContext)
	const tmdbId = details.tmdb_id
	const title = details.title
	useEffect(() => {
		if (!tileShown || !keeper) return
		const kept = { mediaType, details: { tmdb_id: tmdbId, title } }
		keeper.keep(kept)
		return () => keeper.release(kept)
	}, [tileShown, keeper, mediaType, tmdbId, title])

	const href =
		hrefOverride ??
		`/${mediaType}/${details.tmdb_id}-${titleToDashed(canonicalMediaTitle(details))}`
	// The card's place in the title quick view: a card with the page's own view, without actions, hidden or under its
	// Not interested cover opens its own way.
	const quickView = useTitleQuickView()
	const ownView = Boolean(onOpen)
	const posterPath = details.poster_path ?? null
	const year = details.release_year ? Number(details.release_year) : null
	const goodwatch = ratings?.goodwatch_overall_score_normalized_percent ?? null
	useEffect(() => {
		const card = frame.current
		if (!quickView || !card || !actions || ownView || tileShown) return
		return quickView.register(card, {
			key: titleKey(mediaType, tmdbId),
			mediaType,
			tmdbId,
			title,
			poster: posterPath,
			year: Number.isFinite(year) ? year : null,
			goodwatch,
			href,
		})
	}, [
		quickView,
		actions,
		ownView,
		tileShown,
		mediaType,
		tmdbId,
		title,
		posterPath,
		year,
		goodwatch,
		href,
	])
	const { streaming_links: offers, streaming_hint: hint } = details as CardDetails
	const { user } = useUser()
	return (
		<div
			ref={frame}
			data-poster-card=""
			// A finger gets the quick view, not the panel: only a pointer mounts the actions.
			onPointerEnter={
				actions
					? (event) => {
							if (event.pointerType === "touch") preloadTitleQuickView()
							else arm()
						}
					: undefined
			}
			onFocus={actions ? arm : undefined}
			className={`group/card ${CARD}${open ? ` ${CARD_RAISED}` : ""}`}
		>
			<Link
				to={href}
				prefetch={prefetch ? "viewport" : "intent"}
				discover={discover}
				draggable="false"
				onClick={(event) => {
					// The title page, or the page's own view of the title.
					const opens = () => {
						if (!onOpen) return
						event.preventDefault()
						onOpen()
					}
					// A modified click opens the link as the browser does (a new tab, a new window).
					if (!plainClick(event)) return
					if (!actions || tile) return opens()
					if (!touchPointerNow()) return opens()
					// Touch: the page's own view, else the title quick view on this card's list.
					if (onOpen) return opens()
					if (!quickView || !frame.current) return
					event.preventDefault()
					quickView.open(frame.current)
				}}
				className={tile ? "poster-card-link [&_img]:grayscale" : "poster-card-link"}
			>
				<div
					className={skipOffscreen ? "relative aspect-[2/3] [content-visibility:auto]" : "relative"}
				>
					<Poster
						path={details.poster_path}
						title={details.title}
						lang={details.presentation?.title.language ?? "en"}
						mediaType={mediaType}
						tmdbId={details.tmdb_id}
						sizes={posterSizes}
						maxWidth={posterMaxWidth}
						phoneThumbnail={phoneThumbnail}
						minWidth={posterMinWidth}
						priority={posterPriority}
						paintBeforeScripts={posterPaintBeforeScripts}
					/>
				</div>
				{/* The link's name for a crawler and a screen reader: the title in its own language, and the year. */}
				<span className="sr-only">
					<MediaText value={presentedText(details, "title", details.title)} />
					{details.release_year ? ` (${details.release_year})` : ""}
				</span>
			</Link>
			{!tile && (
				// Over the poster, outside the link; they let the pointer through to it.
				<div
					data-card-badges=""
					className={skipOffscreen ? "[content-visibility:auto]" : undefined}
				>
					<PosterTitleBand
						mediaType={mediaType}
						tmdbId={details.tmdb_id}
						frame={frame}
						title={<MediaText value={presentedText(details, "title", details.title)} />}
						year={details.release_year}
						top={
							<>
								{rating && (
									<RatingMark rating={rating} className="mb-1 @min-[4.5rem]/card:hidden!" />
								)}
								{user && (offers?.length || hint) ? (
									<Suspense fallback={null}>
										<CardServiceLogos
											offers={offers}
											hint={hint}
											newOn={newOn}
											className={`mb-1 transition-opacity @min-[11rem]/card:mb-1.5 ${actions ? "can-hover:group-hover/card:opacity-0 can-hover:group-focus-within/card:opacity-0" : ""}`}
										/>
									</Suspense>
								) : null}
							</>
						}
					/>
					<div className="poster-card-score">
						<TitleScorePill
							mediaType={mediaType}
							tmdbId={details.tmdb_id}
							goodwatch={ratings?.goodwatch_overall_score_normalized_percent}
							skipScore={skipScore}
							// The owner's square takes the pill's place under 7.5rem.
							className={ownerScore != null ? "hidden! @min-[7.5rem]/card:inline-flex!" : ""}
						/>
						{ownerScore?.("@min-[7.5rem]/card:hidden")}
						{ownerScore && <CompactProfileMark mediaType={mediaType} tmdbId={details.tmdb_id} />}
					</div>
					{(rating || ownerScore != null) && (
						// Under 4.5rem the badge and the score don't fit side by side: the badge moves into the band.
						<div className="absolute top-1 left-1 flex flex-col items-start gap-1 @min-[11rem]/card:top-2 @min-[11rem]/card:left-2">
							{rating && (
								<RatingMark rating={rating} className="hidden! @min-[4.5rem]/card:inline-flex!" />
							)}
							{ownerScore?.("hidden! @min-[7.5rem]/card:inline-flex!")}
						</div>
					)}
				</div>
			)}
			{hidden && (
				<HiddenCover title={details.title} onUndo={hidden.onUndo} pending={hidden.pending} />
			)}
			{actions && armed && (
				<Suspense fallback={null}>
					<CardActions
						media={{ mediaType, details }}
						placement={actions}
						open={open}
						setOpen={setOpen}
						tile={tileShown}
						setTile={setTile}
					/>
				</Suspense>
			)}
		</div>
	)
}
