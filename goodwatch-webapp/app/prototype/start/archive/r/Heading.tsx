// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant r: the list's heading for a guest.
// - `LoveSwitch`: the one mode switch, on the list's top edge: "Seen and loved any of these? Tap them". Off, the
//   posters open their title pages as everywhere; on, each poster is the love toggle.
// - `SortedLine`: what the list answers, in words, between the switch and the posters. While the visitor picks and
//   nothing is loved yet it says what a tap does; with something loved it says "Sorted for you, because you loved
//   …", shows the loved titles as small posters (a press takes one back) and offers the spark's own order again.
import { FingerPrintIcon, HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { useRef } from "react"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import { Knob } from "~/ui/filter-bar/motion"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { type Order, type Taste, lovedNames, shortTitle } from "./taste"

const ORDERS = [
	{ key: "you", label: "For you" },
	{ key: "popular", label: "Popular" },
]

export function LoveSwitch({ taste }: { taste: Taste }) {
	const some = taste.loved.length > 0
	const on = taste.picking
	return (
		<button
			type="button"
			// biome-ignore lint/a11y/useSemanticElements: the site's switch look (Knob) on a button
			role="switch"
			aria-checked={on}
			className="r-love"
			data-r-love=""
			title={
				on
					? "Tap every poster you have seen and loved. Switch off to open titles again."
					: "Switch on, then tap the posters you have seen and loved. The list sorts itself for you."
			}
			onClick={() => taste.setPicking(!on)}
		>
			{on || some ? <HeartIcon aria-hidden className="r-love-heart" /> : <HeartOutline aria-hidden className="r-love-heart" />}
			<span className="r-love-words">
				{on ? (
					<>
						Tap <span className="r-love-long">the ones</span>
						<span className="r-love-short">those</span> you loved
					</>
				) : some ? (
					<>
						<span className="r-love-wide">Loved any of these too?</span>
						<span className="r-love-narrow">Loved more?</span> <b>Tap them</b>
					</>
				) : (
					<>
						Seen and loved any of these? <b>Tap them</b>
						<span className="r-love-tail"> and the list sorts for you</span>
					</>
				)}
			</span>
			<Knob on={on} />
		</button>
	)
}

/** A phone's order control, beside the switch: one quiet press between the visitor's order and the spark's own. */
export function OrderPress({ taste }: { taste: Taste }) {
	if (!taste.loved.length) return null
	const mine = taste.order === "you"
	return (
		<button
			type="button"
			className="r-text r-order-press"
			data-r-order-press=""
			aria-label={mine ? "Show the popular order" : "Sort the list for you"}
			onClick={() => taste.setOrder(mine ? "popular" : "you")}
		>
			{mine ? "Popular order" : "Sort for you"}
		</button>
	)
}

/**
 * `answered`: the list shows this taste's answer (its ranking has arrived). Until then the line keeps what it said, so
 * the words and the posters change in one move.
 */
export function SortedLine({ taste, answered }: { taste: Taste; answered: boolean }) {
	// Once the line has said "Sorted for you" it keeps saying it through the rolls, until nothing is loved.
	const said = useRef(false)
	if (!taste.loved.length) said.current = false
	else if (answered) said.current = true
	const some = taste.loved.length > 0 && said.current
	// Not picking and no answer yet (a reload with loved titles): the line arrives with the answer.
	if (!some && !taste.picking) return null
	// The latest loved stands first, where the eye is.
	const stack = [...taste.loved].reverse()
	return (
		<div className="r-sorted" data-r-sorted-line={some ? taste.order : "hint"} aria-live="polite">
			{some ? (
				<>
					<p className="r-sorted-words">
						<FingerPrintIcon aria-hidden />
						{taste.order === "you" ? (
							<span>
								<b>Sorted for you</b>, because you loved <span className="r-sorted-names">{lovedNames(taste.loved)}</span>
							</span>
						) : (
							<span>
								<b>Popular order</b>, with your match<span className="r-sorted-more"> on every poster</span>
							</span>
						)}
					</p>
					<ul className="r-loved" aria-label="Titles you loved">
						{stack.map((title) => (
							<li key={`${title.media_type}:${title.tmdb_id}`}>
								<button
									type="button"
									className="r-loved-one"
									aria-label={`Take back ${title.title}`}
									title={`${shortTitle(title.title)}: take it back`}
									data-r-unlove={`${title.media_type}:${title.tmdb_id}`}
									onClick={() => taste.remove(title)}
								>
									<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" width={28} height={42} decoding="async" />
									<span aria-hidden className="r-loved-x">
										<XMarkIcon />
									</span>
								</button>
							</li>
						))}
					</ul>
					<SegmentedTabs
						tabs={ORDERS}
						value={taste.order}
						onChange={(key) => taste.setOrder(key as Order)}
						label="The list's order"
						className="r-order"
					/>
				</>
			) : (
				<p className="r-sorted-words r-sorted-hint">
					<FingerPrintIcon aria-hidden />
					<span>Every poster you tap sorts this list for you.</span>
				</p>
			)}
		</div>
	)
}
