// PROTOTYPE (start page, round 4) - throwaway, never merge.
// Variant p, "One tap": round 3's "Title card" (k) with the recommendations shown off by the smallest ask there is.
//
// - Above the results nothing changed from k: "How about", the spark's name (the H1), its line, its two or three
//   tags as large hued words, the amber dice, over the room framed high and narrow; two rows of posters on the
//   floor, "Show all" and the spark's own page. A tag now opens the kit's one picker (TagPicker: search, tabs,
//   tropes, Keep while rolling, Remove); k's own popover and sheet are gone.
// - Under the two rows, for a guest, one panel (Showcase.tsx): "Loved one of these?" over one row of famous, varied
//   titles, each a whole-poster love toggle. One tap answers right under it: "Because you loved <title>", real picks
//   with their match pills. A second tap refines the answer in place (the new title's picks take every other place,
//   the rest stay put); the loved titles stand in the heading as small posters that take themselves back. Under
//   the picks, today's sign-up nudge.
// - Once anything is loved, the spark's posters above carry the visitor's match too, where it is a good one: the
//   taste follows whatever is rolled.
// - A member keeps k's page: their lists as a pill group on top, no showcase (they have For you).
// - As in k: the address carries the roll (`?spark=` with the deal's `seed`), the rolls so far stand on the grid's
//   top edge, and the roll stays in reach in a bar once the dice has scrolled away.
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type ProtoState,
	type RecKey,
	type Spark,
	type SparkPart,
	type SparkTitle,
	type StartVariant,
	type StartVariantProps,
	TagPicker,
	recKey,
	useMatches,
	useMemberData,
	useProtoState,
} from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Caption, Kicker } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import { StartBrowse } from "~/ui/start/browse/StartBrowse"
import { HowItWorksCorner } from "~/ui/start/how/HowItWorksCorner"
import { type Door, type DoorKey, type Strip, doorsOf, orderDoors, tileText } from "~/ui/start/member/doors"
import { type MemberStartData, memberShelf } from "~/ui/start/member/member-data"
import { Dice, Die } from "./Dice"
import { Reel } from "./Reel"
import { ShortList, useList } from "./Results"
import { Showcase } from "./Showcase"
import { Stage } from "./Stage"
import {
	COLUMNS_MAX,
	KIND_NAME,
	PHONE_MEDIA,
	SHORT_ROWS,
	addressOf,
	faceOf,
	gradeOf,
	reducedMotion,
	tagsSize,
} from "./model"
import { type PicksMode, usePicks } from "./usePicks"
import { samePart, useRoll } from "./useRoll"
import "./p.css"

/** What the words on the stage say: a spark, or one of a member's lists. */
type Words = { id: string; kicker: string; name: string; line: string }

const wordsOfSpark = (spark: Spark): Words => ({
	id: spark.id,
	kicker: spark.personal ? "From your taste" : "How about",
	name: spark.label,
	line: spark.line ?? (spark.because ? `${spark.because}.` : ""),
})

const wordsOfDoor = (door: Door): Words => ({
	id: `door:${door.key}`,
	kicker: "Yours",
	name: door.label,
	line: door.note,
})

