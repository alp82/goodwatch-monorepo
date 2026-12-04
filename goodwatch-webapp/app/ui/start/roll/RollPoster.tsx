// The start page's two posters for a roll's title.
// - `RollPoster`: the site's own poster card (ui/MovieTvCard): a link to the title page with the GoodWatch score.
// - `LovePoster`: a guest's poster in the results. The whole poster is the "I loved this" toggle: a tap rings it,
//   pops a heart and lifts it; a second tap takes it back. Its small "i" opens the title page (on hover with a
//   mouse, always on touch).
import { HeartIcon, InformationCircleIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import type { RollTitle } from "~/domain/start-roll/roll"
import { MovieTvCard } from "~/ui/MovieTvCard"
import type { ImagePriority, SizeRule } from "~/utils/tmdb-image"
import { POSTER_MAX } from "./browser"

const detailsOf = (title: RollTitle) => ({
	tmdb_id: title.tmdb_id,
	title: title.title,
	release_year: title.release_year,
	poster_path: title.poster_path,
	goodwatch_overall_score_normalized_percent: title.score,
})

export function RollPoster({
	title,
	sizes,
	priority,
	actions,
}: {
	title: RollTitle
	/** The poster's drawn widths (`[media query | null, length][]`), for the image file choice. */
	sizes: SizeRule[]
	/** For posters on the first screen; lazy otherwise. */
	priority?: ImagePriority
	/** `false` leaves the hover actions off (a click still opens the title page). */
	actions?: false
}) {
	return (
		<MovieTvCard
			details={detailsOf(title)}
			mediaType={title.media_type}
			discover="none"
			phoneThumbnail
			posterSizes={sizes}
			posterMaxWidth={POSTER_MAX}
			posterPriority={priority}
			{...(actions === false ? { actions: false as const } : {})}
		/>
	)
}

export function LovePoster({
	title,
	sizes,
	loved,
	onToggle,
	priority,
}: {
	title: RollTitle
	sizes: SizeRule[]
	loved: boolean
	onToggle: () => void
	/**
	 * For posters on the first screen: asked for with the page, at low priority. The room's painting is the page's
	 * LCP, and posters from the image host at a higher priority would stand in its way.
	 */
	priority?: boolean
}) {
	return (
		<div className="roll-love-toggle relative w-full" {...(loved ? { "data-on": "" } : {})}>
			<div className="roll-love-lift">
				<MovieTvCard
					details={detailsOf(title)}
					mediaType={title.media_type}
					discover="none"
					phoneThumbnail
					posterSizes={sizes}
					posterMaxWidth={POSTER_MAX}
					posterPriority={priority ? "quiet" : undefined}
					actions={false}
					// The ring and the heart say that the guest loved it: the pill stays GoodWatch's score.
					skipScore
				/>
				<button
					type="button"
					className="roll-love-tap"
					aria-pressed={loved}
					aria-label={`Loved ${title.title}`}
					onClick={onToggle}
				/>
				<span className="roll-love-ring" aria-hidden />
				<span className="roll-love-badge" aria-hidden>
					<HeartIcon className="h-4 w-4" />
				</span>
				<Link
					to={title.href}
					discover="none"
					prefetch="none"
					aria-label={`Open ${title.title}`}
					className="roll-love-info absolute top-1 left-1 z-[31] flex h-7 w-7 items-center justify-center rounded-full bg-gray-950/80 text-gray-100 ring-1 ring-white/25 outline-none hover:bg-gray-900 hover:text-amber-400 focus-visible:ring-2 focus-visible:ring-amber-400 sm:h-8 sm:w-8"
				>
					<InformationCircleIcon className="h-5 w-5" aria-hidden />
				</Link>
			</div>
		</div>
	)
}
