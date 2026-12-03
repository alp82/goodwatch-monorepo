// PROTOTYPE (start page, round 4) - throwaway, never merge.
// Variant r, "It sorts for you": variant k's title card, with the recommendations shown where the visitor already
// is: in the rolled results. No quiz module.
//
// Kept from k, as it was (ROUND4.md): the roll's words centered over the painted room ("How about", the spark's name
// as the H1, its line, its two or three tags as large hued words, the amber dice), the room framed high and narrow,
// two rows of posters right under the card with "Show all" and the spark's own page, the rolls so far on the grid's
// top edge, the roll in reach in a bar once the dice has scrolled away, the address that carries the roll, and a
// member's own lists as a pill group on top.
// New in round 4:
// - a tag opens the kit's one picker (`<TagPicker>`); k's own popover and sheet are gone;
// - for a guest the list's top edge carries one switch: "Seen and loved any of these? Tap them" (Heading.tsx). On,
//   every poster is the kit's LovePoster. From the first loved title the list answers: every poster gets its match
//   and the spark's best-known titles re-sort, best match first, gliding (Results.tsx, flip.ts), under "Sorted for
//   you, because you loved …" with the loved titles as small posters and the spark's own order one press away;
// - the loved titles stay for the session (taste.ts), so every later roll arrives sorted, and the dice says so;
// - under the two rows (Beyond.tsx): "Don't know these? Roll again or pick favorites" while picking, and from two
//   loved titles "Beyond <tags>: picks from everything" with today's sign-up nudge.
// A member has none of it (they have For you).
import { ArrowRightIcon, ChevronDownIcon, PlusIcon } from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
import {
	DiscoverLink,
	type MemberVariantProps,
	type Spark,
	type SparkPart,
	type StartVariant,
	type StartVariantProps,
	TagPicker,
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
import { Beyond, Others } from "./Beyond"
import { Reel } from "./Reel"
import { LoveSwitch, OrderPress, SortedLine } from "./Heading"
import { ShortList, useList } from "./Results"
import { Stage } from "./Stage"
import { COLUMNS_MAX, KIND_NAME, SHORT_ROWS, addressOf, faceOf, gradeOf, reducedMotion, tagsSize } from "./model"
import { readRank, useTaste } from "./taste"
import { samePart, useRoll } from "./useRoll"
import "./r.css"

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
		<Kicker className="r-kicker">{words.kicker}</Kicker>
		<PageTitle
			as={live ? "h1" : "p"}
			id={live ? "r-name" : undefined}
			className={`r-name ${
				words.name.length > 52
					? "r-name-longer r-name-longest"
					: words.name.length > 40
						? "r-name-longer"
						: words.name.length > 30
							? "r-name-long"
							: ""
			}`}
		>
			{words.name}
		</PageTitle>
	</>
)

const line = (words: Words) => <p className="r-line-text">{words.line}</p>

const NO_PARTS: SparkPart[] = []

