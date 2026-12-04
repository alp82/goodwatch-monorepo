// PROTOTYPE (start page, round 1) - throwaway, never merge.
// Variant z, "Kit check": every piece of the kit on one plain page, guest and member. A data check and the plumbing
// to copy, not a design: the sparks of the deal (label, line, parts, eight posters), a click on one shows its full
// results growing as you scroll, Shuffle deals again, and the Discover link.
import type { CSSProperties } from "react"
import { useState } from "react"
import {
	DiscoverLink,
	EndlessSentinel,
	type MemberVariantProps,
	type Spark,
	SparkPoster,
	type StartVariant,
	type StartVariantProps,
	distinctTitles,
	titleId,
	useMemberData,
	useProtoState,
	useSparkResults,
	useSparks,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Kicker } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import "./z.css"

function Check({ sparks: first, seed, titles, browse, note }: StartVariantProps & { note?: string }) {
	const deal = useSparks(first, seed)
	const [open, setOpen] = useState<string | null>(null)
	const opened = deal.sparks.find((spark) => spark.id === open) ?? null
	const results = useSparkResults(opened?.id ?? null, opened?.titles)
	// Eight posters a spark, none twice on the page.
	const posters = distinctTitles(deal.sparks, 8)
	useProtoState({
		sparks: deal.sparks.length,
		open: opened?.label ?? "none",
		shown: opened ? results.titles.length : 0,
		more: opened ? results.hasMore : false,
	})
	return (
		<div className="pz">
			<Kicker>Kit check</Kicker>
			<PageTitle className="mt-1 text-3xl text-white sm:text-4xl">Find something to watch</PageTitle>
			<p className="mt-2 text-sm text-gray-400">
				{deal.sparks.length} sparks for seed {deal.seed}. {titles.length} shelf titles, Top 10 has{" "}
				{browse.top.movie.length} movies. {note}
			</p>
			<div className="mt-4 flex flex-wrap items-center gap-4">
				<PrimaryButton
					data-pz-shuffle
					onClick={() => {
						setOpen(null)
						deal.shuffle()
					}}
					disabled={deal.loading}
					className="h-10 px-5 text-sm"
				>
					{deal.loading ? "Shuffling" : "Shuffle"}
				</PrimaryButton>
				<DiscoverLink />
				{deal.failed && <span className="text-sm text-red-300">Couldn't shuffle. Try again.</span>}
			</div>

			<ul className="pz-list">
				{deal.sparks.map((spark) => (
					<li
						key={spark.id}
						className="pz-spark"
						data-pz-spark={spark.id}
						style={{ "--hue": spark.hue ?? undefined } as CSSProperties}
					>
						<SparkHead spark={spark} open={open === spark.id} onOpen={() => setOpen(open === spark.id ? null : spark.id)} />
						{open === spark.id ? (
							<>
								<ul className="pz-grid" data-pz-results>
									{results.titles.map((title) => (
										<li key={titleId(title)}>
											<SparkPoster title={title} />
										</li>
									))}
								</ul>
								{results.hasMore && <EndlessSentinel onReach={results.loadMore} />}
								<p className="mt-2 text-sm text-gray-400" aria-live="polite">
									{results.failed
										? "Couldn't load these. Try again."
										: results.loading
											? "Loading more"
											: results.hasMore
												? ""
												: "That's all of them."}
								</p>
							</>
						) : (
							<ul className="pz-row">
								{(posters.get(spark.id) ?? []).map((title) => (
									<li key={titleId(title)}>
										<SparkPoster title={title} />
									</li>
								))}
							</ul>
						)}
					</li>
				))}
			</ul>
		</div>
	)
}

function SparkHead({ spark, open, onOpen }: { spark: Spark; open: boolean; onOpen: () => void }) {
	return (
		<div>
			{spark.because && <p className="text-xs font-semibold text-amber-300">{spark.because}</p>}
			<SectionHeading size="group">
				<button type="button" onClick={onOpen} aria-expanded={open} className="text-left hover:underline">
					{spark.label}
				</button>
			</SectionHeading>
			{spark.line && <p className="text-sm text-gray-300">{spark.line}</p>}
			<p className="mt-1">
				{spark.parts.map((part) => (
					<span
						key={`${part.kind}:${part.key}`}
						className="pz-part"
						title={part.description ?? undefined}
						style={{ "--hue": part.hue ?? undefined } as CSSProperties}
					>
						<i />
						{part.kind}: {part.name}
					</span>
				))}
				<a href={spark.href} className="text-xs font-semibold text-amber-400 hover:text-amber-300">
					Its page
				</a>
			</p>
		</div>
	)
}

function Member({ start, later, ...rest }: MemberVariantProps) {
	const data = useMemberData(start, later)
	const count = (list: { total: number } | null | undefined) =>
		list === undefined ? "on its way" : list === null ? "unread" : String(list.total)
	const note = `Member: ${data.ratings} ratings, tonight ${data.tonight?.card.title ?? "none"}, continue ${count(data.continue)}, wishlist ${count(data.wishlist)}, for you ${count(data.forYou)}, hot ${data.hotOn ? count(data.hot) : "off"}.`
	return <Check {...rest} note={note} />
}

const variant: StartVariant = {
	key: "z",
	name: "Kit check",
	notes: "Plain data check of the kit: sparks, endless results, shuffle. No room. Not a design.",
	Guest: Check,
	Member,
}
export default variant
