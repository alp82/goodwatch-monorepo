// PROTOTYPE (start page, round 1, variant a "The wall") - throwaway, never merge.
// One tile of the wall: a spark (or a member's list) shown through its real posters, with its name and its one line.
// The whole tile is one target: a real link to the spark's page that, with scripts, opens the tile in place. The
// posters are the site's poster cards, made inert here; in the open results the same cards are live.
import { ArrowsPointingOutIcon } from "@heroicons/react/20/solid"
import type { CSSProperties, MouseEvent } from "react"
import { LEAD_POSTERS, type Placed, TILE_POSTERS, type TilePoster } from "./layout"
import {
	Eyebrow,
	Name,
	PartsLine,
	PartsList,
	PosterCard,
	hrefOf,
	hueStyle,
	labelOf,
	lineOf,
	lookOf,
} from "./look"

/** React 18 has no `inert` prop yet: the attribute, as the HTML wants it. */
const INERT = { inert: "" } as Record<string, string>

const plainClick = (event: MouseEvent) =>
	event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

export function Tile({
	placed,
	posters,
	onOpen,
	phase,
	first,
}: {
	placed: Placed
	posters: readonly TilePoster[]
	onOpen: (id: string) => void
	/** A re-deal's step for this tile: on its way out, coming in, or at rest. */
	phase: "out" | "in" | null
	/** On the first screen: its first posters load at once. */
	first: boolean
}) {
	const { item, n, lead, slot, wave } = placed
	const look = lookOf(item)
	const label = labelOf(item)
	const line = lineOf(item)
	const spark = item.type === "spark" ? item.spark : null
	const pending = item.type === "list" && item.door.pending
	const headId = `a-tile-${slot}`
	// How many posters load at once: the row every width shows.
	const eager = lead ? 5 : 2
	return (
		<article
			data-a-tile={item.id}
			data-n={n}
			aria-labelledby={headId}
			className={`a-tile a-look-${look} ${lead ? "a-lead" : ""} ${phase ? `a-${phase}` : ""}`}
			style={
				{
					...hueStyle(item),
					"--a-n": n,
					"--a-wave": wave,
					viewTransitionName: `a-t-${slot}`,
				} as CSSProperties
			}
		>
			<span aria-hidden className="a-glow" />
			<span aria-hidden className="a-edge" />
			<div className="a-head">
				<div className="a-head-text">
					<Eyebrow item={item} />
					<h3 id={headId} className="a-label" data-a-fly="label">
						<Name item={item} />
					</h3>
					{line ? (
						<p className="a-line">{line}</p>
					) : spark ? (
						<PartsLine parts={spark.parts} />
					) : null}
				</div>
				{lead && spark && spark.parts.length > 1 ? (
					<PartsList parts={spark.parts} className="a-lead-parts" />
				) : null}
				<span aria-hidden className="a-grow">
					<ArrowsPointingOutIcon />
				</span>
			</div>
			<ul className="a-posters" aria-hidden {...INERT}>
				{pending
					? Array.from({ length: TILE_POSTERS }, (_, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the slots are interchangeable
							<li key={i}>
								<div className="a-skel" />
							</li>
						))
					: posters.slice(0, lead ? LEAD_POSTERS : TILE_POSTERS).map((poster, i) => (
							<li key={poster.id} data-a-fly={poster.id} style={{ "--a-i": i } as CSSProperties}>
								<PosterCard
									poster={poster}
									live={false}
									priority={first && i < eager ? (lead ? "high" : "eager") : undefined}
								/>
							</li>
						))}
			</ul>
			<a
				href={hrefOf(item)}
				className="a-cover"
				onClick={(event) => {
					// A modified click opens the spark's own page as the browser does.
					if (!plainClick(event)) return
					event.preventDefault()
					onOpen(item.id)
				}}
			>
				<span className="sr-only">{label}</span>
			</a>
		</article>
	)
}