const keyOf = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** A small closed padlock, drawn for 12 px: the rolls keep this tag. */
function Lock() {
	return (
		<svg viewBox="0 0 12 12" aria-hidden className="r-tag-lock">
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
		<div className={wide ? "r-note r-note-wide" : "r-note"}>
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
	// A guest's taste: the titles they loved in this session, whether the posters are love toggles, the order.
	const taste = useTaste()
	const lovedCount = taste.loved.length
	const setPicking = taste.setPicking
	/** A new list: once something is loved, the posters open their titles again (the switch is one press away). */
	const newList = () => {
		if (lovedCount > 0) setPicking(false)
	}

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
		if (window.scrollY > 60)
			window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" })
	}
	const showDoor = (key: DoorKey | null) => {
		if (key === open.door) return
		setMenu(null)
		setOpen((was) => ({ door: key, turns: was.turns + 1 }))
	}
	/** `picking`: the roll is one more look for titles the visitor knows, so the posters stay love toggles. */
	const rollNow = (picking: boolean) => {
		toTop()
		setMenu(null)
		if (!picking) newList()
		// A roll from one of the member's lists leaves the list: the spark that comes is the page again.
		if (open.door) setOpen((was) => ({ door: null, turns: was.turns }))
		roll.roll()
	}
	const onRoll = () => rollNow(false)
	const onShow = (next: Spark) => {
		toTop()
		setMenu(null)
		newList()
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
		newList()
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
		const row = tagsBox.current?.querySelector<HTMLElement>(".r-reel-row:not([aria-hidden])")
		const tag =
			(want === "first" ? null : row?.querySelector<HTMLElement>(`[data-r-tag="${want}"]`)) ??
			row?.querySelector<HTMLElement>("[data-r-tag]")
		tag?.focus({ preventScroll: true })
	}, [sparkId])

	// The roll again, in reach once the dice has scrolled away, for as long as the spark's list is in sight (the duel
	// and the sections under it are not the roll's).
	const [gone, setGone] = useState({ dice: false, list: false })
	useEffect(() => {
		const dice = document.querySelector("[data-r-dice]")
		const stage = document.querySelector(".r-stage")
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
	const list = useList(spark, door, member ? null : taste)
	const [all, setAll] = useState<string | null>(null)
	const showAll = all === list.id
	// A spark made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = list.spark
	const fill = roll.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// The next rolls' rankings are read ahead, so a roll made with a taste arrives sorted.
	const tasteKey = member ? "" : taste.key
	const nextIds = roll.next.map((next) => next.id).join(",")
	useEffect(() => {
		if (!tasteKey || !nextIds) return
		for (const id of nextIds.split(",")) void readRank(id, tasteKey)
	}, [tasteKey, nextIds])
	// What the two rows show: the picks from everything never repeat it.
	const shownTitles = list.titles
	const above = useMemo(() => shownTitles.slice(0, COLUMNS_MAX * SHORT_ROWS), [shownTitles])
	/** The list on show is the visitor's: sorted for what they loved. */
	const forYou = !member && !door && taste.sorted

	const hold = door ? null : roll.hold
	useProtoState({
		spark: spark?.label ?? "none",
		open: door ? door.label : "the roll",
		rolls: roll.turn,
		keeping: roll.hold ? `${roll.hold.part.name}${roll.lastKept ? " (last one)" : ""}` : "nothing",
		tag: menu === null ? "closed" : menu === "add" ? "adding a third" : `changing ${spark?.parts[menu]?.name ?? "?"}`,
		loaded: list.cards.length,
		list: showAll ? "all" : "two rows",
		more: list.hasMore,
		loved: member ? "none (member)" : lovedCount ? taste.loved.map((title) => title.title).join(", ") : "nothing yet",
		posters: !member && taste.picking ? "love toggles" : "open their titles",
		order: member || !lovedCount ? "the spark's own" : list.sorted ? "for you" : taste.order === "you" ? "for you (on its way)" : "popular, with matches",
	})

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

	/** A guest's rolled list: the one that carries the switch, the line and the ways on. */
	const guestList = !member && !door && !!spark
	const crumbs = trail.map((seen) => (
		<button
			key={seen.id}
			type="button"
			className="r-crumb"
			style={{ "--r-tag-hue": seen.hue ?? undefined } as CSSProperties}
			aria-current={!door && seen.id === spark?.id ? "true" : undefined}
			onClick={() => onShow(seen)}
		>
			<i aria-hidden />
			{seen.label}
		</button>
	))

	return (
		<div className="r-page" {...(member ? {} : { "data-r-guest": "" })}>
			<Stage
				grade={door ? null : gradeOf(spark)}
				hue={door ? null : (spark?.hue ?? null)}
				shelf={shelf}
				labelledBy="r-name"
			>
				<div className="r-top">
					<div className="r-wrap r-strip">
						<div className="r-strip-mid" data-start-obstacle="">
							{member ? (
								<div className="r-doors">
									<Segmented
										label="What the page shows"
										value={open.door ?? "roll"}
										onChange={(key) => showDoor(key === "roll" ? null : (key as DoorKey))}
										options={[
											{
												key: "roll",
												label: (
													<>
														<Die face={5} className="r-door-die" />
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
								<p className="r-pitch">
									<b>Find something to watch</b> by mood, trope, style or era. Every title has one score.{" "}
									<Link to="/how-it-works" discover="none">
										How it works
									</Link>
								</p>
							)}
						</div>
						<div className="r-discover-top" data-start-obstacle="">
							<DiscoverLink />
						</div>
					</div>

					<div className="r-card">
						<div className="r-words" data-start-obstacle="">
							<Reel className="r-head" id={words.id} value={words} past={past} row={head} />
							<Reel className="r-line" id={words.id} value={words} past={past.slice(0, 1)} row={line} />
						</div>
						<div aria-hidden className="r-gap" />
						<div className="r-ctrl" data-start-obstacle="">
							<div ref={tagsBox} className="r-tags-box">
								<Reel
									className="r-tags"
									id={words.id}
									value={row}
									delay={190}
									row={(value, live) =>
										value.link ? (
											<Link to={value.link.href} discover="none" className="r-tag" tabIndex={live ? undefined : -1}>
												<span className="r-tag-name font-display">
													{tileText(value.link, value.link.titles.length).top}
												</span>
												<span className="r-tag-foot">
													{tileText(value.link, value.link.titles.length).sub}
													<ArrowRightIcon aria-hidden className="ml-1 h-3 w-3" />
												</span>
											</Link>
										) : (
											<div
												className="r-tag-row"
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
															className="r-tag"
															style={{ "--r-tag-hue": part.hue ?? undefined } as CSSProperties}
															aria-haspopup="dialog"
															aria-expanded={live && value.open === slot}
															aria-label={`${part.name}, ${KIND_NAME[part.kind]}${kept ? ", kept while rolling" : ""}. Change it`}
															title={part.description ?? undefined}
															tabIndex={live ? undefined : -1}
															data-r-slot={live ? slot : undefined}
															data-r-tag={live ? keyOf(part) : undefined}
															{...(kept ? { "data-kept": "" } : {})}
															onClick={(event) => onTag(slot, event.currentTarget)}
														>
															<span className="r-tag-name font-display">{part.name}</span>
															<span className="r-tag-foot">
																{kept && <Lock />}
																{KIND_NAME[part.kind]}
																<ChevronDownIcon aria-hidden className="r-tag-chev" />
															</span>
														</button>
													)
												})}
												{value.parts.length === 2 && (
													<button
														type="button"
														className="r-tag r-tag-add"
														aria-haspopup="dialog"
														aria-expanded={live && value.open === "add"}
														aria-label="Add a third tag"
														tabIndex={live ? undefined : -1}
														data-r-slot={live ? "add" : undefined}
														onClick={(event) => onTag("add", event.currentTarget)}
													>
														<span className="r-tag-name">
															<span className="r-tag-plus">
																<PlusIcon aria-hidden />
															</span>
														</span>
														<span className="r-tag-foot">Add</span>
													</button>
												)}
											</div>
										)
									}
								/>
							</div>
							<div className="r-go">
								<Dice
									face={face}
									turn={roll.turn}
									busy={roll.busy}
									note={
										hold
											? `${roll.lastKept ? `last one with ${hold.part.name}` : `keeping ${hold.part.name}`}${forYou ? ", for you" : ""}`
											: forYou
												? "sorted for you"
												: null
									}
									label={door ? "Roll the dice" : "Roll again"}
									onRoll={onRoll}
								/>
							</div>
						</div>
					</div>
					<div aria-hidden className="r-band" />
				</div>

				<div className="r-wrap r-results" data-start-obstacle="">
					<ShortList
						list={list}
						turn={turn}
						name={words.name}
						open={showAll}
						onOpen={(on) => setAll(on ? list.id : null)}
						bar={
							<>
								{guestList ? (
									<>
										<LoveSwitch taste={taste} />
										<OrderPress taste={taste} />
									</>
								) : null}
								{trail.length > 0 ? (
									<nav ref={trailBox} className="r-trail" aria-label="Rolled so far" data-r-trail>
										<Caption className="max-sm:hidden">Rolled so far</Caption>
										{crumbs}
									</nav>
								) : null}
							</>
						}
						link={
							// A member's list has its page over the dice and as its last card already.
							door ? null : spark ? (
								<a href={spark.href} className="r-quiet" data-r-page>
									Its own page
									<ArrowRightIcon aria-hidden />
								</a>
							) : null
						}
						empty={door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
						note={
							door?.strip && !door.pending && door.titles.length > 0 ? (
								<Note strip={door.strip} wide />
							) : guestList ? (
								<SortedLine taste={taste} answered={list.answered} />
							) : null
						}
						under={
							guestList ? (
								<>
									{/* A phone's bar is the switch's: the rolls so far stand under the two rows there. */}
									{trail.length > 0 ? (
										<nav className="r-trail r-trail-under" aria-label="Rolled so far">
											{crumbs}
										</nav>
									) : null}
									<Others taste={taste} onRoll={() => rollNow(true)} />
									<Beyond taste={taste} spark={spark} above={above} />
								</>
							) : null
						}
					/>
				</div>
			</Stage>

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

			<div className="r-mini" aria-hidden={!away} {...(away ? { "data-on": "" } : {})}>
				<div className="r-wrap">
					<div className="r-mini-in">
						<span className="r-mini-name">{words.name}</span>
						<button
							type="button"
							className={primaryButtonClass("pill", "r-mini-roll")}
							onClick={onRoll}
							tabIndex={away ? undefined : -1}
						>
							<Die face={face} />
							{door ? "Roll the dice" : forYou ? "Roll again, for you" : "Roll again"}
						</button>
					</div>
				</div>
			</div>

			<div className="r-wrap r-discover-rest">
				<DiscoverLink />
			</div>

			<div className="r-after">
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
	key: "r",
	name: "It sorts for you",
	notes:
		"Variant k's title card with no quiz module: one switch on the list (Seen and loved any of these? Tap them) turns the rolled posters into love toggles, and from the first loved title the list itself answers, re-sorted best match first with a match on every poster, as does every roll after it; from two loved titles a strip offers picks from everything and the sign-up nudge. Keeps the painted room exactly as k frames it.",
	Guest,
	Member,
	deal: { parts: "2-3" },
}
export default variant
