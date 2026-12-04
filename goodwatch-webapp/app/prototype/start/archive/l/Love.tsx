// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant l: a result's poster with its loved toggle.
// Today's page keeps two targets on a poster of "Tap three you loved" (ui/start/spotlight/card-parts.tsx
// `LovedToggle`): the poster and a small round button in its corner, one for loving it and one for opening it. Here
// the posters are the spark's results, so the poster opens its title page as everywhere on the site, and the round
// button in the corner is the heart. A loved poster looks as it does today: the amber ring, the lift, the amber
// heart (the sheet's own `.loved-toggle`, `.loved-lift` and `.loved-ring`). The others are never dimmed.
import { HeartIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { type Quiz, SparkPoster, type SparkTitle } from "~/prototype/start/kit"
import type { SizeRule } from "~/utils/tmdb-image"

export function LovePoster({
	title,
	quiz,
	sizes,
	maxWidth,
	priority,
}: {
	title: SparkTitle
	quiz: Quiz
	sizes: SizeRule[]
	maxWidth: number
	priority?: "eager" | "high"
}) {
	const on = quiz.isLoved(title)
	// Three are loved: the picks are on their way, and no fourth can be.
	const full = quiz.left === 0 && !on
	return (
		<div className="loved-toggle l-love" {...(on ? { "data-on": "" } : {})}>
			<div className="loved-lift">
				<SparkPoster title={title} sizes={sizes} maxWidth={maxWidth} priority={priority} />
				<span className="loved-ring" aria-hidden />
				<button
					type="button"
					className="l-heart"
					aria-pressed={on}
					disabled={full}
					aria-label={`Loved ${title.title}`}
					title={on ? "Loved. Tap to take it back" : "I loved this one"}
					data-l-heart=""
					onClick={() => quiz.toggle(title)}
				>
					{on ? <HeartIcon aria-hidden /> : <HeartOutline aria-hidden />}
				</button>
			</div>
		</div>
	)
}
