// Top 10 on GoodWatch: the ten best movies or shows of all time (the best-of lists), with big outlined ranks. Movies
// and Shows switch in place: once the page has started, both rails stand stacked in one grid cell, and the one not
// chosen is invisible and inert, so the switch changes no height. The server's HTML has only the chosen rail's cards;
// the other ranking is a numbered list of title links there, which only a browser without scripts lays out. Both best-of lists are
// also one link away under the rail. The posters are the rails' cards (RailCard), with the standard card actions.
import { Link } from "@remix-run/react"
import { useHydrated } from "~/utils/hydrated"
import { titlePath } from "~/utils/helpers"
import { canonicalMediaTitle } from "~/utils/media-presentation"
import { useState } from "react"
import type { StartTitle } from "~/ui/living-room/living-room-data"
import type { SizeRule } from "~/utils/tmdb-image"
import { Rail, RailHead, type RailNav, useRailNav } from "./Rail"
import { RailCard } from "./Rails"
import { BROWSE_HUBS, type BrowseKind } from "./browse-data"

/**
 * The Top 10's poster is 124 px wide on a phone (from 7.5rem a card's tap shows the full tiles), 136 px from 640 px,
 * and 152 px from 1024 px (start.css).
 */
const TOP_POSTER_SIZES: SizeRule[] = [
	["(min-width: 1024px)", "152px"],
	["(min-width: 640px)", "136px"],
	[null, "124px"],
]

const KINDS: { kind: BrowseKind; label: string }[] = [
	{ kind: "movie", label: "Movies" },
	{ kind: "show", label: "Shows" },
]

export function TopTen({ top }: { top: Record<BrowseKind, StartTitle[]> }) {
	const [kind, setKind] = useState<BrowseKind>(top.movie.length ? "movie" : "show")
	const interactive = useHydrated()
	const navs: Record<BrowseKind, RailNav> = {
		movie: useRailNav(),
		show: useRailNav(),
	}
	const kinds = KINDS.filter((option) => top[option.kind].length)
	if (!kinds.length) return null
	const choose = (next: BrowseKind) => {
		if (next === kind) return
		setKind(next)
		// The other list starts at its first card.
		navs[next].reset()
	}
	return (
		<section aria-labelledby="sb-top">
			<RailHead
				id="sb-top"
				title="Top 10 on GoodWatch"
				line="The highest scores of all time"
				href={kind === "movie" ? BROWSE_HUBS.topMovies : BROWSE_HUBS.topShows}
				nav={navs[kind]}
			/>
			<div role="tablist" aria-label="Top 10" className="sb-tabs">
				{kinds.map((option) => (
					<button
						key={option.kind}
						type="button"
						role="tab"
						aria-selected={kind === option.kind}
						onClick={() => choose(option.kind)}
					>
						{option.label}
					</button>
				))}
			</div>
			<div className="sb-swap">
				{kinds.map((option) => {
					const away = option.kind !== kind
					if (away && !interactive) {
						// Only a browser without scripts lays this out; with scripts the hidden rail arrives as the page starts,
						// in the same grid cell as the shown one, so nothing moves.
						return (
							<noscript key={option.kind}>
								<div className="sb-other-ranking">
									<p>{`Top 10 ${option.label.toLowerCase()} on GoodWatch`}</p>
									<ol>
										{top[option.kind].map((title) => (
											<li key={title.tmdb_id}>
												<Link
													to={titlePath(
														title.media_type,
														title.tmdb_id,
														canonicalMediaTitle(title),
													)}
													discover="none"
												>
													{title.title}
													{title.release_year ? ` (${title.release_year})` : ""}
												</Link>
												{title.goodwatch_overall_score_normalized_percent != null &&
													` · GoodWatch score ${title.goodwatch_overall_score_normalized_percent}%`}
											</li>
										))}
									</ol>
								</div>
							</noscript>
						)
					}
					return (
						<div key={option.kind} aria-hidden={away || undefined} {...(away && { inert: "" })}>
							<Rail
								nav={navs[option.kind]}
								name={option.kind === "movie" ? "Top 10 movies" : "Top 10 shows"}
								className="sb-ranks"
							>
								{top[option.kind].map((title, i) => (
									<li key={`${title.media_type}-${title.tmdb_id}`}>
										<span aria-hidden className="sb-rank">
											{i + 1}
										</span>
										<div className="sb-card">
											<RailCard title={title} sizes={TOP_POSTER_SIZES} />
										</div>
									</li>
								))}
							</Rail>
						</div>
					)
				})}
			</div>
			<p className="sb-also">
				All the best{" "}
				<Link to={BROWSE_HUBS.topMovies} discover="none">
					movies
				</Link>{" "}
				and{" "}
				<Link to={BROWSE_HUBS.topShows} discover="none">
					shows
				</Link>
			</p>
		</section>
	)
}
