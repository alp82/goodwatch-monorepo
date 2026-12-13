// Discover's grid of title cards. The grid is never replaced: titles in both the old and the new list glide to their
// new places, new ones scale in, leaving ones fade out. After For you flips, each moved card shows how far it moved
// ("↑4", "↓2", "↑1.2k" for a title For you brought from far down the sort) for a moment. With reduced motion, only short opacity fades run: MotionConfig alone still let the
// layout glide run, so the grid turns layout animation off itself. With a cast filter, each card is a place the
// characters strip above the results points at (DiscoverRoles.tsx, wrapped around the results in DiscoverPage.tsx).
// While a search runs, the cards dim but stay clickable; the one under the pointer or focus shows at full strength.
import { ArrowDownIcon, ArrowUpIcon } from "@heroicons/react/20/solid"
import { AnimatePresence, type Transition, motion, useReducedMotion } from "framer-motion"
import type { ReactNode } from "react"
import type { TitleCard } from "~/server/title-cards.server"
import { DISCOVER_POSTER_SIZES } from "~/ui/discover/posters"
import { DiscoverCardRole } from "~/ui/discover/DiscoverRoles"
import { compactCount } from "~/ui/filter-bar/labels"
import { SPRING } from "~/ui/filter-bar/motion"
import { HiddenTileContext, useKeptCards } from "~/ui/title-actions/hide-feedback"
import { TitlePosterCard } from "~/ui/title-card/TitlePosterCard"
import { gridPosterPriority } from "~/utils/tmdb-image"
import type { TitleKey } from "~/utils/title-key"

export const DISCOVER_GRID =
	"grid grid-cols-3 gap-2 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 lg:gap-5 xl:grid-cols-6"

const EASE_OUT = [0.22, 1, 0.36, 1] as const
// A new order (filters, sort): a quick glide on a slightly overshooting ease.
const GLIDE: Transition = { duration: 0.26, ease: [0.3, 1.35, 0.55, 1] }
// For you reordering the same titles: a softer spring, so the eye can follow a card to its new place.
const FLIP_GLIDE: Transition = { type: "spring", stiffness: 140, damping: 22 }

export function DiscoverGrid({
	cards: listed,
	exposures,
	reading,
	marks,
	flipping = false,
	dimmed = false,
	children,
}: {
	cards: TitleCard[]
	reading?: string
	exposures?: Map<TitleKey, { listId: string | null; position: number }>
	/**
	 * How far each title moved when For you last flipped (positive: up); null when no marks show. Turned on, it is the
	 * distance in the whole list, which can be thousands of places.
	 */
	marks: Map<TitleKey, number> | null
	/** For you just reordered the list. */
	flipping?: boolean
	/** The cards are for other words than the search now running. */
	dimmed?: boolean
	/** After the last card, for example the hidden-titles cell. */
	children?: ReactNode
}) {
	const reduce = useReducedMotion() ?? false
	// A guest's list reloads on every title mark, without the title just marked Not interested. Its card stays in
	// place, as its "Hidden" tile with Undo, until the list changes after that.
	const { cards, keeper } = useKeptCards(listed)
	return (
		<div className={DISCOVER_GRID}>
			<HiddenTileContext.Provider value={keeper}>
				<AnimatePresence initial={false} mode="popLayout">
					{cards.map((card, index) => {
						const delta = marks?.get(card.key) ?? 0
						const priority = gridPosterPriority(index)
						return (
							<motion.div
								key={card.key}
								data-result-position={index + 1}
								data-reading={dimmed ? "stale" : reading}
								data-exposure={exposures?.get(card.key)?.listId}
								data-page-position={exposures?.get(card.key)?.position}
								layout={reduce ? false : "position"}
								initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
								animate={{
									opacity: 1,
									scale: 1,
									transition: { duration: 0.18, ease: EASE_OUT },
								}}
								exit={
									reduce
										? { opacity: 0, transition: { duration: 0.1 } }
										: { opacity: 0, scale: 0.96, transition: { duration: 0.1 } }
								}
								transition={flipping ? FLIP_GLIDE : GLIDE}
								className="relative"
							>
								{/* A browser requests a lazy image up to 3,000 px ahead, which is ten rows of posters on a
							    phone. A skipped card holds its poster back until it is about one and a half screens away. */}
								{/* The card animates its own opacity, so the dim sits on a wrapper. */}
								<div
									className={`transition-opacity duration-200 ${dimmed ? "opacity-30 hover:opacity-100 focus-within:opacity-100" : ""}`}
								>
									<DiscoverCardRole card={card}>
										<TitlePosterCard
											card={card}
											posterPriority={priority === "lazy" ? "low" : priority}
											posterPaintBeforeScripts={priority === "high"}
											posterSizes={DISCOVER_POSTER_SIZES}
											phoneThumbnail={index >= 3}
											skipOffscreen={priority === "lazy"}
										/>
									</DiscoverCardRole>
								</div>
								<MoveMark delta={delta} reduce={reduce} />
							</motion.div>
						)
					})}
				</AnimatePresence>
			</HiddenTileContext.Provider>
			{children}
		</div>
	)
}

// Sits over the card's top left corner.
function MoveMark({ delta, reduce }: { delta: number; reduce: boolean }) {
	return (
		<div className="pointer-events-none absolute inset-0">
			<AnimatePresence>
				{delta !== 0 && (
					<motion.span
						data-move-mark={delta}
						initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
						animate={{ opacity: 1, scale: 1 }}
						exit={{ opacity: 0 }}
						transition={SPRING}
						className={`absolute top-1.5 left-1.5 z-30 flex h-7 items-center gap-0.5 rounded-full px-2 text-[13px] font-black tabular-nums shadow-lg ring-[3px] ring-gray-900 ${delta > 0 ? "bg-amber-400 text-gray-950" : "bg-gray-700 text-gray-200"}`}
					>
						{delta > 0 ? (
							<ArrowUpIcon className="h-3.5 w-3.5" aria-hidden />
						) : (
							<ArrowDownIcon className="h-3.5 w-3.5" aria-hidden />
						)}
						<span aria-hidden>{compactCount(Math.abs(delta))}</span>
						<span className="sr-only">
							{Math.abs(delta).toLocaleString("en")}
							{delta > 0 ? " places up" : " places down"}
						</span>
					</motion.span>
				)}
			</AnimatePresence>
		</div>
	)
}
