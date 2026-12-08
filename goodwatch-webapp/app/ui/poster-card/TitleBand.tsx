import type { ReactNode } from "react"

// The title and year at the poster's foot, on a dark band that fades into the art. The viewer's service logos (and,
// under 4.5rem, the age badge) sit in the band above the title. Screen readers get the title from the card's link, so
// the band is hidden from them. `yearEnd` sits at the end of the year's row (the award mark).
export function TitleBand({
	title,
	year,
	top,
	yearEnd,
}: {
	title: ReactNode
	year?: number | string | null
	/** The row above the title: logos, badge. */
	top?: ReactNode
	/** At the end of the year's row. */
	yearEnd?: ReactNode
}) {
	return (
		<div aria-hidden data-title-band="" className="poster-title-band">
			{top}
			<span className="poster-title-text">{title}</span>
			{yearEnd ? (
				<span className="poster-year-award">
					{year ? <span className="shrink-0">{year}</span> : null}
					{yearEnd}
				</span>
			) : year ? (
				<span className="poster-year">{year}</span>
			) : null}
		</div>
	)
}
