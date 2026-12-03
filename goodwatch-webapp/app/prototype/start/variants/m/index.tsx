// PROTOTYPE (start page, round 3) - throwaway, never merge.
// Variant m, "Tonight I want": the tags are the headline.
//
// - Base: variant h (the centered title card over the big painted room). Here the title card is one large sentence
//   built from the spark's two or three tags (phrase.ts): "Tonight: a trippy movie with an unreliable narrator".
//   The sentence is the page's H1. Every tag is a large word in its own color with its kind under it; pressing a
//   word opens what it can become (the kit's tag choices: only blends with real titles), its own kind first; the
//   small lock under a word keeps it while rolling. A spark of two can take a third tag (the plus).
// - Under the sentence stands the spark's answer: its hand-written name where that says more than the sentence
//   does, and its line. Then the amber dice, which rolls the whole sentence: each new word on its own reel, landing
//   from left to right.
// - The room is framed on its nook (Stage.tsx, m.css): the window and the sofa sit high, the bookcases at the
//   sides go over into night. The spark's list starts higher than in h, as one sideways row on the floor (a full
//   view a step); under the row, "Show all" opens the rest in place, beside the spark's own page. So How GoodWatch
//   works and Where to start come right after the first screen.
// - A guest's quiz is the row's second, quieter tab: "Tap three you loved" swaps the row for the kit's quiz card,
//   over the same titles. A member has their lists as the pill group on top (as in h) and no quiz.
import {
	ArrowRightIcon,
	ArrowUturnLeftIcon,
	ChevronDownIcon,
	HeartIcon,
	PlusIcon,
} from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	QuizCard,
	type Spark,
	type SparkPart,
	type StartVariant,
	type StartVariantProps,
	type TagChoice,
	sparkOfChoice,
	useMemberData,
	useProtoState,
	useQuiz,
} from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Kicker } from "~/ui/eyebrow"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, type DoorKey, type Strip, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Dice, Die } from "./Dice"
import { Menu, type MenuAt } from "./Menu"
import { Reel } from "./Reel"
import { FloorRail, type Freeze, GridBelow, railCount, useInSight, useList, useRailWindow } from "./Results"
import { Sentence } from "./Sentence"
import { Stage } from "./Stage"
import { addressOf, faceOf, gradeOf, reducedMotion } from "./model"
import { nameAdds, sentenceOf, sentenceText } from "./phrase"
import { samePart, useRoll } from "./useRoll"
import "./m.css"

/** What stands under the headline: the spark's name where it adds something, and its line. */
type Answer = { id: string; name: string | null; line: string }

const answer = (value: Answer) => (
	<p className="m-line-text">
		{value.name ? <b>{/[.!?]$/.test(value.name) ? value.name : `${value.name}.`} </b> : null}
		{value.line}
	</p>
)

/** What a member's list says when it is short or empty, and where to go. */
function Note({ strip, wide }: { strip: Strip; wide?: boolean }) {
	return (
		<div className={wide ? "m-note m-note-wide" : "m-note"}>
			<div className="min-w-0 flex-1">
				<p className="text-sm font-bold text-white sm:text-[15px]">{strip.title}</p>
				{strip.body ? <p className="mt-0.5 text-sm text-gray-400">{strip.body}</p> : null}
			</div>
			{strip.ctas.length ? (
				<div className="flex flex-wrap gap-2">
					{strip.ctas.map((cta) => (
						<Link
							key={cta.href}
							to={cta.href}
							discover="none"
							className="inline-flex h-9 shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold text-gray-200 ring-1 ring-inset ring-white/15 outline-none hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
						>
							{cta.label}
						</Link>
					))}
				</div>
			) : null}
		</div>
	)
}

