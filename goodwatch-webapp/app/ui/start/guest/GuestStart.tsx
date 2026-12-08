// A guest's start page (docs/implementation/start-page-redesign.md): one roll in the painted room. The roll's two or
// three tags are the headline, each a button that opens what it can become; the dice rolls another. The roll's titles
// stand as one row of posters: a tap on one only says "I loved this", and from the first loved title on the page
// reads the guest's taste in a few words and recommends from it (ui/start/taste). The intro film is a small button on
// the sofa. Under the stage: How GoodWatch works and Where to start.
//
// The server's HTML shows the deal's first roll (the same for every guest of a cache period); after that the browser
// rolls on its own (roll/useRoll.ts). While the server has no roll yet (its pool is still warming), popular titles
// stand in the results and the page asks for a deal itself.
import { useEffect, useMemo } from "react"
import { ROLL_PLAIN_HUE, type Roll, type TitleRef, titleRef } from "~/domain/start-roll/roll"
import type { StartTitle } from "~/ui/living-room/living-room-data"
import { titlePath } from "~/utils/helpers"
import type { StartBrowseData } from "../browse/browse-data"
import { StartBrowse } from "../browse/StartBrowse"
import { HowItWorksCorner } from "../how/HowItWorksCorner"
import { gradeOfRoll } from "../lighting/grades"
import { RollHero } from "../roll/RollHero"
import { type Love, RollResults, useResultsList } from "../roll/RollResults"
import { RollStage } from "../roll/RollStage"
import { RollTrail } from "../roll/RollTrail"
import { StickyRoll } from "../roll/StickyRoll"
import { GUEST_LAYOUT, RESULTS_HELD, tagKey } from "../roll/roll-model"
import { useOutOfSight } from "../roll/useOutOfSight"
import { useRoll } from "../roll/useRoll"
import { useRollPage } from "../roll/useRollPage"
import { TasteDock } from "../taste/TasteDock"
import { TasteSection } from "../taste/TasteSection"
import { useLoved } from "../taste/useLoved"
import { useRecommendations } from "../taste/useRecommendations"
import { useTaste } from "../taste/useTaste"

const NO_TAGS: Roll["tags"] = []
/** What the results are called while popular titles stand in for a roll. */
const WAITING_ID = "popular"
const WAITING_NAME = "Popular right now"

/** The popular titles as a roll's, for the results while the server has no roll yet. */
const standIns = (titles: readonly StartTitle[]): Roll["titles"] =>
	titles.flatMap((title) =>
		title.poster_path
			? [
					{
						media_type: title.media_type,
						tmdb_id: title.tmdb_id,
						title: title.title,
						release_year: title.release_year ?? null,
						poster_path: title.poster_path,
						score: title.goodwatch_overall_score_normalized_percent ?? null,
						href: titlePath(title.media_type, title.tmdb_id, title.title),
					},
				]
			: [],
	)

