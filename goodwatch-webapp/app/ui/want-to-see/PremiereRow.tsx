// Above the Want to See list on My services: the shows that filter hides, because a streaming hint and not an offer has
// them on one of the member's services (docs/streaming-hints.md). One is named and the row is its link; with more, the
// row names the first and opens to all of them.
import { ChevronRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { hintDay } from "~/domain/streaming-hint"
import type { TitleCard } from "~/server/title-cards.server"
import { HintLogo } from "~/ui/streaming-hint/HintMark"
import { PremiereTag } from "~/ui/streaming-hint/PremiereTag"
import { titlePath } from "~/utils/helpers"
import { canonicalMediaTitle, mediaFieldLanguage } from "~/utils/media-presentation"

const BOX = "rounded-xl bg-white/[0.04] ring-1 ring-white/10"
const ROW =
	"flex min-h-12 items-center gap-3 px-3 py-2 text-sm text-gray-300 hover:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-amber-300"

function Words({ card, more = 0 }: { card: TitleCard; more?: number }) {
	const hint = card.streaming_hint
	if (!hint) return null
	const day = hintDay(hint)
	return (
		<>
			<HintLogo hint={hint} className="size-6 rounded-md" />
			<span className="min-w-0 flex-1">
				<b className="font-semibold text-white" lang={mediaFieldLanguage(card)}>
					{card.title}
				</b>{" "}
				is on {hint.service.name}
				{day && (
					<>
						{" "}
						<span className="whitespace-nowrap">from {day}</span>
					</>
				)}
				{more > 0 && (
					<>
						{" "}
						<span className="whitespace-nowrap text-gray-400">· {more} more</span>
					</>
				)}
			</span>
			<PremiereTag />
		</>
	)
}

const pathOf = (card: TitleCard) =>
	titlePath(card.media_type, card.tmdb_id, canonicalMediaTitle(card))

export function PremiereRow({ cards }: { cards: readonly TitleCard[] }) {
	const [first, ...rest] = cards
	if (!first) return null
	if (!rest.length)
		return (
			<Link to={pathOf(first)} prefetch="intent" data-premieres className={`${BOX} ${ROW}`}>
				<Words card={first} />
			</Link>
		)
	return (
		<details data-premieres className={`group/premieres overflow-hidden ${BOX}`}>
			<summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
				<Words card={first} more={rest.length} />
				<ChevronRightIcon
					className="size-5 shrink-0 text-gray-400 transition-transform group-open/premieres:rotate-90"
					aria-hidden
				/>
			</summary>
			<ul className="border-t border-white/10">
				{cards.map((card) => (
					<li key={card.key} className="border-t border-white/5 first:border-t-0">
						<Link to={pathOf(card)} prefetch="intent" className={ROW}>
							<Words card={card} />
						</Link>
					</li>
				))}
			</ul>
		</details>
	)
}
