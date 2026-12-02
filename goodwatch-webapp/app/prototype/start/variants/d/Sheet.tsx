// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant d: what a chosen card opens.
//
// The hand's row (every card of the hand by name, to hop between them, and the dice) and under it the sheet: the
// chosen card as its heading, then the spark's whole list, growing as the visitor scrolls. The row pins under the
// site's header while the list scrolls, so another card or a fresh hand is always one press away.
import { ArrowRightIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, type RefObject, useEffect, useRef, useState } from "react"
import {
	EndlessSentinel,
	type Spark,
	SparkPoster,
	type UseSparkResults,
	titleId,
	useProtoState,
} from "~/prototype/start/kit"
import { PrimaryButton, primaryButtonClass } from "~/ui/button/PrimaryButton"
import { FOLLOW_PHONE_BAR, STICKY_BAR } from "~/ui/layers"
import { WRAP } from "~/ui/watch-next/style"
import type { SizeRule } from "~/utils/tmdb-image"
import { Die, faceOf, isPlainClick } from "./Card"
import { AUTO_TITLES, PLAIN, kickerOf, lineOf, wordsOf } from "./model"

/** A poster's drawn width in the sheet's grid: 3, 4, 5 and 6 across. */
const GRID_SIZES: SizeRule[] = [
	["(min-width: 1280px)", "184px"],
	["(min-width: 1024px)", "15vw"],
	["(min-width: 768px)", "18vw"],
	["(min-width: 640px)", "22vw"],
	[null, "30vw"],
]

export function Open({
	box,
	hand,
	chosen,
	results,
	turn,
	busy,
	onChoose,
	onClose,
	onDeal,
}: {
	box: RefObject<HTMLDivElement>
	hand: readonly Spark[]
	chosen: Spark
	/** The chosen spark's list, as far as it is loaded. */
	results: UseSparkResults
	turn: number
	busy: boolean
	onChoose: (spark: Spark) => void
	onClose: () => void
	onDeal: () => void
}) {
	// The chosen card's name stays in sight in the row on a narrow screen.
	const tabs = useRef<HTMLUListElement>(null)
	useEffect(() => {
		const row = tabs.current
		const on = row?.querySelector<HTMLElement>("[aria-current]")
		if (!row || !on) return
		const left = on.offsetLeft - 12
		const right = on.offsetLeft + on.offsetWidth + 12
		if (left < row.scrollLeft) row.scrollLeft = left
		else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth
	}, [chosen.id])
	const line = lineOf(chosen)
	return (
		<div
			ref={box}
			className={`d-open ${WRAP}`}
			data-d-open=""
			style={{ "--d-hue": chosen.hue ?? PLAIN } as CSSProperties}
			onKeyDown={(event) => {
				if (event.key !== "Escape" || event.defaultPrevented) return
				event.preventDefault()
				onClose()
			}}
		>
			<div className={`d-bar-stick ${STICKY_BAR} ${FOLLOW_PHONE_BAR}`}>
				<nav className="d-bar" aria-label="Tonight's hand">
					<ul className="d-tabs" ref={tabs}>
						{hand.map((spark) => {
							const on = spark.id === chosen.id
							return (
								<li key={spark.id}>
									<a
										href={spark.href}
										className="d-tab"
										data-d-tab={spark.id}
										aria-current={on ? "true" : undefined}
										style={{ "--d-hue": spark.hue ?? PLAIN } as CSSProperties}
										onClick={(event) => {
											if (!isPlainClick(event)) return
											event.preventDefault()
											if (!on) onChoose(spark)
										}}
									>
										<i aria-hidden />
										{spark.label}
									</a>
								</li>
							)
						})}
					</ul>
					<button
						type="button"
						className={primaryButtonClass("outline", "d-bar-deal")}
						data-d-deal-bar=""
						onClick={onDeal}
						aria-busy={busy || undefined}
					>
						<Die key={turn} face={faceOf(turn)} />
						<span>Deal again</span>
					</button>
				</nav>
			</div>

			<section className="d-sheet" aria-labelledby="d-sheet-name">
				<div aria-hidden className="d-sheet-light" />
				<div key={chosen.id} className="d-sheet-in">
					<header className="d-sheet-head">
						<div className="d-sheet-words" data-d-words="">
							<p className="d-sheet-kicker" {...(chosen.personal ? { "data-own": "" } : {})}>
								<i aria-hidden />
								{kickerOf(chosen)}
							</p>
							<h2 id="d-sheet-name" className="d-sheet-name font-display">
								{chosen.label}
							</h2>
							{line ? (
								<p className="d-sheet-line">{line}</p>
							) : (
								<p className="d-card-parts d-sheet-parts">
									{wordsOf(chosen).map((part) => (
										<span
											key={`${part.kind}:${part.key}`}
											title={part.description ?? undefined}
											style={{ "--d-hue": part.hue ?? PLAIN } as CSSProperties}
										>
											<i aria-hidden />
											{part.name}
										</span>
									))}
								</p>
							)}
						</div>
						<div className="d-sheet-links">
							<a href={chosen.href} className="d-link group" data-d-own-page="">
								<span className="max-sm:hidden">Its own page</span>
								<span className="sm:hidden">Its page</span>
								<ArrowRightIcon aria-hidden className="h-4 w-4" />
							</a>
							<button type="button" className="d-close" onClick={onClose} aria-label="Close and show the hand">
								<XMarkIcon aria-hidden className="h-5 w-5" />
							</button>
						</div>
					</header>
					<Results spark={chosen} results={results} />
				</div>
			</section>
		</div>
	)
}

function Results({ spark, results }: { spark: Spark; results: UseSparkResults }) {
	// The list grows by itself up to here; past it, a button asks (the page under the sheet stays in reach).
	const [upTo, setUpTo] = useState(AUTO_TITLES)
	const auto = results.hasMore && results.titles.length < upTo
	useProtoState({ shown: results.titles.length, more: results.hasMore })
	return (
		<>
			<ul className="d-grid" data-d-grid="">
				{results.titles.map((title, i) => (
					<li key={titleId(title)}>
						<SparkPoster title={title} sizes={GRID_SIZES} priority={i < 6 ? "eager" : undefined} />
					</li>
				))}
			</ul>
			{auto && !results.failed && <EndlessSentinel onReach={results.loadMore} margin="700px" />}
			<div className="d-more" aria-live="polite">
				{results.failed ? (
					<>
						<span>Couldn't load more of these.</span>
						<PrimaryButton variant="outline" className="h-10 px-5 text-sm" onClick={results.loadMore}>
							Try again
						</PrimaryButton>
					</>
				) : results.hasMore && !auto && !results.loading ? (
					<PrimaryButton
						variant="outline"
						className="h-10 px-5 text-sm"
						data-d-more=""
						onClick={() => {
							setUpTo(results.titles.length + AUTO_TITLES)
							results.loadMore()
						}}
					>
						Show more
					</PrimaryButton>
				) : results.hasMore ? (
					<span>Loading more</span>
				) : (
					<span>That's all of them.</span>
				)}
				<a href={spark.href} className="d-link group">
					{spark.label} on its own page
					<ArrowRightIcon aria-hidden className="h-4 w-4" />
				</a>
			</div>
		</>
	)
}
