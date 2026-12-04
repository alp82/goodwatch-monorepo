// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y4, "The one for you": "Up next for you".
// The recommendations that wait behind the one in the hero: a short queue of small still thumbnails, each with the
// number of its place among the recommendations (the hero's is 1 to begin with). Choosing one brings it into the
// hero; the queue then goes on from there and the ones before it wait at its end, so the six are a loop and "Next"
// is always the queue's first. A thumbnail is a button, never a link: the hero carries the one link to a title.
// A row on a desktop (under the hero), a small rail on a phone. Empty, the places are dashed frames.
import type { RecTitle } from "~/prototype/start/kit"
import { recKey } from "~/prototype/start/kit"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { stillOf, thumbUrl } from "./stills"

/** A recommendation that waits, and its place among all of them (from 1). */
export type Waiting = { title: RecTitle; place: number }

export function Queue({
	waiting,
	places,
	busy,
	onChoose,
	onWarm,
}: {
	/** In the order they come up: the first is what "Next" brings. */
	waiting: readonly Waiting[]
	/** How many places the queue has (the dashed ones included). */
	places: number
	/** The recommendations are on their way: the empty places breathe. */
	busy: boolean
	onChoose: (title: RecTitle) => void
	/** The pointer rests on a thumbnail: its still may load at the hero's size. */
	onWarm: (title: RecTitle) => void
}) {
	return (
		<div className="y4-queue" data-y4-queue={waiting.length} {...(busy ? { "data-y4-busy": "" } : {})}>
			<h3 id="y4-queue-title" className="y4-queue-title">
				Up next <span>for you</span>
			</h3>
			<div className="y4-queue-rail">
				<ol className="y4-queue-list" aria-labelledby="y4-queue-title">
					{Array.from({ length: places }, (_, i) => {
						const item = waiting[i]
						const title = item?.title
						const still = title?.backdrop_path && stillOf(title.backdrop_path) !== "none" ? title.backdrop_path : null
						return (
							// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
							<li key={i} className="y4-queue-place" {...(item ? { "data-on": "" } : {})}>
								<span aria-hidden className="y4-queue-ghost" />
								{item && title ? (
									<button
										key={recKey(title)}
										type="button"
										className="y4-queue-item"
										data-y4-up={recKey(title)}
										aria-label={`${title.title}, recommendation ${item.place}. Show it`}
										onClick={() => onChoose(title)}
										onPointerEnter={() => onWarm(title)}
										onFocus={() => onWarm(title)}
									>
										<span className="y4-queue-thumb" {...(still ? {} : { "data-y4-nostill": "" })}>
											<img
												src={still ? thumbUrl(still) : tmdbImageUrl(title.poster_path, "w154")}
												alt=""
												decoding="async"
												draggable={false}
											/>
											<b aria-hidden className="y4-queue-num">
												{item.place}
											</b>
										</span>
										<span aria-hidden className="y4-queue-words">
											<b>{title.title}</b>
											<i>{title.match}% match</i>
										</span>
									</button>
								) : null}
							</li>
						)
					})}
				</ol>
			</div>
		</div>
	)
}
