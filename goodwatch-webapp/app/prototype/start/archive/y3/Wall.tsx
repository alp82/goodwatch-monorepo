// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y3, "Yours on the wall": the frames.
// What a guest loved hangs in the painted room: small wooden frames beside the sofa, placed in the painting's own
// coordinates (y3.css `.y3-wall`: from `--start-img-*`, the numbers the room's sheet places the painting with), so
// they stay glued to it at every width. Three hang from the start, empty and faint: bare mouldings the bookcase shows
// through. A loved title's poster stands in its frame under a small picture light, with a tiny amber heart on the
// wood. A fourth frame is hung when a fourth title is loved. A frame is the way to take its title down again (hover
// or focus shows the ×).
// The same frames, small, stand in a row on the panel's top edge (`<WallRow>`): the reminder of the wall once the
// room has scrolled away, and on a phone (where the room has no free wall) the wall itself.
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { useEffect, useRef, useState } from "react"
import { type SparkTitle, recKey } from "~/prototype/start/kit"
import { tmdbImageUrl } from "~/utils/tmdb-image"

/** How long a poster that is taken down takes to drop out of its frame (y3.css `.y3-frame-down`). */
const DOWN_MS = 320

/** The title that just left a frame (taken down, or its frame given to a newer one): it drops out where it hung. */
function useLeft(title: SparkTitle | null): SparkTitle | null {
	const [left, setLeft] = useState<SparkTitle | null>(null)
	const was = useRef(title)
	useEffect(() => {
		const before = was.current
		was.current = title
		if (!before || (title && recKey(title) === recKey(before))) return
		setLeft(before)
		const timer = window.setTimeout(() => setLeft(null), DOWN_MS)
		return () => window.clearTimeout(timer)
	}, [title])
	return left
}

const picture = (title: SparkTitle) => ({
	src: tmdbImageUrl(title.poster_path, "w185"),
	srcSet: `${tmdbImageUrl(title.poster_path, "w185")} 1x, ${tmdbImageUrl(title.poster_path, "w342")} 2x`,
})

function Frame({
	title,
	place,
	where,
	arriving,
	hung,
	next,
	onRemove,
}: {
	title: SparkTitle | null
	place: number
	/** In the painted room, or in the row on the panel's top edge. */
	where: "room" | "row"
	/** Its poster is still flying in: the frame waits, unlit. */
	arriving: boolean
	/** The frame hangs (the fourth only does while it holds a title). It is in the page either way: a flight needs its place. */
	hung: boolean
	/** The next loved title goes here: the frame stirs while a pointer rests on a poster (y3.css). */
	next: boolean
	onRemove: (title: SparkTitle) => void
}) {
	const left = useLeft(title)
	const on = !!title && !arriving
	const inside = (
		<>
			<i aria-hidden className="y3-frame-lit" />
			<span className="y3-frame-window" data-y3-window>
				{title ? (
					<img key={recKey(title)} {...picture(title)} alt="" draggable={false} />
				) : (
					<HeartOutline className="y3-frame-wait" />
				)}
				{left ? <img key={`left:${recKey(left)}`} className="y3-frame-down" {...picture(left)} alt="" draggable={false} /> : null}
			</span>
		</>
	)
	return (
		<li
			className="y3-frame"
			data-y3-frame={where === "room" ? place : undefined}
			data-y3-row-frame={where === "row" ? place : undefined}
			data-y3-hung={title ? recKey(title) : undefined}
			aria-hidden={hung ? undefined : true}
			{...(on ? { "data-on": "" } : {})}
			{...(hung ? {} : { "data-y3-spare": "" })}
			{...(next ? { "data-y3-next": "" } : {})}
			// The room's shelf leaves the covers behind a frame out (ui/start/room/obstacles.ts).
			{...(where === "room" && hung ? { "data-start-obstacle": "" } : {})}
		>
			<i aria-hidden className="y3-frame-halo" />
			<i aria-hidden className="y3-frame-lamp" />
			{title ? (
				<button
					type="button"
					className="y3-frame-wood"
					aria-label={`${title.title}: take it down`}
					onClick={() => onRemove(title)}
				>
					{inside}
					<span aria-hidden className="y3-frame-heart">
						<HeartIcon />
					</span>
					<span aria-hidden className="y3-frame-x">
						<XMarkIcon />
					</span>
					<span aria-hidden className="y3-frame-name">
						{title.title}
					</span>
				</button>
			) : (
				<span aria-hidden className="y3-frame-wood">
					{inside}
				</span>
			)}
		</li>
	)
}

type WallProps = {
	/** The wall, frame by frame (loved.ts `places`). */
	places: readonly (SparkTitle | null)[]
	/** How many of them hang (loved.ts `frames`). */
	frames: number
	/** The titles whose posters are on their way up. */
	arriving: ReadonlySet<string>
	onRemove: (title: SparkTitle) => void
}

/** The frames in the painted room. */
export function Wall({ places, frames, arriving, onRemove }: WallProps) {
	const count = places.filter(Boolean).length
	const free = places.indexOf(null)
	return (
		<ul className="y3-wall" aria-label="Your wall: the titles you loved" data-y3-wall={count}>
			{places.map((title, place) => (
				<Frame
					// biome-ignore lint/suspicious/noArrayIndexKey: a frame is its place on the wall
					key={place}
					title={title}
					place={place}
					where="room"
					arriving={!!title && arriving.has(recKey(title))}
					hung={place < frames}
					next={place === free}
					onRemove={onRemove}
				/>
			))}
		</ul>
	)
}

/** The same frames, small, in one row: the panel's top edge. */
export function WallRow({ places, frames, arriving, onRemove }: WallProps) {
	return (
		<ul className="y3-wallrow" aria-label="The titles you loved">
			{places.map((title, place) => (
				<Frame
					// biome-ignore lint/suspicious/noArrayIndexKey: a frame is its place on the wall
					key={place}
					title={title}
					place={place}
					where="row"
					arriving={!!title && arriving.has(recKey(title))}
					hung={place < frames}
					next={false}
					onRemove={onRemove}
				/>
			))}
		</ul>
	)
}
