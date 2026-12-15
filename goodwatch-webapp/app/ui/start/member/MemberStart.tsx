// A member's start page (docs/implementation/start-page-redesign.md): the same room and roll as a guest's, without
// the taste quiz (a member has For you), and with their own lists as tabs over the title card: Something new (the
// roll), then Your shows, Wishlist, For you and Popular now, the ones with titles first. A tab fills the results with
// its list, two rows of the site's cards and the way to the list's page.
//
// The dice acts on the tab that is open: on Something new it rolls another roll; on a list it shuffles that list with
// the roll's motion, so a press always brings other titles up. The Wishlist and For you show a random deal of their
// whole list, and the dice deals a new one (api.start.member-list.ts) that leaves out the titles on screen; Your shows
// keeps its shows in progress and with news in place and deals its Wishlist part the same way. A list the page has
// whole (and Popular now) is reordered in place.
//
// For you and Popular now can come later than the page (server/start-page/member.server.ts); their tabs are there from the
// start and show empty places until the list arrives, so nothing moves when it does. A member with nothing on any
// list gets the first steps under the results. Nothing on this page writes.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { Roll } from "~/domain/start-roll/roll"
import type { StartActivity } from "~/server/community/activity.server"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import type { StartTitle } from "~/ui/living-room/living-room-data"
import { usePathViewer } from "~/ui/navigation/NavigationContext"
import { Segmented } from "~/ui/selection/Segmented"
import useLocale from "~/utils/locale"
import { YepWatchCard } from "../YepWatch"
import { StartBrowse } from "../browse/StartBrowse"
import type { StartBrowseData } from "../browse/browse-data"
import { gradeOfRoll } from "../lighting/grades"
import { Die } from "../roll/Dice"
import { RollHero } from "../roll/RollHero"
import { RollResults, useColumns, useResultsList } from "../roll/RollResults"
import { RollStage } from "../roll/RollStage"
import { RollTrail } from "../roll/RollTrail"
import { StickyRoll } from "../roll/StickyRoll"
import { useLayout } from "../roll/browser"
import { MEMBER_LAYOUT, faceOf, tagKey } from "../roll/roll-model"
import { useOutOfSight } from "../roll/useOutOfSight"
import { useRoll } from "../roll/useRoll"
import { useRollPage } from "../roll/useRollPage"
import { FirstSteps } from "./FirstSteps"
import { fetchListDeal } from "./list-deal"
import {
	type TabKey,
	type TabTitle,
	type Strip,
	dealtKey,
	inOrder,
	movable,
	shuffleOrder,
	tabsOf,
	orderTabs,
	tileText,
	withDeal,
} from "./tabs"
import {
	type ArrivedLists,
	type MemberList,
	type MemberStartData,
	type MemberStartLater,
	PERSONAL_AT,
	memberShelf,
	withArrived,
} from "./member-data"

const NO_TAGS: Roll["tags"] = []
/** The tab of the roll. */
const ROLL_TAB = "roll"

