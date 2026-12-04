// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3, "Row, taste, row": the top row.
// What was rolled, as ONE row: a rail of the spark's titles, seven in sight on a wide screen (three on a phone), its
// arrows stepping a whole view. Every poster is a love toggle, and a loved one is marked where it stands (the amber
// ring and the heart): this row is "what you loved", there is no second place for it. Titles loved in earlier rolls
// stand at the row's left (Earlier.tsx), so every loved title is always in this one line.
// On the row's top edge: what a tap does, and "Show all" (the spark's own page, the one way to its whole list).
import { ArrowRightIcon, HeartIcon, InformationCircleIcon } from "@heroicons/react/20/solid"
import { ChevronLeftIcon } from "@heroicons/react/24/outline"
import { ChevronRightIcon } from "@heroicons/react/24/solid"
import type { CSSProperties } from "react"
import { type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"
import { useRailNav } from "~/ui/start/browse/Rail"
import { Earlier } from "./Earlier"
import type { List } from "./Results"
import { RAIL_TITLES } from "./model"

const at = (i: number) => ({ "--i": i }) as CSSProperties

export function TopRow({
	list,
	turn,
	name,
	href,
	loved,
	earlier,
	onRemove,
	onHot,
}: {
	list: List
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called, for screen readers. */
	name: string
	/** The spark's own page. */
	href: string | null
	/** What is loved (the row's own loved posters start threads). */
	loved: ReadonlySet<RecKey>
	/** Loved in earlier rolls and not in this row, oldest first. */
	earlier: readonly SparkTitle[]
	onRemove: (title: SparkTitle) => void
	/** A pointer or the focus is on a loved title (its threads light up). */
	onHot: (key: RecKey | null) => void
}) {
	const nav = useRailNav()
	const cards = list.cards.slice(0, RAIL_TITLES)
	return (
		<>
			<div className="z3-bar">
				<p className="z3-prompt" data-z3-prompt>
					<HeartIcon aria-hidden className="z3-prompt-heart" />
					<span>
						<span className="z3-prompt-lead">Seen any of these? </span>
						<b>Tap the ones you loved.</b>
					</span>
					<span className="z3-prompt-more">
						<InformationCircleIcon aria-hidden />
						opens a title
					</span>
				</p>
				{href ? (
					<a href={href} className="z3-all" data-z3-page>
						Show all
						<ArrowRightIcon aria-hidden />
					</a>
				) : null}
			</div>
			<div className="z3-row1" {...(earlier.length ? { "data-z3-with-earlier": "" } : {})}>
				<Earlier titles={earlier} onRemove={onRemove} onHot={onHot} />
				<div className="z3-rail">
					<ul
						key={list.id}
						ref={nav.ref}
						className="z3-track"
						aria-label={name}
						aria-busy={list.loading || undefined}
						data-z3-grid={list.id}
						data-z3-clip=""
						{...(turn > 0 ? { "data-roll": turn } : {})}
					>
						{cards.map((card, i) => {
							const title = list.titles[i]
							const key = title ? recKey(title) : null
							const on = !!key && loved.has(key)
							return (
								<li
									key={card.key}
									style={at(i)}
									data-z3-from={on && key ? key : undefined}
									onPointerEnter={on && key ? (event) => event.pointerType === "mouse" && onHot(key) : undefined}
									onPointerLeave={on ? (event) => event.pointerType === "mouse" && onHot(null) : undefined}
									onFocus={on && key ? () => onHot(key) : undefined}
									onBlur={on ? () => onHot(null) : undefined}
								>
									{card.draw(i)}
								</li>
							)
						})}
					</ul>
					<button
						type="button"
						aria-label={`Previous: ${name}`}
						disabled={nav.atStart}
						onClick={() => nav.step(-1)}
						className="sb-arrow z3-arrow z3-prev"
					>
						<ChevronLeftIcon aria-hidden />
					</button>
					<button
						type="button"
						aria-label={`Next: ${name}`}
						disabled={nav.atEnd}
						onClick={() => nav.step(1)}
						className="sb-arrow z3-arrow z3-next"
					>
						<ChevronRightIcon aria-hidden />
					</button>
				</div>
			</div>
		</>
	)
}