export function GuestStart({
	rolls,
	titles,
	browse,
}: {
	/** The server's deal: the first roll with its titles. Empty while its pool warms. */
	rolls: readonly Roll[]
	/** Popular titles, for the room's shelf. */
	titles: readonly StartTitle[]
	browse: StartBrowseData
}) {
	const state = useRoll(rolls, null, { shared: true })
	const page = useRollPage(state, true)
	const roll = state.roll
	const gone = useOutOfSight(true)

	// The loved titles (kept in the guest's own progress, so an account keeps them), and their posters as the toggles.
	const loved = useLoved()
	const love = useMemo<Love>(
		() => ({ isLoved: loved.isLoved, toggle: loved.toggle }),
		[loved.isLoved, loved.toggle],
	)

	// Without a roll yet, popular titles stand in the row.
	const waiting = useMemo<Roll | null>(
		() =>
			roll
				? null
				: {
						id: WAITING_ID,
						media: "all",
						label: WAITING_NAME,
						tags: [],
						hue: ROLL_PLAIN_HUE,
						href: "/discover",
						titles: standIns(titles),
					},
		[roll, titles],
	)
	const list = useResultsList(roll ?? waiting, null, 0, GUEST_LAYOUT, love)
	// A roll made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.roll
	const fill = state.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// The room's shelf: the popular titles, without any the row is showing.
	const shelf = useMemo(() => {
		const shown = new Set((roll?.titles ?? []).map(titleRef))
		return titles.filter((title) => !shown.has(titleRef(title)))
	}, [titles, roll])

	// What the row starts with is never one of the recommendations.
	const shownTitles = list.titles
	const blocked = useMemo<ReadonlySet<TitleRef>>(
		() => new Set(shownTitles.slice(0, RESULTS_HELD).map(titleRef)),
		[shownTitles],
	)
	const taste = useTaste(loved.titles)
	const recs = useRecommendations(loved.titles, blocked, taste)

	const others = useMemo(() => rolls.filter((other) => other.id !== roll?.id), [rolls, roll?.id])
	const name = roll?.label ?? WAITING_NAME
	const trail =
		state.visited.length > 1 ? (
			<RollTrail visited={state.visited} current={roll?.id ?? null} onShow={page.onShow} />
		) : null
	const { Menu } = page.menu
	return (
		<div className="roll-page" data-start-guest="">
			<RollStage
				grade={gradeOfRoll(roll?.tags ?? NO_TAGS)}
				hue={roll?.hue ?? null}
				shelf={shelf}
				guest
			>
				<RollHero
					kicker={roll ? "How about" : "One moment"}
					roll={roll}
					list={null}
					id={roll?.id ?? "none"}
					label={roll ? `How about: ${roll.tags.map((tag) => tag.name).join(" + ")}` : undefined}
					others={others}
					turn={state.turn}
					keptKey={state.kept ? tagKey(state.kept.tag) : null}
					openSlot={page.menu.slot}
					tagsBox={page.tagsBox}
					onTag={page.onTag}
					onTagsNear={page.onTagsNear}
					dice={{
						face: page.face,
						busy: state.busy || !roll,
						note: page.keepNote,
						label: "Roll again",
						onRoll: page.onRoll,
					}}
					intro
				/>
				<div className="roll-wrap roll-results" data-start-obstacle="">
					<RollResults
						list={list}
						layout={GUEST_LAYOUT}
						columns={null}
						guest
						turn={state.turn}
						name={name}
						head={
							<>
								<p className="roll-prompt">Tap the ones you loved</p>
								{/* A wide screen: the rolls so far, beside the paging pills. */}
								{trail ? <div className="roll-head-trail">{trail}</div> : null}
							</>
						}
						link={null}
						// The forward pill is the link to the roll's own page.
						href={roll?.href ?? null}
						empty={null}
					/>
				</div>
				{/* Where the Tab key goes from the results into the dock (taste/TasteDock.tsx). */}
				<span className="taste-dock-door" tabIndex={-1} data-start-dock-door="" />
				{/* Stacked: the rolls so far, under the results. */}
				{trail ? <div className="roll-wrap roll-below">{trail}</div> : null}
			</RollStage>

			{/* The seam and what is under it: the taste band, the recommendations on their own surface. */}
			<TasteSection loved={loved.titles} taste={taste} recs={recs} onRemove={loved.remove} />

			{Menu && roll ? (
				<Menu
					roll={roll}
					slot={page.menu.slot ?? 0}
					anchorRef={page.menu.anchor}
					open={page.menu.slot !== null}
					onClose={page.menu.close}
					onChoose={page.onChoose}
					kept={page.menuKept}
					canKeep={page.menuKept || (!!page.menuTag && state.canKeep(page.menuTag))}
					onToggleKeep={() => page.menuTag && state.toggleKeep(page.menuTag)}
					onRemove={page.onRemove}
				/>
			) : null}

			<StickyRoll
				// Once the row has gone up too, so the bar never stands over posters that are being tapped.
				on={gone.dice && !gone.stage && gone.results}
				name={name}
				tags={roll?.tags ?? NO_TAGS}
				canRoll={gone.dice}
				rollLabel="Roll again"
				dieFace={page.face}
				onRoll={page.onRoll}
			/>

			<TasteDock loved={loved.titles} taste={taste} recs={recs} onRemove={loved.remove} />

			<div className="roll-after">
				<noscript>
					<style>{".roll-love-tap,.roll-prompt{display:none}"}</style>
					{rolls.length > 0 && (
						<nav className="roll-wrap py-6 text-gray-300" aria-label="Browse this deal">
							<h2 className="text-xl font-bold text-white">Explore this deal</h2>
							<p>
								Open a poster to see its ratings and where it streams, or choose a collection to
								browse every movie and show that fits its tags.
							</p>
							<ul className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
								{rolls.map((option) => (
									<li key={option.id}>
										<a className="text-amber-300 underline" href={option.href}>
											{option.label}
										</a>
									</li>
								))}
							</ul>
						</nav>
					)}
				</noscript>
				<HowItWorksCorner />
				<StartBrowse data={browse} />
			</div>
		</div>
	)
}
