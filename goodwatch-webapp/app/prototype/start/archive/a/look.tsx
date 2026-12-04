// PROTOTYPE (start page, round 1, variant a "The wall") - throwaway, never merge.
// What a tile says and how its kind looks, shared by the wall's tile and the panel it grows into. Each kind has a
// look of its own, so the wall isn't a grid of identical cards:
// - a mood, theme or style: its hue as light from the top edge (never over a poster);
// - a trope: its name set like a marked phrase, and on the wall the posters come first;
// - an era: the decade in big outlined numerals;
// - a mix: its ingredients as stacked dots and names, an edge blending their hues;
// - a genre or a place: plain;
// - a member's own (their lists, and sparks from their taste): the lamp's amber.
import type { CSSProperties, ReactNode } from "react"
import type { Spark, SparkPart } from "~/prototype/start/kit"
import { SparkPoster } from "~/prototype/start/kit"
import { TitlePosterCard } from "~/ui/title-card/TitlePosterCard"
import type { SizeRule } from "~/utils/tmdb-image"
import type { DoorKey } from "~/ui/start/member/doors"
import type { TilePoster, WallItem } from "./layout"

export type Look = "yours" | "feel" | "trope" | "era" | "mix" | "plain"

const AMBER = "#fbbf24"
const NO_HUE = "rgb(255 255 255 / 0.3)"

export function lookOf(item: WallItem): Look {
	if (item.type === "list" || item.spark.personal) return "yours"
	const kind = item.spark.kind
	if (kind === "mood" || kind === "theme" || kind === "style") return "feel"
	if (kind === "trope") return "trope"
	if (kind === "era") return "era"
	if (kind === "mix") return "mix"
	return "plain"
}

export const labelOf = (item: WallItem) => (item.type === "spark" ? item.spark.label : item.door.label)
export const lineOf = (item: WallItem) => (item.type === "spark" ? item.spark.line : item.door.note)
export const hrefOf = (item: WallItem) => (item.type === "spark" ? item.spark.href : item.door.href)
export const hueOf = (item: WallItem) =>
	lookOf(item) === "yours" ? AMBER : item.type === "spark" ? item.spark.hue : null

const KIND_WORD: Record<Spark["kind"], string> = {
	mix: "Mix",
	trope: "Trope",
	mood: "Mood",
	theme: "Theme",
	style: "Style",
	genre: "Genre",
	era: "Era",
	place: "Place",
}

/** A member's lists, each named as theirs in its own words. */
const YOURS: Record<DoorKey, string> = {
	continue: "Your shows",
	wishlist: "Your list",
	forYou: "Your taste",
	hot: "Right now",
}

/** The tile's colors as CSS variables: its hue, and the edge (a mix blends its ingredients' hues). */
export function hueStyle(item: WallItem): CSSProperties {
	const hue = hueOf(item)
	const look = lookOf(item)
	const parts = item.type === "spark" ? item.spark.parts : []
	const edge =
		look === "mix" && parts.length > 1
			? `linear-gradient(90deg, ${parts.map((part) => part.hue ?? NO_HUE).join(", ")})`
			: (hue ?? NO_HUE)
	return { "--a-hue": hue ?? "rgb(255 255 255 / 0.5)", "--a-edge": edge } as CSSProperties
}

/** An ingredient's dot in its own color (gray for a genre, an era, a place). */
export function Dot({ part }: { part: Pick<SparkPart, "hue"> }) {
	return <i aria-hidden className="a-dot" style={{ background: part.hue ?? NO_HUE }} />
}

/** The small line above a tile's name: what kind of thing it is, or why it is the member's. */
export function Eyebrow({ item }: { item: WallItem }) {
	if (item.type === "list") return <p className="a-eye a-eye--yours">{YOURS[item.door.key]}</p>
	const spark = item.spark
	// An era's name starts with its own small line ("Movies from the"), over the decade.
	if (lookOf(item) === "era" && eraOf(item)) return null
	if (spark.personal)
		return <p className="a-because">{spark.because ?? "From your taste"}</p>
	if (spark.kind === "mix")
		return (
			<p className="a-eye">
				<span aria-hidden className="a-dots">
					{spark.parts.map((part) => (
						<Dot key={`${part.kind}:${part.key}`} part={part} />
					))}
				</span>
				<span className="a-eye-text">{spark.parts.map((part) => part.name).join(" + ")}</span>
			</p>
		)
	return (
		<p className="a-eye">
			{spark.hue ? <Dot part={spark} /> : null}
			<span className="a-eye-text">{KIND_WORD[spark.kind]}</span>
		</p>
	)
}

/** "1970s" when the spark is one decade and its name ends with it ("Movies from the 1970s"). */
function eraOf(item: WallItem): string | null {
	if (item.type !== "spark") return null
	const decade = item.spark.parts.find((part) => part.kind === "era")?.name
	return decade && item.spark.label.endsWith(decade) ? decade : null
}

/** The tile's name, set the way its kind is: a trope as a marked phrase, an era as its decade in big numerals. */
export function Name({ item }: { item: WallItem }): ReactNode {
	const label = labelOf(item)
	const look = lookOf(item)
	if (look === "trope") return <span className="a-mark">{label}</span>
	if (look === "era") {
		const decade = eraOf(item)
		if (decade)
			return (
				<>
					<span className="a-era-pre">{label.slice(0, -decade.length).trim()}</span>{" "}
					<span className="a-era-num">{decade}</span>
				</>
			)
	}
	return label
}

/** An ingredient list in one line: "Cozy · Family · Animated", each with its dot. */
export function PartsLine({ parts }: { parts: readonly SparkPart[] }) {
	return (
		<p className="a-partsline">
			{parts.map((part) => (
				<span key={`${part.kind}:${part.key}`}>
					<Dot part={part} />
					{part.name}
				</span>
			))}
		</p>
	)
}

/** The ingredients with what each one means: the lead tile's and the open panel's. */
export function PartsList({ parts, className = "" }: { parts: readonly SparkPart[]; className?: string }) {
	if (!parts.length) return null
	return (
		<ul className={`a-parts ${className}`}>
			{parts.map((part) => (
				<li key={`${part.kind}:${part.key}`}>
					<Dot part={part} />
					<span>
						<b>{part.name}</b>
						{part.description ? <span className="a-parts-what">{part.description}</span> : null}
					</span>
				</li>
			))}
		</ul>
	)
}

/** A wall tile's posters sit at 124 to 150 px; the open results the same. */
export const POSTER_SIZES: SizeRule[] = [
	["(min-width: 1200px)", "148px"],
	["(min-width: 520px)", "140px"],
	[null, "118px"],
]

/** The site's poster card for a tile's title: a spark's title, or a member's own title card. */
export function PosterCard({
	poster,
	priority,
	live,
}: {
	poster: TilePoster
	priority?: "eager" | "high"
	/** In the open results: the card's own actions and link work. On the wall the tile is the one target. */
	live: boolean
}) {
	if (poster.type === "spark")
		return (
			<SparkPoster
				title={poster.title}
				sizes={POSTER_SIZES}
				priority={priority}
				{...(live ? {} : { actions: false as const })}
			/>
		)
	return (
		<TitlePosterCard
			card={poster.entry.card}
			phoneThumbnail
			posterSizes={POSTER_SIZES}
			posterPriority={priority}
			{...(live ? {} : { actions: false as const })}
		/>
	)
}
