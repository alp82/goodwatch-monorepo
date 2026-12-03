// PROTOTYPE (start page, round 5) - throwaway, never merge.
// Variant x, "The tray": variant u (the rolled results are the quiz, the picks panel right under them) with the
// answer always in view.
//
// In u, at 1440 x 900, the picks panel starts under the screen's foot on arrival, so the first tap's answer lands out
// of sight. Here the panel's top edge is always in reach: while the panel is under the foot of the screen a tray
// stands there in its place (Tray.tsx): slim at first ("Your picks so far", the one line, small dashed places), risen
// with the first picks as real poster cards from the first loved title, and gone the moment the real panel's top
// edge reaches it, so the two never show the same picks at once.
//
// Kept from u and k, as they were: k's title card over the painted room (the name as the H1, its line, the tags as
// large hued words that open the kit's `<TagPicker>`, the amber dice), the address that carries the roll, the roll in
// reach in a bar once the dice has scrolled away, and the whole member page. For a guest, u's results (two rows of
// bigger posters, each the kit's LovePoster, one plain sentence on their top edge), u's panel in the results' own
// columns (empty dashed places first, the sign-up nudge in its foot from three loved), the session's loved titles
// (loved.ts) and a pick per loved title taking turns (picks.ts, usePicks.ts).
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { HeartIcon, InformationCircleIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type ProtoState,
	type RecKey,
	type Spark,
	type SparkPart,
	type StartVariant,
	type StartVariantProps,
	TagPicker,
	recKey,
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
import { PicksPanel } from "./Panel"
import { Reel } from "./Reel"
import { Tray } from "./Tray"
import { type Love, ShortList, useColumns, useList } from "./Results"
import { Stage } from "./Stage"
import { LOVED_ENOUGH, useLoved } from "./loved"
import {
	GUEST_LAYOUT,
	KIND_NAME,
	MEMBER_LAYOUT,
	SHORT_ROWS,
	addressOf,
	faceOf,
	gradeOf,
	picksFor,
	reducedMotion,
	tagsSize,
} from "./model"
import { usePicks } from "./usePicks"
import { samePart, useRoll } from "./useRoll"
import "./x.css"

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
		<Kicker className="x-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "x-name" : undefined}
			className={`x-name ${
				words.name.length > 52
					? "x-name-longer x-name-longest"
					: words.name.length > 40
						? "x-name-longer"
						: words.name.length > 30
							? "x-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="x-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="x-tag-lock">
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
		<div className={wide ? "x-note x-note-wide" : "x-note"}>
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

/**
 * The switcher's readout. It reports through a context around the whole page, and a change of that context while
 * "Where to start" is still being hydrated (it hydrates by itself, later) makes React draw that section again from
 * scratch, with an error in the console. So the readout starts a moment after the page has.
 */
function Readout({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

const NO_LOVED: never[] = []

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

	// The tag whose choices are open (its place in the spark's tags, or "add"), and the button the picker hangs from.
	const [menu, setMenu] = useState<number | "add" | null>(null)
	const menuAnchor = useRef<HTMLElement | null>(null)
	const tagsBox = useRef<HTMLDivElement>(null)
	/** The tag that takes the focus once a choice has landed ("first": whichever stands first). */
	const focusTag = useRef<string | null>(null)

	const toTop = () => {
		if (window.scrollY <= 60) return
		const behavior = reducedMotion() ? "auto" : "smooth"
		// A guest taps in the results and rolls from there (the bar's roll): while the first row is on screen the page
		// stays where it is, so the new posters land in sight and the panel under them stays put. From deeper in the
		// list the page goes back to the results' top edge, under the bar that names the roll.
		const grid = member ? null : document.querySelector("[data-x-grid]")?.getBoundingClientRect()
		if (!grid) return window.scrollTo({ top: 0, behavior })
		if (grid.top > -80 && grid.top < window.innerHeight - 160) return
		window.scrollTo({ top: Math.max(0, window.scrollY + grid.top - 168), behavior })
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
	/** A tag's choice lands like a roll. `focus`: the tag that takes the keyboard's focus once it has. */
	const onPick = (next: Spark, focus: string | null) => {
		focusTag.current = focus
		setMenu(null)
		roll.show(next)
	}
	const onTag = (slot: number | "add", anchor: HTMLElement) => {
		menuAnchor.current = anchor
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
		const row = tagsBox.current?.querySelector<HTMLElement>(".x-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-x-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-x-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once the dice has scrolled away, for as long as the spark's list is in sight (the duel
	// and the sections under it are not the roll's).
	const [gone, setGone] = useState({ dice: false, list: false })
	useEffect(() => {
		const dice = document.querySelector("[data-x-dice]")
		const stage = document.querySelector(".x-stage")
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

	// A guest's loved titles (the session's), and their posters as the toggles.
	const guest = !member
	const loved = useLoved()
	const love = useMemo<Love | null>(
		() => (guest ? { isLoved: loved.isLoved, toggle: loved.toggle } : null),
		[guest, loved.isLoved, loved.toggle],
	)

	// The list on show: two rows, and the rest of it on "Show all".
	const layout = guest ? GUEST_LAYOUT : MEMBER_LAYOUT
	const columns = useColumns(layout)
	const list = useList(spark, door, layout, love)
	const [all, setAll] = useState<string | null>(null)
	const showAll = all === list.id
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// What the results show (the two rows; everything loaded once "Show all" is open): never one of the picks.
	const shownTitles = list.titles
	const short = (columns ?? layout.max) * SHORT_ROWS
	const blocked = useMemo<ReadonlySet<RecKey>>(
		() => new Set((showAll ? shownTitles : shownTitles.slice(0, short)).map(recKey)),
		[shownTitles, showAll, short],
	)
	const picks = usePicks(guest ? loved.titles : NO_LOVED, blocked, picksFor(columns ?? layout.max))

	const [settled, setSettled] = useState(false)
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(true), 1500)
		return () => window.clearTimeout(timer)
	}, [])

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
		...(guest
			? {
					loved: loved.titles.length ? loved.titles.map((title) => title.title).join(", ") : "nothing yet",
					picks: `${picks.slots.filter(Boolean).length} of ${picksFor(columns ?? layout.max)}${picks.loading ? ", reading" : ""}${picks.failed ? ", failed" : ""}`,
					foot: loved.titles.length >= LOVED_ENOUGH ? "the sign-up nudge" : `${loved.titles.length} of ${LOVED_ENOUGH}`,
				}
			: {}),
	}

	// The tags: the reel rolls them with the spark. The row's value is stable between rolls.
	const doorKey = door?.key
	const keptKey = hold ? keyOf(hold.part) : null
	const menuSlot = menu
	const menuPart = typeof menu === "number" && !door ? (spark?.parts[menu] ?? null) : null
	const menuKept = !!menuPart && !!roll.hold && samePart(roll.hold.part, menuPart)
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

	const trailNav =
		trail.length > 0 ? (
			<nav ref={trailBox} className="x-trail" aria-label="Rolled so far" data-x-trail>
				<Caption className="max-sm:hidden">Rolled so far</Caption>
				{trail.map((seen) => (
					<button
						key={seen.id}
						type="button"
						className="x-crumb"
						style={{ "--x-tag-hue": seen.hue ?? undefined } as CSSProperties}
						aria-current={!door && seen.id === spark?.id ? "true" : undefined}
						onClick={() => onShow(seen)}
					>
						<i aria-hidden />
						{seen.label}
					</button>
				))}
			</nav>
		) : null

	return (
		<div className="x-page" {...(guest ? { "data-x-guest": "" } : {})}>
			{settled && <Readout state={readout} />}
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="x-name"
				guest={guest}
				>
				<div className="x-top">
					<div className="x-wrap x-strip">
						<div className="x-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="x-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="x-door-die" />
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
								<p className="x-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="x-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="x-card">
						<div className="x-words" data-start-obstacle="">
							<Reel className="x-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="x-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="x-gap" />
						<div className="x-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="x-tags-box">
								<Reel
									className="x-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="x-tag" tabIndex={live ? undefined : -1}>
												<span className="x-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="x-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="x-tag-row"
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
															className="x-tag"
															style={{ "--x-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-x-slot={live ? slot : undefined}
															data-x-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="x-tag-name font-display">{part.name}</span>
															<span className="x-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="x-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="x-tag x-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-x-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="x-tag-name">
															<span className="x-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="x-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="x-go">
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
					<div aria-hidden className="x-band" />
				</div>

				<div className="x-wrap x-results" data-start-obstacle="">
					<ShortList
						list={list}
						layout={layout}
						columns={columns}
						guest={guest}
						turn={turn}
						name={words.name}
						open={showAll}
						onOpen={(on) => setAll(on ? list.id : null)}
						bar={
							guest ? (
								<p className="x-prompt" data-x-prompt>
									<HeartIcon aria-hidden className="x-prompt-heart" />
									<span>
										Seen any of these? <b>Tap the ones you loved</b>
										<span className="x-prompt-then"> and your picks land below</span>.
									</span>
									<span className="x-prompt-more">
										<InformationCircleIcon aria-hidden />
										opens a title
									</span>
								</p>
							) : (
								trailNav
							)
						}
						link={
							// A member's list has its page over the dice and as its last card already.
							door ? null : spark ? (
								<a href={spark.href} className={guest ? "x-pill x-own" : "x-quiet"} data-x-page>
									Its own page
									<ArrowRightIcon aria-hidden />
								</a>
							) : null
						}
						empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
						note={door?.strip && !door.pending && door.titles.length > 0 ? <Note strip={door.strip} wide /> : null}
					/>
				</div>

				{guest && (
					<>
						{/* The keyboard's way from the results into the tray (Tray.tsx). */}
						<span className="x-tray-door" tabIndex={-1} data-x-tray-door />
						<PicksPanel loved={loved.titles} picks={picks} count={columns === null ? null : picksFor(columns)} onRemove={loved.remove} />
						{/* The rolls so far: their row is there from the start, so the second roll moves nothing. */}
						<div className="x-wrap x-trail-row">{trailNav}</div>
					</>
				)}
			</Stage>

			{/* The picks in reach while the panel is under the screen's foot. Outside the stage: the stage is a size
			    container and clips, so nothing in it can stand fixed on the screen. */}
			{guest && <Tray loved={loved.titles} picks={picks} onRemove={loved.remove} />}

			{spark && !door && (
				<TagPicker
					spark={spark}
					slot={menu ?? 0}
					anchorRef={menuAnchor}
					open={menu !== null}
					onClose={() => setMenu(null)}
					onChoose={(choice, next, byKey) => onPick(next, byKey ? `${choice.part.kind}:${choice.part.key}` : null)}
					kept={menuKept}
					canKeep={menuKept || (!!menuPart && roll.canKeep(menuPart))}
					onToggleKeep={() => menuPart && roll.toggleKeep(menuPart)}
					onRemove={(next) => onPick(next, "first")}
				/>
			)}

			<div className="x-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="x-wrap">
					<div className="x-mini-in">
						<span className="x-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "x-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="x-wrap x-discover-rest">
				<DiscoverLink />
			</div>

			<div className="x-after">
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
	key: "x",
	name: "The tray",
	notes:
		"Variant u with the answer always in view: while the picks panel is under the screen's foot, a slim tray stands there in its place, rises with the first picks as poster cards on the first loved title, and hands over to the real panel the moment its top edge scrolls up to it. Keeps the painted room exactly as k frames it; a member's page is k's.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
