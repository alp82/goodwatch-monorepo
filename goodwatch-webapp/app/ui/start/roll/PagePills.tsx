// The two quiet pills that page a row of posters by one full view: "Back" and "More". The back pill is not on show
// at the row's start (it keeps its place, so the forward one never moves); the forward one steps back at the row's
// end. With `moreHref` the forward pill is a real link (the roll's own page: the whole list is one click away without
// scripts, and for a crawler); with scripts a plain click pages the row instead.
import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/20/solid"
import type { MouseEvent } from "react"

export function PagePills({
	name,
	atStart,
	atEnd,
	onStep,
	moreHref,
	className = "",
}: {
	/** What the row holds, for a screen reader ("Dark comedies", "your recommendations"). */
	name: string
	atStart: boolean
	atEnd: boolean
	onStep: (dir: 1 | -1) => void
	moreHref?: string
	className?: string
}) {
	const more = (
		<>
			More<span className="sr-only">{` ${name}`}</span>
			<ArrowRightIcon aria-hidden />
		</>
	)
	const onMore = (event: MouseEvent<HTMLAnchorElement>) => {
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
			return
		event.preventDefault()
		if (!atEnd) onStep(1)
	}
	return (
		// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- two buttons that belong together, inline in a row; a fieldset is a form's block
		<span className={`roll-pager ${className}`} role="group" aria-label={`More of ${name}`}>
			<button
				type="button"
				className="roll-pill roll-step roll-step-back"
				aria-label={`Back: ${name}`}
				disabled={atStart}
				data-start-step="back"
				onClick={() => onStep(-1)}
			>
				<ArrowLeftIcon aria-hidden />
				Back
			</button>
			{moreHref ? (
				<a
					href={moreHref}
					className="roll-pill roll-pill-amber roll-step roll-step-more"
					aria-label={`More: ${name}`}
					aria-disabled={atEnd || undefined}
					data-start-step="more"
					onClick={onMore}
				>
					{more}
				</a>
			) : (
				<button
					type="button"
					className="roll-pill roll-pill-amber roll-step roll-step-more"
					aria-label={`More: ${name}`}
					disabled={atEnd}
					data-start-step="more"
					onClick={() => onStep(1)}
				>
					{more}
				</button>
			)}
		</span>
	)
}