const head = (words: Words, live: boolean) => (
	<>
		<Kicker className="p-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "p-name" : undefined}
			className={`p-name ${
				words.name.length > 52
					? "p-name-longer p-name-longest"
					: words.name.length > 40
						? "p-name-longer"
						: words.name.length > 30
							? "p-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="p-line-text">{words.line}</p>

/**
 * The switcher's readout. It reports through a context around the whole page, and a change of that context while
 * "Where to start" is still being hydrated (it hydrates by itself, later) makes React draw that section again from
 * scratch, with an error in the console. So the readout starts a moment after the page has.
 */
function Readout({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

const NO_PARTS: SparkPart[] = []
const NO_LOVED: SparkTitle[] = []
/**
 * The visitor's match on the spark's posters above: only on the ones that fit best (the best six of the two rows, and
 * whatever further down is as good), and never under 60, where the site's pill turns gray. So a roll shows a few
 * amber pills, or none when nothing in it is close.
 */
const MATCH_BEST = 6
const MATCH_FLOOR = 60

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="p-tag-lock">
			<path d="M3.9 5.4V3.9a2.1 2.1 0 0 1 4.2 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
			<rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.4" fill="currentColor" />
		</svg>
	)
}

/** The tags' row as the reel shows it. */
type Row = {
	parts: SparkPart[]
	/** A member's list instead of tags: the way to its page. */
	link: Door | null
	/** The kept tag ("mood:cozy"), if any. */
	kept: string | null
	/** The tag whose choices are open. */
	open: number | "add" | null
}

/** What a member's list says when it is short or empty, and where to go. */
function Note({ strip, wide }: { strip: Strip; wide?: boolean }) {
	return (
		<div className={wide ? "p-note p-note-wide" : "p-note"}>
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
	const roll = useRoll(sparks, params.get("spark"))
	const viewer = usePathViewer()

	// A member's own lists, in the doors' usual order (the ones with titles first), fixed from the first render.
	const doors = useMemo(() => (member ? doorsOf(member, viewer) : []), [member, viewer])
	const [doorOrder] = useState(() => orderDoors(doors).map((door) => door.key))
	const [open, setOpen] = useState<{ door: DoorKey | null; turns: number }>(() => {
		const asked = params.get("door")
		return { door: doors.find((door) => door.key === asked)?.key ?? null, turns: 0 }
	})
	const door = doors.find((d) => d.key === open.door) ?? null
	const spark = roll.spark
	const turn = roll.turn + open.turns

	const words: Words = useMemo(
		() =>
			door
				? wordsOfDoor(door)
				: spark
					? wordsOfSpark(spark)
					: { id: "none", kicker: "One moment", name: "Find something to watch", line: "The dice are warming up." },
		// A door's words are fixed by its key.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[door?.key, spark],
	)

	// The names that flick past while the reel turns: two others of the deal.
	const past = useMemo(() => {
		const others = sparks.filter((s) => s.id !== words.id)
		if (others.length < 2) return []
		const from = turn % others.length
		return [others[from], others[(from + 5) % others.length]].map(wordsOfSpark)
		// Only a new roll picks new ones.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [turn])

	const [settled, setSettled] = useState(false)
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(true), 1500)
		return () => window.clearTimeout(timer)
	}, [])

	// The tag whose choices are open (the kit's picker hangs from its button).
	const [menu, setMenu] = useState<number | "add" | null>(null)
	const anchor = useRef<HTMLElement | null>(null)
	const tagsBox = useRef<HTMLDivElement>(null)
	/** The tag that takes the focus once a choice has landed ("first": whichever stands first). */
	const focusTag = useRef<string | null>(null)

	const toTop = () => {
		if (window.scrollY > 60)
			window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" })
	}
	const showDoor = (key: DoorKey | null) => {
		if (key === open.door) return
		setMenu(null)
		setOpen((was) => ({ door: key, turns: was.turns + 1 }))
	}
	const onRoll = () => {
		toTop()
		setMenu(null)
		// A roll from one of the member's lists leaves the list: the spark that comes is the page again.
		if (open.door) setOpen((was) => ({ door: null, turns: was.turns }))
		roll.roll()
	}
	const onShow = (next: Spark) => {
		toTop()
		setMenu(null)
		if (open.door) {
			// Back to the spark that was on show all along: the list hands over to it.
			if (next.id === spark?.id) return showDoor(null)
			setOpen((was) => ({ door: null, turns: was.turns }))
		}
		roll.show(next)
	}
	const onPick = (next: Spark, focus: string | null) => {
		focusTag.current = focus ?? "first"
		setMenu(null)
		roll.show(next)
	}
	const onTag = (slot: number | "add", button: HTMLElement) => {
		anchor.current = button
		setMenu((was) => (was === slot ? null : slot))
	}

	// The address carries the roll, without a navigation: nothing is read again.
	const sparkId = spark?.id
	useEffect(() => {
		if (!sparkId) return
		const address = addressOf(window.location.search, { seed, spark: sparkId, door: open.door })
		if (address !== window.location.search)
			window.history.replaceState(window.history.state, "", address + window.location.hash)
	}, [sparkId, open.door, seed])

	// A choice has landed: its tag takes the focus the menu had.
	useEffect(() => {
		const want = focusTag.current
		focusTag.current = null
		if (!want) return
		const row = tagsBox.current?.querySelector<HTMLElement>(".p-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-p-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-p-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once the dice has scrolled away, for as long as the spark's list is in sight (the
	// showcase and the sections under it are not the roll's).
	const [gone, setGone] = useState({ dice: false, list: false })
	useEffect(() => {
		const dice = document.querySelector("[data-p-dice]")
		const stage = document.querySelector(".p-stage")
		if (!dice || !stage || typeof IntersectionObserver === "undefined") return
		// Nothing is set while nothing changes: the page's first frames stay free of updates.
		const onDice = new IntersectionObserver(
			([entry]) => setGone((was) => (was.dice === !entry.isIntersecting ? was : { ...was, dice: !entry.isIntersecting })),
			{ rootMargin: "-64px 0px 0px 0px" },
		)
		const onStage = new IntersectionObserver(
			([entry]) => setGone((was) => (was.list === !entry.isIntersecting ? was : { ...was, list: !entry.isIntersecting })),
			{ rootMargin: "-220px 0px 0px 0px" },
		)
		onDice.observe(dice)
		onStage.observe(stage)
		return () => {
			onDice.disconnect()
			onStage.disconnect()
		}
	}, [])
	const away = gone.dice && !gone.list

	// The room's shelf: the member's own titles, or today's, without any the list is showing (a member's list on
	// show leaves the shelf to their other lists).
	const shelf = useMemo(() => {
		const all = member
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
				: (spark?.titles ?? []).map((t) => `${t.media_type}:${t.tmdb_id}`),
		)
		return all.filter((t) => !shown.has(`${t.media_type}:${t.tmdb_id}`))
		// The door's titles only change when its list arrives.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [member, titles, spark, door?.key, door?.pending])

	// The list on show: two rows, and the rest of it on "Show all".
	const list = useList(spark, door)
	const [all, setAll] = useState<string | null>(null)
	const showAll = all === list.id
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// What a guest loved in the showcase, oldest first; its picks; and the same taste on the spark's posters above.
	const [loved, setLoved] = useState<SparkTitle[]>(NO_LOVED)
	const mode: PicksMode = params.get("recs") === "blend" ? "blend" : "each"
	const sparkTitles = spark?.titles
	const above = useMemo(
		() => new Set<RecKey>((sparkTitles ?? []).slice(0, COLUMNS_MAX * SHORT_ROWS).map(recKey)),
		[sparkTitles],
	)
	const picks = usePicks(loved, above, mode)
	const matches = useMatches(list.titles.slice(0, 300), loved)
	const matchOf = useMemo(() => {
		const match = matches.match
		const best = [...above].map((rec) => match[rec] ?? 0).sort((a, b) => b - a)
		const floor = Math.max(MATCH_FLOOR, best[MATCH_BEST - 1] ?? 0)
		return (rec: RecKey) => ((match[rec] ?? 0) >= floor ? match[rec] : null)
	}, [matches.match, above])
	const below = useRef<HTMLDivElement>(null)

	const hold = door ? null : roll.hold
	const readout: ProtoState = {
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		tag: menu === null ? "closed" : menu === "add" ? "adding a third" : `changing ${spark?.parts[menu]?.name ?? "?"}`,
		loaded: list.cards.length,
		list: showAll ? "all" : "two rows",
		more: list.hasMore,
		loved: member ? "none (member)" : loved.map((title) => title.title).join(", ") || "nothing yet",
		picks: member
			? "none (member)"
			: `${picks.slots.filter(Boolean).length}${picks.loading ? ", loading" : ""} (${mode === "each" ? "each loved title's own" : "one blended answer"})`,
	}

	// The tags: the reel rolls them with the spark. The row's value is stable between rolls.
	const doorKey = door?.key
	const keptKey = hold ? keyOf(hold.part) : null
	const menuSlot = menu
	// The tag the picker is for (any valid one while it is closed).
	const slot = menu ?? 0
	const part = typeof slot === "number" ? (spark?.parts[slot] ?? null) : null
	const kept = !!part && !!roll.hold && samePart(roll.hold.part, part)
	const row: Row = useMemo(
		() => ({ parts: door ? NO_PARTS : (spark?.parts ?? NO_PARTS), link: door, kept: keptKey, open: menuSlot }),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[spark?.parts, doorKey, keptKey, menuSlot],
	)
	const face = faceOf(spark?.id ?? "none")
	// The rolls so far, the latest first: the one on show stays in sight, and the one before it is right beside it.
	const trail = roll.visited.length > 1 ? [...roll.visited].reverse() : []
	const trailBox = useRef<HTMLElement>(null)
	const trailSize = trail.length
	useEffect(() => {
		if (trailSize && trailBox.current) trailBox.current.scrollLeft = 0
	}, [trailSize])

	return (
		<div className="p-page">
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="p-name"
			>
				<div className="p-top">
					<div className="p-wrap p-strip">
						<div className="p-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="p-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="p-door-die" />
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
								<p className="p-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="p-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="p-card">
						<div className="p-words" data-start-obstacle="">
							<Reel className="p-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="p-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="p-gap" />
						<div className="p-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="p-tags-box">
								<Reel
									className="p-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="p-tag" tabIndex={live ? undefined : -1}>
												<span className="p-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="p-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="p-tag-row"
												data-size={tagsSize(
													value.parts.map((part) => part.name),
													value.parts.length === 2,
												)}
											>
												{value.parts.map((part, slot) => {
													const kept = value.kept === keyOf(part)
													return (
														<button
															key={keyOf(part)}
															type="button"
															className="p-tag"
															style={{ "--p-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-p-slot={live ? slot : undefined}
															data-p-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="p-tag-name font-display">{part.name}</span>
															<span className="p-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="p-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="p-tag p-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-p-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="p-tag-name">
															<span className="p-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="p-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="p-go">
								<Dice
									face={face}
									turn={roll.turn}
									busy={roll.busy}
									note={hold ? (roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`) : null}
									label={door ? "Roll the dice" : "Roll again"}
									onRoll={onRoll}
								/>
							</div>
						</div>
					</div>
					<div aria-hidden className="p-band" />
				</div>

				<div className="p-wrap p-results" data-start-obstacle="">
					<ShortList
						list={list}
						turn={turn}
						name={words.name}
						open={showAll}
						onOpen={(on) => setAll(on ? list.id : null)}
						bar={
							trail.length > 0 ? (
								<nav ref={trailBox} className="p-trail" aria-label="Rolled so far" data-p-trail>
									<Caption className="max-sm:hidden">Rolled so far</Caption>
									{trail.map((seen) => (
										<button
											key={seen.id}
											type="button"
											className="p-crumb"
											style={{ "--p-tag-hue": seen.hue ?? undefined } as CSSProperties}
											aria-current={!door && seen.id === spark?.id ? "true" : undefined}
											onClick={() => onShow(seen)}
										>
											<i aria-hidden />
											{seen.label}
										</button>
									))}
								</nav>
							) : null
						}
						link={
							// A member's list has its page over the dice and as its last card already.
							door ? null : spark ? (
								<a href={spark.href} className="p-quiet" data-p-page>
									Its own page
									<ArrowRightIcon aria-hidden />
								</a>
							) : null
						}
						matchOf={member ? undefined : matchOf}
						empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
						note={door?.strip && !door.pending && door.titles.length > 0 ? <Note strip={door.strip} wide /> : null}
					/>
				</div>
			</Stage>

			{spark && (
				<TagPicker
					spark={spark}
					slot={slot}
					anchorRef={anchor}
					open={!door && menu !== null}
					onClose={() => setMenu(null)}
					onChoose={(choice, next) => onPick(next, keyOf(choice.part))}
					kept={kept}
					canKeep={kept || (!!part && roll.canKeep(part))}
					onToggleKeep={part ? () => roll.toggleKeep(part) : undefined}
					onRemove={(next) => onPick(next, null)}
					phoneMedia={PHONE_MEDIA}
				/>
			)}

			{settled && <Readout state={readout} />}

			<div className="p-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="p-wrap">
					<div className="p-mini-in">
						<span className="p-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "p-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			{!member && (
				<Showcase
					titles={titles}
					browse={browse}
					above={above}
					loved={loved}
					onLoved={setLoved}
					picks={picks}
					below={below}
				/>
			)}

			<div ref={below} className="p-below">
				<div className="p-wrap p-discover-rest">
					<DiscoverLink />
				</div>

				<div className="p-after">
					{!member && <HowItWorksCorner />}
					<StartBrowse data={browse} />
				</div>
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
	key: "p",
	name: "One tap",
	notes:
		"k's title card with the picker from the kit, and under its two rows one panel: Loved one of these? over a row of famous titles; one tap on a poster answers right under it with real picks and their match, more taps refine it in place, and the sign-up nudge says what an account adds. Keeps the painted room exactly as k frames it.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
