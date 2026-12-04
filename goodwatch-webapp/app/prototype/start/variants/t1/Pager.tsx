// PROTOTYPE (start page, round 10) - throwaway, never merge. Variants t1 to t5: the two paging pills (ROUND10 point 1:
// "remove the blue arrows and the Show all link; instead make prev/next links (with nicer labels) in the same style").
// Two quiet pills where "Show all" stood, in its style (t.css `.t-pill`): the back one neutral, the forward one in
// the pill's amber. Each pages its row by one full view. The back pill is not on show at the row's start (it keeps its
// place, so the forward one never moves); the forward one steps back at the row's end.
// `moreHref`: the forward pill is a real link then (the results: the spark's own page, so the whole list is one click
// away without scripts and for a crawler); with scripts a plain click pages the row instead.
import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/20/solid"
import type { MouseEvent } from "react"
import { type Options, PAGER } from "./model"

export function Pager({
	labels,
	name,
	atStart,
	atEnd,
	onStep,
	moreHref,
	className = "",
}: {
	labels: Options["pager"]
	/** What the row holds, for a screen reader ("Dark comedies", "Recommended for you"). */
	name: string
	atStart: boolean
	atEnd: boolean
	onStep: (dir: 1 | -1) => void
	moreHref?: string
	className?: string
}) {
	const say = PAGER[labels]
	const more = (
		<>
			<span className="t-pg-long">{say.more}</span>
			<span className="t-pg-short">{say.moreShort}</span>
			<ArrowRightIcon aria-hidden />
		</>
	)
	const onMore = (event: MouseEvent<HTMLAnchorElement>) => {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
		event.preventDefault()
		if (!atEnd) onStep(1)
	}
	return (
		// biome-ignore lint/a11y/useSemanticElements: two buttons that belong together, not a fieldset
		<span className={`t-pager ${className}`} role="group" aria-label={`More of ${name}`} data-t-pager="">
			<button
				type="button"
				className="t-pill t-pg t-pg-back"
				aria-label={`${say.back}: ${name}`}
				disabled={atStart}
				data-t-pg="back"
				onClick={() => onStep(-1)}
			>
				<ArrowLeftIcon aria-hidden />
				<span className="t-pg-long">{say.back}</span>
				<span className="t-pg-short">{say.backShort}</span>
			</button>
			{moreHref ? (
				<a
					href={moreHref}
					className="t-pill t-own t-pg t-pg-more"
					aria-label={`${say.more}: ${name}`}
					aria-disabled={atEnd || undefined}
					data-t-pg="more"
					data-t-page=""
					onClick={onMore}
				>
					{more}
				</a>
			) : (
				<button
					type="button"
					className="t-pill t-own t-pg t-pg-more"
					aria-label={`${say.more}: ${name}`}
					disabled={atEnd}
					data-t-pg="more"
					onClick={() => onStep(1)}
				>
					{more}
				</button>
			)}
		</span>
	)
}
