// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant c, "Pull a thread".
// Where to start under the wall: today's section (ui/start/browse/StartBrowse.tsx) from its own parts, without the
// By mood rail: the moods hang on the wall as threads.
import { Link } from "@remix-run/react"
import { Suspense } from "react"
import { GenreCloud } from "~/ui/start/browse/GenreCloud"
import { ArrivalsRail, ServiceRail } from "~/ui/start/browse/Rails"
import { TopTen } from "~/ui/start/browse/TopTen"
import { MORE_HUBS, type StartBrowseData } from "~/ui/start/browse/browse-data"

export function WallBrowse({ data }: { data: StartBrowseData }) {
	return (
		<Suspense fallback={null}>
			<section aria-labelledby="c-browse-title" className="sb">
				<p className="sb-eye">Browse</p>
				<h2 id="c-browse-title">Where to start</h2>
				<div className="sb-rails">
					<TopTen top={data.top} />
					<ArrivalsRail titles={data.arrivals} />
					<ServiceRail services={data.services} />
					<GenreCloud genres={data.genres} />
				</div>
				<nav aria-labelledby="c-browse-more" className="sb-more">
					<h3 id="c-browse-more">More ways to browse</h3>
					<ul>
						{MORE_HUBS.map((hub) => (
							<li key={hub.href}>
								<Link to={hub.href} discover="none">
									{hub.label}
								</Link>
							</li>
						))}
					</ul>
				</nav>
			</section>
		</Suspense>
	)
}