function Page({
	sparks,
	seed,
	titles,
	browse,
	member,
}: StartVariantProps & { member: MemberStartData | null }) {
	const [params] = useSearchParams()
	const freeze: Freeze = useRef<(() => void) | null>(null)
	const roll = useRoll(sparks, params.get("spark"), freeze)
	const viewer = usePathViewer()
	const page = useRef<HTMLDivElement>(null)

	// A member's own lists, in the doors' usual order (the ones with titles first), fixed from the first render.
	const doors = useMemo(() => (member ? doorsOf(member, viewer) : []), [member, viewer])
	const [doorOrder] = useState(() => orderDoors(doors).map((door) => door.key))
	const [open, setOpen] = useState<{ door: DoorKey | null; turns: number }>(() => {
		const asked = params.get("door")
		return { door: doors.find((door) => door.key === asked)?.key ?? null, turns: 0 }
	})
	const door = doors.find((d) => d.key === open.door) ?? null
	const turn = roll.turn + open.turns

	// The list on show: one row on the floor; "Show all" opens the rest of it under the room.
	const list = useList(roll.spark, door)
	const win = useRailWindow(list.id)
	const [below, gridInSight] = useInSight()
	const [all, setAll] = useState(false)
	const inRow = railCount(list, win, all && gridInSight)

	// The spark on show. One made by hand comes without its tags' descriptions: the first page of its list brings
	// them.
	const spark = useMemo(() => {
		const rolled = roll.spark
		const read = list.spark
		if (!rolled || !read || read.id !== rolled.id) return rolled
		return {
			...rolled,
			parts: rolled.parts.map((part) => ({
				...part,
				description: part.description ?? read.parts.find((p) => samePart(p, part))?.description ?? null,
			})),
		}
	}, [roll.spark, list.spark])
	const said = useMemo(() => (spark ? sentenceOf(spark.media, spark.parts) : null), [spark])

	const words: Answer = useMemo(() => {
		if (door) return { id: `door:${door.key}`, name: null, line: door.note }
		if (!spark || !said) return { id: "none", name: null, line: "The dice are warming up." }
		const name = spark.personal
			? (spark.because ?? null)
			: nameAdds(spark.label, said, spark.parts)
				? spark.label
				: null
		return { id: spark.id, name, line: spark.line ?? "" }
		// A door's words are fixed by its key; a spark's by its id.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [door?.key, spark?.id, said])

	// A word's menu: where it hangs, and for which tag.
	const [menu, setMenu] = useState<MenuAt | null>(null)
	const closeMenu = useCallback(() => {
		setMenu((was) => {
			if (was)
				page.current?.querySelector<HTMLElement>(`[data-m-word="${was.slot}"]`)?.focus({ preventScroll: true })
			return null
		})
	}, [])
	const onOpen = (slot: number | "add", word: HTMLElement) => {
		const box = page.current
		if (!box) return
		if (menu?.slot === slot) return setMenu(null)
		const at = word.getBoundingClientRect()
		const within = box.getBoundingClientRect()
		const half = Math.min(560, within.width - 32) / 2
		const middle = at.left + at.width / 2 - within.left
		const under = slot === "add" ? 10 : 28
		setMenu({
			slot,
			x: Math.min(within.width - half - 16, Math.max(half + 16, middle)),
			y: at.bottom - within.top + under,
			// As tall as the screen leaves under the word.
			room: Math.max(260, window.innerHeight - at.bottom - under - 16),
		})
	}
	// Another spark: the menu belonged to the one before.
	const sparkId = spark?.id
	useEffect(() => setMenu(null), [sparkId, open.door])

	// A guest's floor: the spark's results, or the quiz over the same titles.
	const quiz = useQuiz()
	const [floor, setFloor] = useState<"results" | "quiz">("results")
	const quizOn = !member && floor === "quiz" && !door

	const toTop = () => {
		if (window.scrollY > 60)
			window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" })
	}
	const showDoor = (key: DoorKey | null) => {
		if (key === open.door) return
		freeze.current?.()
		setAll(false)
		setOpen((was) => ({ door: key, turns: was.turns + 1 }))
	}
	const onRoll = () => {
		toTop()
		setAll(false)
		// A roll from one of the member's lists leaves the list: the spark that comes is the page again.
		if (open.door) setOpen((was) => ({ door: null, turns: was.turns }))
		roll.roll()
	}
	const onPick = (choice: Omit<TagChoice, "part" | "written">) => {
		setMenu(null)
		setAll(false)
		roll.show(sparkOfChoice(choice))
	}

	// The address carries the roll, without a navigation: nothing is read again.
	useEffect(() => {
		if (!sparkId) return
		const address = addressOf(window.location.search, { seed, spark: sparkId, door: open.door })
		if (address !== window.location.search)
			window.history.replaceState(window.history.state, "", address + window.location.hash)
	}, [sparkId, open.door, seed])

	// The roll again, in reach once the dice has scrolled away.
	const [away, setAway] = useState(false)
	useEffect(() => {
		const dice = document.querySelector("[data-m-dice]")
		if (!dice || typeof IntersectionObserver === "undefined") return
		const observer = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting), {
			rootMargin: "-64px 0px 0px 0px",
		})
		observer.observe(dice)
		return () => observer.disconnect()
	}, [])

	// The room's shelf: the member's own titles, or today's, without any the list is showing (a member's list on
	// show leaves the shelf to their other lists).
	const rolled = roll.spark
	const shelf = useMemo(() => {
		const every = member
			? memberShelf(
					{
						wishlist: door?.key === "wishlist" ? null : member.wishlist,
						continue: door?.key === "continue" ? null : member.continue,
						forYou: door?.key === "forYou" ? null : member.forYou,
					},
					titles,
				)
			: titles
		const shown = new Set(
			door
				? door.titles.map((t) => `${t.card.media_type}:${t.card.tmdb_id}`)
				: (rolled?.titles ?? []).map((t) => `${t.media_type}:${t.tmdb_id}`),
		)
		return every.filter((t) => !shown.has(`${t.media_type}:${t.tmdb_id}`))
		// The door's titles only change when its list arrives.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [member, titles, rolled, door?.key, door?.pending])

	const hold = door ? null : roll.hold
	const kept: SparkPart | null = (hold && spark?.parts.find((part) => samePart(part, hold.part))) || null
	const name = door ? door.label : (spark?.label ?? "Find something to watch")

	useProtoState({
		sentence: said ? sentenceText(said) : "none",
		spark: spark?.label ?? "none",
		open: door ? door.label : quizOn ? "the quiz" : all ? "the roll, all of it" : "the roll",
		menu: menu ? `tag ${menu.slot}` : "closed",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		loaded: list.cards.length,
		row: `${inRow} in the row, ${win.shown ?? "?"} shown`,
		more: list.hasMore,
		loved: quiz.loved.length,
	})

	const face = faceOf(spark?.id ?? "none")
	// A spark of two can take a third tag.
	const canAdd = !door && spark?.parts.length === 2
	const doorTile = door ? tileText(door, door.titles.length) : null
	// "Show all" has something to show: more titles than the row has shown, or more to load.
	const hasRest = !door && (list.hasMore || list.cards.length > (win.per ?? 3))

	return (
		<div className="m-page" ref={page}>
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="m-name"
				open={quizOn}
				bare={!!member}
			>
				<div className="m-top">
					<div className="m-wrap m-strip">
						<div className="m-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="m-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="m-door-die" />
														Something new
													</>
												),
											},
											...doorOrder.flatMap((key) => {
												const d = doors.find((x) => x.key === key)
												return d ? [{ key: d.key as string, label: d.label }] : []
											}),
										]}
									/>
								</div>
							) : (
								<p className="m-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="m-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="m-card">
						<div className="m-words" data-start-obstacle="">
							<div className="m-say-box">
								{door ? (
									<div className="m-door-head m-say-door" key={door.key}>
										<Kicker className="m-say-kicker">Yours</Kicker>
										<h1 id="m-name" className="font-display font-bold m-say">
											{door.label}
										</h1>
									</div>
								) : spark && said ? (
									<Sentence
										id="m-name"
										spark={spark}
										said={said}
										kept={kept}
										canKeep={roll.canKeep}
										open={menu?.slot ?? null}
										onOpen={onOpen}
										onKeep={roll.toggleKeep}
									/>
								) : (
									<h1 id="m-name" className="font-display font-bold m-say">
										Find something to watch
									</h1>
								)}
							</div>
							<Reel className="m-line" id={words.id} value={words} row={answer} />
						</div>
						<div className="m-go" data-start-obstacle="">
							<button
								type="button"
								className="m-side m-back"
								data-m-back
								aria-label={roll.before ? `Back to ${roll.before.label}` : "Back"}
								title={roll.before ? `Back to ${roll.before.label}` : undefined}
								tabIndex={roll.before && !door ? undefined : -1}
								{...(roll.before && !door ? {} : { "data-off": "", "aria-hidden": true })}
								onClick={() => {
									if (roll.before) roll.back()
								}}
							>
								<ArrowUturnLeftIcon aria-hidden />
								<span>Back</span>
							</button>
							<Dice
								face={face}
								turn={roll.turn}
								busy={roll.busy}
								note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
								label={door ? "Roll the dice" : "Roll again"}
								onRoll={onRoll}
							/>
							<button
								type="button"
								className="m-side m-add"
								data-m-word="add"
								aria-haspopup="dialog"
								aria-expanded={menu?.slot === "add"}
								aria-label="Add a third tag"
								title="Add a third tag to the sentence"
								tabIndex={canAdd ? undefined : -1}
								{...(canAdd ? {} : { "data-off": "", "aria-hidden": true })}
								onClick={(event) => {
									if (canAdd) onOpen("add", event.currentTarget)
								}}
							>
								<PlusIcon aria-hidden />
								<span>Add a tag</span>
							</button>
						</div>
					</div>
				</div>

				<div className="m-wrap m-floor">
					<FloorRail
						list={list}
						count={inRow}
						turn={turn}
						name={name}
						grows={!(all && gridInSight)}
						freeze={freeze}
						onMeasure={win.measure}
						bar={
							member ? null : (
								<div className="m-tabs" role="tablist" aria-label="On the floor">
									<button
										type="button"
										role="tab"
										className="m-tab"
										aria-selected={!quizOn}
										data-m-tab="results"
										onClick={() => setFloor("results")}
									>
										Results
									</button>
									<button
										type="button"
										role="tab"
										className="m-tab"
										aria-selected={quizOn}
										data-m-tab="quiz"
										onClick={() => {
											setAll(false)
											setFloor("quiz")
										}}
									>
										<HeartIcon aria-hidden />
										Tap three you loved
									</button>
								</div>
							)
						}
						empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
						instead={
							quizOn ? (
								<QuizCard
									quiz={quiz}
									titles={list.titles.slice(0, 24)}
									hue={spark?.hue ?? undefined}
									line="Pick three you've seen and loved among these, and get picks for you."
									onShuffle={onRoll}
									shuffleLabel="Roll for others"
									className="h-[330px] sm:h-[360px]"
									picksClassName="h-[560px] sm:h-[480px]"
								/>
							) : null
						}
					/>
					{!quizOn && (
						<div className="m-ways">
							{door && doorTile ? (
								<Link to={door.href} discover="none" className="m-quiet" data-m-page>
									{doorTile.top}
									<ArrowRightIcon aria-hidden />
								</Link>
							) : spark ? (
								<>
									{hasRest && (
										<button
											type="button"
											className="m-more"
											aria-expanded={all}
											aria-controls="m-below"
											data-m-all
											onClick={() => setAll((was) => !was)}
										>
											{all ? "Show fewer" : "Show all"}
											<ChevronDownIcon aria-hidden />
										</button>
									)}
									<a href={spark.href} className="m-quiet" data-m-page>
										Its own page
										<ArrowRightIcon aria-hidden />
									</a>
								</>
							) : null}
							<div className="m-discover-rest">
								<DiscoverLink />
							</div>
						</div>
					)}
				</div>
			</Stage>

			<div ref={below} id="m-below" className="m-below-mark">
				{all && !door && !quizOn ? (
					<div className="m-below">
						<div className="m-wrap">
							<GridBelow
								list={list}
								from={win.shown}
								name={name}
								side={
									<button type="button" className="m-more" aria-expanded onClick={() => setAll(false)}>
										Show fewer
										<ChevronDownIcon aria-hidden />
									</button>
								}
							/>
						</div>
					</div>
				) : null}
			</div>

			{menu && spark && !door ? (
				<Menu
					key={`${spark.id}:${menu.slot}`}
					spark={spark}
					at={menu}
					kept={menu.slot !== "add" && !!kept && !!spark.parts[menu.slot] && samePart(kept, spark.parts[menu.slot])}
					canKeep={menu.slot !== "add" && !!spark.parts[menu.slot] && (roll.canKeep(spark.parts[menu.slot]) || !!kept)}
					onKeep={() => {
						if (menu.slot !== "add" && spark.parts[menu.slot]) roll.toggleKeep(spark.parts[menu.slot])
					}}
					onPick={onPick}
					onRemove={onPick}
					onClose={closeMenu}
				/>
			) : null}

			<div className="m-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="m-wrap">
					<div className="m-mini-in">
						<span className="m-mini-name">{name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "m-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="m-after">
				{!member && <HowItWorksCorner />}
				<StartBrowse data={browse} />
			</div>
		</div>
	)
}

function Guest(props: StartVariantProps) {
	return <Page {...props} member={null} />
}

function Member({ start, later, ...rest }: MemberVariantProps) {
	const data = useMemberData(start, later)
	return <Page {...rest} member={data} />
}

const variant: StartVariant = {
	key: "m",
	name: "Tonight I want",
	notes:
		"The tags are the headline: one large sentence over the room (\"Tonight: a trippy movie with an unreliable narrator\") where every tag is a word you can press to change or lock, and the dice rolls each word on its own reel; the spark's name and line answer under it, one short row of results stands on the floor, and a guest's quiz is that row's second tab. Keeps the painted room, framed on the window and the sofa with the bookcases fading into night.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
