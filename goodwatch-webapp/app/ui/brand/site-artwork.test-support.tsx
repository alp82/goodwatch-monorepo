import { readFileSync } from "node:fs"
import satori from "satori"
import { GoodWatchWordmark } from "./GoodWatchWordmark"
import { FilmIcon } from "@heroicons/react/24/solid"
import { renderToStaticMarkup } from "react-dom/server"
import { SiteArtwork, SiteEmblem, SiteIcon, SiteWordmark } from "./SiteArtwork"

const sample = (
	<div>
		<SiteWordmark fontSize={36} />
		<SiteEmblem height={18} color="currentColor" />
		<button aria-label="Movies">
			<SiteIcon icon={FilmIcon} />
		</button>
	</div>
)
console.log(
	"__ARTWORK__" +
		JSON.stringify({
			shared: renderToStaticMarkup(
				<>
					<SiteArtwork>{sample}</SiteArtwork>
					<SiteArtwork>{sample}</SiteArtwork>
				</>,
			),
			standalone: renderToStaticMarkup(sample),
			exported: await satori(<GoodWatchWordmark fontSize={36} fontFamily="Gabarito" />, {
				width: 250,
				height: 60,
				fonts: [
					{
						name: "Gabarito",
						weight: 700,
						data: readFileSync("public/fonts/share-card/Gabarito-Bold.ttf"),
					},
				],
			}),
		}),
)
