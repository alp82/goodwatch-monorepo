// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant c, "Pull a thread".
// One poster of the wall or of a followed thread: always the site's own card, for a spark's title and for a
// member's own title alike.
import { SparkPoster } from "~/prototype/start/kit"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { titleToDashed } from "~/utils/helpers"
import { canonicalMediaTitle } from "~/utils/media-presentation"
import type { SizeRule } from "~/utils/tmdb-image"
import type { CellNote, WallItem } from "./weave"

/** The wall's cell widths: six across beside the margin, six or four across below it, three on a phone. */
export const WALL_SIZES: SizeRule[] = [
	["(min-width: 1280px)", "150px"],
	["(min-width: 1024px)", "15vw"],
	["(min-width: 640px)", "23vw"],
	[null, "31vw"],
]

export function ItemPoster({ item, priority }: { item: WallItem; priority?: "eager" | "high" }) {
	if (item.title)
		return <SparkPoster title={item.title} sizes={WALL_SIZES} maxWidth={240} priority={priority} />
	if (item.card)
		return (
			<MovieTvCard
				details={item.card}
				mediaType={item.card.media_type}
				discover="none"
				phoneThumbnail
				posterSizes={WALL_SIZES}
				posterMaxWidth={240}
				posterPriority={priority}
			/>
		)
	return <div className="c-blank" />
}

/** The title's own page, as its card links to it. */
export function hrefOfItem(item: WallItem): string | null {
	if (item.title) return item.title.href
	if (item.card)
		return `/${item.card.media_type}/${item.card.tmdb_id}-${titleToDashed(canonicalMediaTitle(item.card))}`
	return null
}

/** The line that belongs to one poster of a member's list: the next episode, or a hot title's place and why. */
export function NoteLine({ note, className }: { note: CellNote; className: string }) {
	return (
		<p className={className} data-why={note.rank === undefined ? undefined : ""} title={note.text}>
			{note.rank === undefined ? null : <b>{note.rank}</b>}
			<span>{note.text}</span>
		</p>
	)
}
