// PROTOTYPE (start page, round 1) - throwaway, never merge.
// Variant a, "The wall": the first screen is a mosaic of sparks. Tiles in a few sizes (a lead, wide ones, small
// ones), each a different spark shown through its real posters, each kind with a look of its own. Choosing a tile
// opens it in place: it grows into the spark's full, endless results, with the way back and the next tiles at hand.
// A member's lists are the wall's first row and their own sparks take the lead tiles. Leaves the painted room.
import { Link } from "@remix-run/react"
import { useMemo } from "react"
import {
	type MemberVariantProps,
	type StartVariant,
	type StartVariantProps,
	useMemberData,
} from "~/prototype/start/kit"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { GenreCloud } from "~/ui/start/browse/GenreCloud"
import { ArrivalsRail, ServiceRail } from "~/ui/start/browse/Rails"
import { TopTen } from "~/ui/start/browse/TopTen"
import { MORE_HUBS, type StartBrowseData } from "~/ui/start/browse/browse-data"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { doorsOf } from "~/ui/start/member/doors"
import { Wall } from "./Wall"
import type { WallItem } from "./layout"
import "./a.css"

const NO_BAND: WallItem[] = []

/**
 * Where to start, as today's section draws it (ui/start/browse/StartBrowse.tsx), without its "By mood" rail: the
 * wall above already offers moods, with their titles.
 */
function Browse({ data }: { data: StartBrowseData }) {
	return (
		<section aria-labelledby="a-browse" className="sb">
			<p className="sb-eye">Browse</p>
			<h2 id="a-browse">Where to start</h2>
			<div className="sb-rails">
				<TopTen top={data.top} />
				<ArrivalsRail titles={data.arrivals} />
				<ServiceRail services={data.services} />
				<GenreCloud genres={data.genres} />
			</div>
			<nav aria-labelledby="a-browse-more" className="sb-more">
				<h3 id="a-browse-more">More ways to browse</h3>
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
	)
}

function Guest({ sparks, seed, browse }: StartVariantProps) {
	return (
		<Wall
			sparks={sparks}
			seed={seed}
			band={NO_BAND}
			intro="Pick a tile by mood, trope, era or odd mix, and all its movies and shows open right here, each with one score from all the big sites."
		>
			<HowItWorksCorner />
			<Browse data={browse} />
		</Wall>
	)
}

function Member({ sparks, seed, browse, start, later }: MemberVariantProps) {
	const data = useMemberData(start, later)
	const viewer = usePathViewer()
	// Their lists that have titles (or are on their way), in the usual order: the wall's first row.
	const band = useMemo<WallItem[]>(
		() =>
			doorsOf(data, viewer)
				.filter((door) => door.pending || door.titles.length > 0)
				.map((door) => ({ type: "list", id: `list-${door.key}`, door })),
		[data, viewer],
	)
	return (
		<Wall
			sparks={sparks}
			seed={seed}
			band={band}
			intro="Your shows and lists first, then ideas from your taste and a few wild cards."
		>
			<Browse data={browse} />
		</Wall>
	)
}

const variant: StartVariant = {
	key: "a",
	name: "The wall",
	notes:
		"A mosaic of sparks in a few tile sizes, each kind with its own look; a chosen tile grows in place into its full, endless results, with the way back and the next tiles at hand. Leaves the painted room.",
	Guest,
	Member,
}
export default variant
