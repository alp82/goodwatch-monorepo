// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant r: a guest's ways on, under the two rows.
// - `Others`: while the visitor is picking and the roll shows little they know: "Don't know these? Roll again or pick
//   favorites". "Pick favorites" opens one row of famous titles (the kit's demo tastes, a title of each in turn), each
//   a love toggle like the posters above; what is loved there sorts the list above just the same.
// - `Beyond`: from two loved titles, a slim strip: "Beyond <the spark's tags>: picks from everything". It opens a row
//   of the kit's recommendations across the whole catalog (each with its match and the loved title it comes from),
//   and today's sign-up nudge (the frame of ui/start/spotlight/ForYouPanel's "Make these recommendations yours", as an
//   outline: the dice is the view's one amber fill).
import { ChevronDownIcon, FingerPrintIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, useEffect, useId, useMemo, useState } from "react"
import {
	LovePoster,
	type RecsInput,
	type Spark,
	SparkPoster,
	type SparkTitle,
	fetchRecs,
	recKey,
	useRecs,
} from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Rail, useRailNav } from "~/ui/start/browse/Rail"
import type { SizeRule } from "~/utils/tmdb-image"
import { BEYOND_FROM, FAVORITES, type Taste, joinNames } from "./taste"

const ROW_SIZES: SizeRule[] = [
	["(min-width: 768px)", "132px"],
	[null, "112px"],
]
const PICKS = 14

function Favorites({ taste, onDone }: { taste: Taste; onDone: () => void }) {
	const nav = useRailNav()
	return (
		<div className="r-fav" data-r-favorites="">
			<div className="r-fav-head">
				<p>
					<b>Famous ones.</b> Tap any you have seen and loved.
				</p>
				<button type="button" className="r-text" data-r-fav-done="" onClick={onDone}>
					Done
				</button>
			</div>
			<Rail nav={nav} name="Famous titles to love" className="r-row">
				{FAVORITES.map((title) => (
					<li key={recKey(title)} className="r-row-card">
						<LovePoster title={title} loved={taste.isLoved(title)} onToggle={() => taste.toggle(title)} />
					</li>
				))}
			</Rail>
		</div>
	)
}

/** "Don't know these?": only while the visitor is picking and has loved less than the picks from everything need. */
export function Others({ taste, onRoll }: { taste: Taste; onRoll: () => void }) {
	const [open, setOpen] = useState(false)
	const picking = taste.picking
	useEffect(() => {
		if (!picking) setOpen(false)
	}, [picking])
	if (!picking) return null
	if (open) return <Favorites taste={taste} onDone={() => setOpen(false)} />
	if (taste.loved.length >= BEYOND_FROM) return null
	return (
		<p className="r-others" data-r-others="">
			Don't know these?{" "}
			<button type="button" className="r-text" data-r-others-roll="" onClick={onRoll}>
				Roll again
			</button>{" "}
			or{" "}
			<button type="button" className="r-text" data-r-others-pick="" onClick={() => setOpen(true)}>
				pick favorites
			</button>
		</p>
	)
}

/** The picks from everything, and the nudge. `above`: the titles the two rows show, never picked again here. */
export function Beyond({
	taste,
	spark,
	above,
}: {
	taste: Taste
	spark: Spark | null
	above: readonly SparkTitle[]
}) {
	const [open, setOpen] = useState(false)
	const id = useId()
	const nav = useRailNav()
	const enough = taste.loved.length >= BEYOND_FROM
	const input = useMemo<RecsInput>(
		() => ({ loved: taste.loved, count: PICKS, exclude: above.map(recKey) }),
		[taste.loved, above],
	)
	const recs = useRecs(open && enough ? input : { loved: [] })
	if (!enough) return null
	const tags = spark?.parts.length ? joinNames(spark.parts.map((part) => part.name)) : "this roll"
	const warm = () => {
		if (!open) void fetchRecs(input).catch(() => {})
	}
	return (
		<section className="r-beyond" aria-label="Picks from everything" data-r-beyond={open ? "open" : "closed"}>
			<button
				type="button"
				className="r-beyond-bar"
				aria-expanded={open}
				aria-controls={id}
				data-r-beyond-bar=""
				onPointerEnter={warm}
				onFocus={warm}
				onClick={() => setOpen(!open)}
			>
				<FingerPrintIcon aria-hidden className="r-beyond-print" />
				<span className="r-beyond-words">
					<b>Beyond {tags}:</b> picks from everything
				</span>
				<ChevronDownIcon aria-hidden className="r-beyond-chev" />
			</button>
			{open && (
				<div id={id} className="r-beyond-body">
					{recs.titles.length > 0 ? (
						<Rail nav={nav} name="Picks from everything" className="r-row">
							{recs.titles.map((title, i) => (
								<li key={recKey(title)} className="r-row-card" style={{ "--i": i } as CSSProperties}>
									<SparkPoster
										title={title}
										sizes={ROW_SIZES}
										maxWidth={160}
										match={title.match}
										matchReasons={title.reasons}
									/>
									<p className="r-because" title={title.because}>
										{title.because}
									</p>
								</li>
							))}
						</Rail>
					) : recs.failed ? (
						<p className="r-beyond-note">Couldn't read your picks just now. Close and open this again.</p>
					) : recs.loading ? (
						<ul aria-hidden className="r-row r-row-wait">
							{Array.from({ length: 9 }, (_, i) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders
								<li key={i} className="r-row-card">
									<div className="r-blank" />
								</li>
							))}
						</ul>
					) : (
						<p className="r-beyond-note">Nothing left to pick for these. Love one more and look again.</p>
					)}
					<Link to="/sign-up" discover="none" className="fy-save r-nudge" data-r-nudge="">
						<div>
							<h3>Keep this taste</h3>
							<p>An account keeps it and sorts every page for you.</p>
						</div>
						<span className={primaryButtonClass("outline", "r-nudge-cta")}>
							Create an account <span aria-hidden>→</span>
						</span>
					</Link>
				</div>
			)}
		</section>
	)
}