/** What a member's list says when it is short, empty or couldn't be read, and where to go. */
function ListNote({ strip, wide }: { strip: Strip; wide?: boolean }) {
	return (
		<div className={wide ? "roll-note roll-note-wide" : "roll-note"}>
			<div className="min-w-0 flex-1">
				<p className="text-sm font-bold text-white sm:text-[15px]">{strip.title}</p>
				{strip.body ? <p className="mt-0.5 text-sm text-gray-400">{strip.body}</p> : null}
				{strip.progress !== undefined ? (
					<p className="mt-0.5 text-sm text-gray-400">
						{Math.min(strip.progress, PERSONAL_AT)} of {PERSONAL_AT} ratings so far.
					</p>
				) : null}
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

/** A list's shuffles: the dice's last deal (Your shows, the Wishlist, For you), its order after a reorder, and how many. */
type Shuffles = Partial<
	Record<TabKey, { deal?: MemberList<TabTitle>; order?: number[]; count: number }>
>

export function MemberStart({
	rolls,
	titles,
	data: first,
	later,
	browse,
}: {
	/** The server's deal, the member's own rolls among them. */
	rolls: readonly Roll[]
	/** Popular titles, for the shelf's cases the member's own titles leave free. */
	titles: readonly StartTitle[]
	data: MemberStartData
	later?: MemberStartLater
	browse: StartBrowseData
}) {
	const data = useArrived(first, later)
	const viewer = usePathViewer()
	const { language } = useLocale().locale
	const lists = useMemo(() => tabsOf(data, viewer), [data, viewer])
	// The tabs' order is fixed from the first render: a list that arrives later fills its tab in place.
	const [tabOrder] = useState(() => orderTabs(lists).map((list) => list.key))
	const [tab, setTab] = useState<TabKey | null>(null)
	/** Each list's shuffle: its order (by the cards' keys), and how often it was shuffled. */
	const [shuffles, setShuffles] = useState<Shuffles>({})
	/** How often the results changed without a roll (a tab, a shuffle): they come up anew each time. */
	const [changes, setChanges] = useState(0)
	/** The list whose next deal is on its way. */
	const [dealing, setDealing] = useState<TabKey | null>(null)

	const state = useRoll(rolls, tab)
	const page = useRollPage(state, false)
	const roll = state.roll
	const gone = useOutOfSight(false)

	// The way back to this history entry opens the tab it had.
	const returnTab = state.returnTab
	useLayout(() => {
		if (returnTab && tabOrder.includes(returnTab as TabKey)) setTab(returnTab as TabKey)
	}, [returnTab, tabOrder])

	const open = lists.find((list) => list.key === tab) ?? null
	const shuffle = open ? shuffles[open.key] : undefined
	const list = useMemo(
		() => (open ? inOrder(withDeal(open, shuffle?.deal), shuffle?.order) : null),
		[open, shuffle],
	)
	const turn = state.turn + changes

	const closeMenu = page.menu.close
	const showTab = (key: TabKey | null) => {
		if (key === tab) return
		closeMenu()
		setTab(key)
		setChanges((n) => n + 1)
	}
	const onShuffle = useCallback(() => {
		if (!list || dealing) return
		const key = list.key
		const shuffled = (next: { deal?: MemberList<TabTitle>; order?: number[] }) => {
			setShuffles((was) => ({ ...was, [key]: { ...next, count: (was[key]?.count ?? 0) + 1 } }))
			setChanges((n) => n + 1)
		}
		// What the page has, in a new order (also when a deal can't be read, so the press still shows).
		const reorder = () => {
			const order = shuffleOrder(list)
			if (order) shuffled({ deal: shuffle?.deal, order })
		}
		const dealt = dealtKey(list)
		if (!dealt) return reorder()
		setDealing(key)
		fetchListDeal(
			dealt,
			movable(list).map((title) => title.card.key),
			language,
		)
			.then((deal) => (deal.titles.length ? shuffled({ deal }) : reorder()))
			.catch(reorder)
			.finally(() => setDealing(null))
	}, [list, dealing, shuffle, language])
	// One of the trail's rolls: the page is the roll again.
	const onShow = (shown: Roll) => {
		setTab(null)
		page.onShow(shown)
	}

	// The room's shelf: the member's own titles, without any the results are showing (a list on show leaves the shelf
	// to the member's other lists).
	const listKey = list?.key
	const shelf = useMemo(() => {
		const all = memberShelf(
			{
				wishlist: listKey === "wishlist" ? null : data.wishlist,
				shows: listKey === "shows" ? null : data.shows,
				forYou: listKey === "forYou" ? null : data.forYou,
			},
			titles,
		)
		const shown = new Set(
			listKey ? [] : (roll?.titles ?? []).map((title) => `${title.media_type}:${title.tmdb_id}`),
		)
		return all.filter((title) => !shown.has(`${title.media_type}:${title.tmdb_id}`))
	}, [data, titles, roll, listKey])

	const columns = useColumns(MEMBER_LAYOUT)
	const results = useResultsList(roll, list, shuffle?.count ?? 0, MEMBER_LAYOUT, null)
	// A roll made by changing a tag is shown at once; its titles and its tags' descriptions follow.
	const whole = results.roll
	const fill = state.fill
	useEffect(() => {
		if (whole) fill(whole)
	}, [whole, fill])

	// A member with nothing on any list (and nothing still on its way): the first steps.
	const fresh =
		!!data.shows &&
		!!data.wishlist &&
		data.forYou !== undefined &&
		!data.shows.titles.length &&
		!data.wishlist.titles.length &&
		!data.forYou?.titles.length

	const others = useMemo(() => rolls.filter((other) => other.id !== roll?.id), [rolls, roll?.id])
	const name = list?.label ?? roll?.label ?? "Something new"
	const tile = list ? tileText(list, list.titles.length) : null
	const canShuffle = !!list && !list.pending && (movable(list).length > 1 || !!dealtKey(list))
	const dice = list
		? {
				face: faceOf(`${list.key}:${shuffle?.count ?? 0}`),
				busy: dealing === list.key,
				note: null,
				label: "Shuffle",
				disabled: !canShuffle,
				onRoll: onShuffle,
			}
		: {
				face: page.face,
				busy: state.busy || !roll,
				note: page.keepNote,
				label: "Roll again",
				onRoll: page.onRoll,
			}
	const { Menu } = page.menu
	return (
		<div className="roll-page">
			<RollStage
				grade={list ? null : gradeOfRoll(roll?.tags ?? NO_TAGS)}
				hue={list ? null : (roll?.hue ?? null)}
				shelf={shelf}
				guest={false}
			>
				<RollHero
					tabs={
						<div className="roll-tabs">
							<Segmented
								label="What the page shows"
								value={tab ?? ROLL_TAB}
								onChange={(key) => showTab(key === ROLL_TAB ? null : (key as TabKey))}
								options={[
									{
										key: ROLL_TAB,
										label: (
											<>
												<Die face={5} className="roll-tab-die" />
												Something new
											</>
										),
									},
									...tabOrder.flatMap((key) => {
										const found = lists.find((other) => other.key === key)
										return found ? [{ key: found.key as string, label: found.label }] : []
									}),
								]}
							/>
						</div>
					}
					kicker={
						list ? "Yours" : roll?.personal ? "From your taste" : roll ? "How about" : "One moment"
					}
					roll={roll}
					list={
						list && tile
							? { label: list.label, href: list.href, more: `${tile.top} ${tile.sub}` }
							: null
					}
					id={list ? `list:${list.key}` : (roll?.id ?? "none")}
					label={
						list
							? list.label
							: roll
								? `${roll.personal ? "From your taste" : "How about"}: ${roll.tags.map((tag) => tag.name).join(" + ")}`
								: undefined
					}
					others={others}
					turn={turn}
					keptKey={!list && state.kept ? tagKey(state.kept.tag) : null}
					openSlot={page.menu.slot}
					tagsBox={page.tagsBox}
					onTag={page.onTag}
					onTagsNear={page.onTagsNear}
					dice={dice}
					intro={false}
				/>
				<div className="roll-wrap roll-results" data-start-obstacle="">
					<RollResults
						list={results}
						layout={MEMBER_LAYOUT}
						columns={columns}
						guest={false}
						turn={turn}
						name={name}
						head={
							list ? null : (
								<RollTrail visited={state.visited} current={roll?.id ?? null} onShow={onShow} />
							)
						}
						href={null}
						link={
							// A list has its page over the dice and as its last card already.
							list || !roll ? null : (
								<PrimaryButton variant="outline" href={roll.href} className="roll-show">
									Show all
									<ArrowRightIcon aria-hidden />
								</PrimaryButton>
							)
						}
						empty={list?.strip && !list.pending ? <ListNote strip={list.strip} /> : null}
						note={
							list?.strip && !list.pending && list.titles.length > 0 ? (
								<ListNote strip={list.strip} wide />
							) : null
						}
					/>
				</div>
			</RollStage>

			{fresh ? (
				<section className="roll-wrap roll-first" aria-label="First steps">
					<FirstSteps ratings={data.ratings} posters={shelf} />
				</section>
			) : null}

			{Menu && roll && !list ? (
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
				on={gone.dice && !gone.stage}
				name={name}
				tags={list ? NO_TAGS : (roll?.tags ?? NO_TAGS)}
				canRoll={gone.dice}
				rollLabel={dice.label}
				rollDisabled={!!list && !canShuffle}
				dieFace={dice.face}
				onRoll={dice.onRoll}
			/>

			<div className="roll-after">
				<MemberAfter browse={browse} />
			</div>
		</div>
	)
}

/**
 * The start with the lists that came later. The first render is the server's (they're still on their way there), so
 * the page hydrates as it was sent; each list joins when its promise settles, and only while that promise is the
 * loader's current one (`withArrived`).
 */
function useArrived(data: MemberStartData, later: MemberStartLater | undefined): MemberStartData {
	const [arrived, setArrived] = useState<ArrivedLists>({})
	const forYou = later?.forYou
	const popular = later?.popular
	useEffect(() => {
		let live = true
		const join = <K extends keyof ArrivedLists>(
			key: K,
			list: Promise<MemberStartData[K]> | undefined,
		) =>
			list?.then(
				(value) => {
					if (live) setArrived((now) => ({ ...now, [key]: { from: list, value } }))
				},
				() => {
					if (live) setArrived((now) => ({ ...now, [key]: { from: list, value: null } }))
				},
			)
		join("forYou", forYou)
		join("popular", popular)
		return () => {
			live = false
		}
	}, [forYou, popular])
	return useMemo(
		() => withArrived(data, { forYou, popular }, arrived),
		[data, forYou, popular, arrived],
	)
}

// Keep the activity UI out of the guest's initial bundle. Also wait for paint on client-side navigation.
function MemberAfter({ browse }: { browse: StartBrowseData }) {
	const slot = useRef<HTMLDivElement>(null)
	const [content, setContent] = useState<ReactNode>(undefined)
	useEffect(() => {
		const controller = new AbortController()
		const { signal } = controller
		let observer: IntersectionObserver | undefined
		// Release the space when Browse is below the fold. If someone already scrolled
		// to Browse, don't pull its links out from under their pointer.
		function release(next: ReactNode = null) {
			if (signal.aborted) return
			const below = slot.current?.nextElementSibling
			if (!below || below.getBoundingClientRect().top >= window.innerHeight) {
				setContent(next)
				return
			}
			if (typeof IntersectionObserver === "undefined") return
			observer = new IntersectionObserver(([entry]) => {
				if (
					!signal.aborted &&
					!entry.isIntersecting &&
					entry.boundingClientRect.top >= window.innerHeight
				) {
					observer?.disconnect()
					setContent(next)
				}
			})
			observer.observe(below)
		}
		async function load() {
			try {
				const [{ MembersThisWeek }, response] = await Promise.all([
					import("./MembersThisWeek"),
					fetch("/api/community/activity?place=start", { signal, cache: "no-store" }),
				])
				const data: StartActivity | null = response.ok ? await response.json() : null
				if (!data?.rows.length) release()
				else if (!signal.aborted) {
					const section = <MembersThisWeek data={data} />
					setContent(<div className="min-h-80">{section}</div>)
					release(section)
				}
			} catch {
				release()
			}
		}
		let frame = requestAnimationFrame(() => {
			frame = requestAnimationFrame(() => void load())
		})
		return () => {
			observer?.disconnect()
			cancelAnimationFrame(frame)
			controller.abort()
		}
	}, [])
	// The invitation stays available even if activity is empty or unavailable.
	return (
		<>
			<div
				ref={slot}
				className={
					content === null
						? "mx-auto max-w-sm px-4"
						: "mx-auto grid max-w-7xl items-center gap-4 md:grid-cols-[minmax(0,1fr)_19rem] lg:grid-cols-[minmax(0,1fr)_23rem]"
				}
			>
				{content === undefined ? (
					<div data-start-activity="" aria-hidden="true" className="h-80" />
				) : (
					content
				)}
				<div className={content === null ? undefined : "mx-4 sm:mx-8 md:ml-0"}>
					<YepWatchCard />
				</div>
			</div>
			<StartBrowse data={browse} />
		</>
	)
}
