// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant c, "Pull a thread".
// A followed thread: its posters from the wall first (they glide here, see flip.ts), then everything else on it, in
// the same grid, growing as the visitor scrolls. That is the final result. Beside it (above it on a narrow screen):
// the thread's name and line, its real page, where each of its parts leads on, and the way back to the wall.
import { ArrowLeftIcon, ArrowPathIcon, ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type RefObject, useMemo } from "react"
import { EndlessSentinel, useProtoState, useSparkResults } from "~/prototype/start/kit"
import { Caption } from "~/ui/eyebrow"
import { SectionHeading } from "~/ui/heading"
import { tileText } from "~/ui/start/member/doors"
import { ItemPoster, NoteLine } from "./ItemPoster"
import { type PoolSpark, onwardOf } from "./onward"
import { PLAIN_HUE, type Thread, type WallItem, eyebrowOf, itemOfCard, itemOfTitle } from "./weave"

const hueStyle = (hue: string) => ({ "--c-hue": hue }) as CSSProperties

/** A member's list shows eleven posters and the tile to its page: whole rows at every width. */
const OWN_POSTERS = 11

export function ThreadView({
	thread,
	lead,
	rootRef,
	pool,
	dealing,
	onBack,
	onDeal,
	onOpen,
}: {
	thread: Thread
	/** The thread's posters as they hung on the wall: they lead the grid. */
	lead: readonly WallItem[]
	rootRef: RefObject<HTMLDivElement>
	/** The pool's sparks, for where the thread leads on; null until read. */
	pool: readonly PoolSpark[] | null
	dealing: boolean
	onBack: () => void
	onDeal: () => void
	onOpen: (spark: PoolSpark) => void
}) {
	const door = thread.door
	const results = useSparkResults(door ? null : thread.id, thread.spark?.titles)
	const spark = results.spark ?? thread.spark
	// The wall's own words for the thread stay (a member's taste spark is named after their taste group).
	const label = thread.spark || door ? thread.label : (spark?.label ?? thread.label)
	const line = thread.line ?? spark?.line ?? null
	const hue = door ? thread.hue : (spark?.hue ?? thread.hue)
	const eyebrow =
		spark && !thread.personal ? eyebrowOf(spark.parts.map((part) => part.kind)) : thread.eyebrow
	const href = spark?.href ?? thread.href

	const items = useMemo(() => {
		const rest = door
			? door.titles
					.filter((title) => title.card.poster_path)
					.map((title) => itemOfCard(title.card, title.line ?? null))
			: results.titles.map(itemOfTitle)
		const seen = new Set<string>()
		const all: WallItem[] = []
		for (const item of [...lead, ...rest]) {
			if (seen.has(item.id)) continue
			seen.add(item.id)
			all.push(item)
		}
		return door ? all.slice(0, OWN_POSTERS) : all
	}, [door, lead, results.titles])
	const led = lead.length
	const notes = items.some((item) => item.note)
	// A thread of one part is that part: its name and line already say it, so only where it leads is listed.
	const single = spark?.parts.length === 1
	const onward = useMemo(
		() =>
			spark && pool
				? onwardOf(spark, pool, spark.parts.length > 1 ? 3 : 4).filter(
						(entry) => entry.sparks.length > 0 || (spark.parts.length > 1 && entry.part.description),
					)
				: [],
		[spark, pool],
	)
	useProtoState({
		open: label,
		shown: items.length,
		more: door ? false : results.hasMore,
	})
	const tile = door ? tileText(door, items.length) : null

	return (
		<div ref={rootRef} className="c-thread" style={hueStyle(hue)} data-c-thread-view={thread.id}>
			<aside className="c-panel" aria-label={label}>
				<button type="button" className="c-back" onClick={onBack}>
					<ArrowLeftIcon aria-hidden />
					Back to the wall
				</button>
				<button
					type="button"
					className="c-redeal"
					onClick={onDeal}
					disabled={dealing}
					aria-label="Deal a fresh wall"
					title="Deal a fresh wall"
				>
					<ArrowPathIcon aria-hidden />
					<span>Deal a fresh wall</span>
				</button>
				<Caption className="c-panel-eye">{eyebrow}</Caption>
				{href ? (
					<Link to={href} discover="none" className="c-own-page">
						{door ? `Open ${door.pageName}` : "Its own page"}
						<ArrowRightIcon aria-hidden />
					</Link>
				) : null}
				<SectionHeading className="c-panel-name">{label}</SectionHeading>
				{line ? <p className="c-panel-line">{line}</p> : null}
				{spark?.because && spark.because !== line ? (
					<p className="c-panel-because">{spark.because}</p>
				) : null}
				{onward.length ? (
					<div className="c-onward">
						<p className="c-onward-head">Where it leads</p>
						{onward.map(({ part, sparks, kin }) => (
							<div
								key={`${part.kind}:${part.key}`}
								className="c-part"
								style={hueStyle(part.hue ?? PLAIN_HUE)}
							>
								{single ? null : <p className="c-part-name">{part.name}</p>}
								{single || !part.description ? null : (
									<p className="c-part-desc">{part.description}</p>
								)}
								{kin ? <p className="c-part-kin">{kin}</p> : null}
								{sparks.length ? (
									<ul aria-label={kin ?? `More with ${part.name}`}>
										{sparks.map((other) => (
											<li key={other.id}>
												<button type="button" className="c-more" onClick={() => onOpen(other)}>
													<i aria-hidden />
													<span>{other.label}</span>
												</button>
											</li>
										))}
									</ul>
								) : null}
							</div>
						))}
					</div>
				) : null}
			</aside>

			<div className="min-w-0">
				<ul className="c-grid" data-notes={notes ? "" : undefined}>
					{items.map((item, index) => (
						<li
							key={item.id}
							className="c-cell"
							data-c-id={item.id}
							data-arrive={index >= led ? "" : undefined}
							style={{ "--c-i": Math.min((index - led) % 36, 24) } as CSSProperties}
						>
							<div className="c-lift">
								<ItemPoster item={item} priority={index < 12 ? "eager" : undefined} />
							</div>
							{item.note ? <NoteLine note={item.note} className="c-note" /> : null}
						</li>
					))}
					{door && tile && items.length ? (
						<li className="c-cell" data-arrive="" style={{ "--c-i": items.length - led } as CSSProperties}>
							<div className="c-lift">
								<Link to={door.href} discover="none" className="c-tile">
									<ArrowRightIcon aria-hidden />
									<b>{tile.top}</b>
									<span>{tile.sub}</span>
								</Link>
							</div>
						</li>
					) : null}
				</ul>
				{!door && results.hasMore ? <EndlessSentinel onReach={results.loadMore} margin="700px" /> : null}
				<p className="c-status" aria-live="polite">
					{door
						? door.pending
							? "On its way"
							: items.length
								? ""
								: (door.strip?.title ?? "Nothing here yet.")
						: results.failed
							? "Couldn't load these. Go back to the wall and try again."
							: results.loading
								? "Loading more"
								: results.hasMore
									? ""
									: "That's all of them."}
				</p>
			</div>
		</div>
	)
}
