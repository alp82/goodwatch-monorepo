// "Browse by group": one group at a time, and every way to move between them (the chips, the arrow keys on them, the
// stepper, the next group's name, a swipe). The group's lead stands on a stage; pressing one of its rows puts that one
// there. Every chip and the whole list are links to the group's own page; a plain press stays on this one.
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import {
	type CSSProperties,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react"
import type { Kind } from "~/domain/browse/address"
import { hubListPath } from "~/domain/tropes/hub-address"
import {
	type HubGroup,
	type HubGroupId,
	type HubList,
	type HubRow,
	type HubSection,
	hubGroup,
} from "~/domain/tropes/hub"
import { many } from "~/domain/tropes/pages"
import { WRAP, wash } from "~/ui/browse/base"
import { FOCUS, QUICK_T } from "~/ui/browse/motion"
import { MoreRow, Reveal } from "~/ui/details/page-ui"
import { CAPTION } from "~/ui/eyebrow"
import { SectionHeading } from "~/ui/heading"
import { StepButton, useStepRow } from "~/ui/row-arrows"
import { isPlainPress } from "~/utils/plain-press"
import { type To, tropeHref } from "./links"
import { useList, useWhole, warm } from "./requests"
import { CalmRow, Swap, Told } from "./trope"
import { usePickedInView } from "./use-picked-in-view"

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** The group's color as light from the top left, never a fill. */
export const glow = (color: string, share = 14) =>
	`radial-gradient(90% 120% at 10% 0%, color-mix(in oklab, ${color} ${share}%, transparent), transparent 70%)`

/** A group's light behind its section; a new color fades in (opacity only). */
export function Light({ color }: { color: string }) {
	const ref = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (reduced()) return
		ref.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" })
	}, [color])
	return (
		<div
			ref={ref}
			aria-hidden
			className="pointer-events-none absolute inset-0 -z-10"
			style={{ background: glow(color) }}
		/>
	)
}

/** A sideways row fades out at an edge it runs on past. */
function fadeEdges(edges: { start: boolean; end: boolean }): CSSProperties {
	const mask = `linear-gradient(to right, ${edges.start ? "#000" : "transparent"} 0, #000 3.5rem, #000 calc(100% - 3.5rem), ${edges.end ? "#000" : "transparent"} 100%)`
	return { maskImage: mask, WebkitMaskImage: mask }
}

/**
 * The groups as one row of chips that scrolls sideways; the picked one fills with its color and stays in view.
 * `onPick` takes a plain press; without it the chips are links between the groups' own pages.
 */
export function GroupChips({
	kind,
	groups,
	at,
	onPick,
	className = "",
}: {
	kind: Kind
	groups: readonly HubGroupId[]
	at: HubGroupId
	onPick?: (id: HubGroupId) => void
	className?: string
}) {
	const row = useStepRow<HTMLDivElement>([groups.length])
	usePickedInView(row.ref, at)
	const onKey = (ev: KeyboardEvent, i: number) => {
		const d = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0
		if (!d || !onPick) return
		ev.preventDefault()
		const next = groups[(i + d + groups.length) % groups.length]
		onPick(next)
		row.ref.current?.querySelector<HTMLElement>(`[data-group="${next}"]`)?.focus()
	}
	return (
		<div className={className}>
			<div
				ref={row.ref}
				onScroll={row.measure}
				role={onPick ? "tablist" : "navigation"}
				aria-label="Groups"
				data-sideways
				className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0.5"
				style={fadeEdges(row.edges)}
			>
				{groups.map((id, i) => {
					const g = hubGroup(id)
					const on = id === at
					return (
						<Link
							key={id}
							to={hubListPath(kind, { group: id })}
							prefetch={onPick ? "none" : "intent"}
							preventScrollReset={!onPick}
							{...(onPick
								? {
										role: "tab",
										id: `group-tab-${id}`,
										"aria-selected": on,
										"aria-controls": "group-panel",
										tabIndex: on ? 0 : -1,
									}
								: { "aria-current": on ? ("page" as const) : undefined })}
							data-on={on ? "" : undefined}
							data-group={id}
							onClick={(ev: MouseEvent) => {
								if (!onPick || !isPlainPress(ev)) return
								ev.preventDefault()
								onPick(id)
							}}
							onKeyDown={(ev) => {
								if (onPick && ev.key === " ") {
									ev.preventDefault()
									onPick(id)
								}
								onKey(ev, i)
							}}
							className={`flex shrink-0 cursor-pointer items-center gap-2 rounded-full py-2 pr-3.5 pl-3 text-[15px] font-semibold whitespace-nowrap ring-1 ${QUICK_T} ${FOCUS} ${on ? "text-white ring-transparent" : "bg-white/[0.04] text-gray-200 ring-white/10 hover:bg-white/[0.08] hover:text-white"}`}
							style={
								on
									? { background: wash(g.color, 32), boxShadow: `inset 0 0 0 1.5px ${g.color}` }
									: undefined
							}
						>
							<span aria-hidden className="h-2 w-2 rounded-full" style={{ background: g.color }} />
							{g.name}
						</Link>
					)
				})}
			</div>
		</div>
	)
}

function GroupHead({ group, aside }: { group: HubGroup; aside: ReactNode }) {
	return (
		<header className="flex items-end justify-between gap-4">
			<div className="min-w-0">
				<h3 className="font-display text-2xl leading-tight font-bold text-white sm:text-3xl">
					{group.name}
				</h3>
				<p className="mt-1 text-[15px] leading-snug text-gray-400">{group.line}</p>
			</div>
			{aside}
		</header>
	)
}

/** "3 of 12" between two round arrows: the same move as the chips, where the group's name stands. */
function GroupStepper({
	i,
	groups,
	step,
}: {
	i: number
	groups: readonly HubGroupId[]
	step: (d: number) => void
}) {
	const name = (d: number) => hubGroup(groups[(i + d + groups.length) % groups.length]).name
	return (
		<div className="flex shrink-0 items-center gap-2">
			<span className="text-[13px] font-medium text-gray-500 tabular-nums max-sm:hidden">
				{i + 1} of {groups.length}
			</span>
			<StepButton label={`Previous group: ${name(-1)}`} disabled={false} onClick={() => step(-1)}>
				<ChevronLeftIcon className="h-5 w-5" />
			</StepButton>
			<StepButton label={`Next group: ${name(1)}`} disabled={false} onClick={() => step(1)}>
				<ChevronRightIcon className="h-5 w-5" />
			</StepButton>
		</div>
	)
}

/** The way on at a group's end: the next group by name. */
export function NextGroup({
	kind,
	next,
	onPick,
}: {
	kind: Kind
	next: HubGroup
	onPick?: () => void
}) {
	return (
		<Link
			to={hubListPath(kind, { group: next.id })}
			prefetch={onPick ? "none" : "intent"}
			onClick={(ev) => {
				if (!onPick || !isPlainPress(ev)) return
				ev.preventDefault()
				onPick()
			}}
			className={`group/n flex cursor-pointer items-center gap-2 rounded-full bg-white/[0.05] py-2 pr-3 pl-4 text-sm font-semibold text-gray-200 ring-1 ring-white/10 ${QUICK_T} hover:bg-white/[0.09] hover:text-white ${FOCUS}`}
		>
			<span className="text-gray-400">Next group</span>
			<span aria-hidden className="h-2 w-2 rounded-full" style={{ background: next.color }} />
			{next.name}
			<ChevronRightIcon
				aria-hidden
				className={`h-4 w-4 text-gray-400 ${QUICK_T} group-hover/n:translate-x-0.5`}
			/>
		</Link>
	)
}

/** A sideways swipe on a phone steps. Vertical scrolling stays the page's; a row that scrolls sideways keeps its own. */
function useSwipe(ref: RefObject<HTMLElement | null>, step: (d: number) => void) {
	const latest = useRef(step)
	latest.current = step
	useEffect(() => {
		const el = ref.current
		if (!el) return
		let x = 0
		let y = 0
		const start = (e: TouchEvent) => {
			x = e.touches[0].clientX
			y = e.touches[0].clientY
		}
		const end = (e: TouchEvent) => {
			const dx = e.changedTouches[0].clientX - x
			const dy = e.changedTouches[0].clientY - y
			if ((e.target as HTMLElement).closest("[data-sideways]")) return
			if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 2) latest.current(dx < 0 ? 1 : -1)
		}
		el.addEventListener("touchstart", start, { passive: true })
		el.addEventListener("touchend", end, { passive: true })
		return () => {
			el.removeEventListener("touchstart", start)
			el.removeEventListener("touchend", end)
		}
	}, [ref])
}

/** Rows under a stage on a phone (the rest stand there from `sm`). */
const STAGE_ROWS_PHONE = 5
const GRID = "gap-x-2 gap-y-1 sm:grid-cols-2 lg:-mx-4 lg:grid-cols-4"

/** One trope explained, and under it the group's best known. Key it by the group, so another one starts on its lead. */
export function Stage({ section, kind, to }: { section: HubSection; kind: Kind; to: To }) {
	const [picked, setPicked] = useState<HubRow | null>(null)
	const items: HubRow[] = [section.lead, ...section.rows]
	const row = picked ?? section.lead
	const t = useWhole(kind, row) ?? row
	return (
		<>
			<Swap id={t.id} className="lg:min-h-[18.5rem]">
				<Told t={t} kind={kind} to={to} />
			</Swap>
			<div className="mt-8 border-t border-white/[0.07] pt-4">
				<p className={CAPTION}>Best known in {section.group.name}</p>
				<ul className={`mt-2 grid max-sm:[&>li:nth-child(n+6)]:hidden ${GRID}`}>
					{items.map((r) => (
						<li key={r.id}>
							<CalmRow
								t={r}
								on={r.id === row.id}
								onPick={() => setPicked(r)}
								onWarm={() => warm(kind, r.slug)}
							/>
						</li>
					))}
				</ul>
			</div>
		</>
	)
}

/** A group's tropes, a page at a time, without the ones its stage already shows. */
export function GroupRows({
	group,
	list,
	busy,
	more,
	stage,
	kind,
	to,
}: {
	group: HubGroup
	list: HubList
	busy: boolean
	more: () => void
	/** What the stage above the list shows. */
	stage?: HubSection
	kind: Kind
	to: To
}) {
	const end = list.at + list.rows.length
	const staged = stage ? [stage.lead.id, ...stage.rows.map((r) => r.id)] : []
	const onPhones = new Set(staged.slice(0, STAGE_ROWS_PHONE))
	const elsewhere = new Set(staged.slice(STAGE_ROWS_PHONE))
	return (
		<>
			<ul className={`grid ${GRID}`}>
				{list.rows
					.filter((r) => !onPhones.has(r.id))
					.map((r) => (
						<li key={r.id} className={elsewhere.has(r.id) ? "sm:hidden" : undefined}>
							<CalmRow t={r} href={tropeHref(to, kind, r)} />
						</li>
					))}
			</ul>
			{end < list.total && (
				<MoreRow
					href={hubListPath(kind, { group: group.id }, end)}
					onClick={more}
					busy={busy}
					className="mt-3"
				>
					Show more of {group.name}
				</MoreRow>
			)}
		</>
	)
}

/** The group's whole list in place, behind one quiet link. */
function WholeGroup({ section, kind, to }: { section: HubSection; kind: Kind; to: To }) {
	const { group } = section
	const { list, busy, load } = useList(kind, null)
	const [open, setOpen] = useState(false)
	const toggle = (ev: MouseEvent) => {
		if (!isPlainPress(ev)) return
		ev.preventDefault()
		setOpen(!open)
		if (!open && !list) load({ group: group.id }, 0)
	}
	return (
		<div>
			<Link
				to={hubListPath(kind, { group: group.id })}
				prefetch="none"
				aria-expanded={open}
				onClick={toggle}
				className={`shrink-0 rounded-sm text-sm font-bold whitespace-nowrap text-amber-300 hover:text-amber-200 ${FOCUS}`}
			>
				{open ? "Show fewer" : `All ${many(section.total)} in ${group.name}`}{" "}
				<span aria-hidden className={`inline-block ${QUICK_T} ${open ? "rotate-90" : ""}`}>
					›
				</span>
			</Link>
			{open && (
				<Reveal className="mt-3">
					{list ? (
						<GroupRows
							group={group}
							list={list}
							busy={busy}
							more={() => load({ group: group.id }, list.rows.length)}
							stage={section}
							kind={kind}
							to={to}
						/>
					) : (
						<div className="h-40" />
					)}
				</Reveal>
			)}
		</div>
	)
}

export function GroupsSection({
	sections,
	at,
	go,
	kind,
	to,
}: {
	sections: HubSection[]
	/** The group that is open; the first one when there's no such group. */
	at: HubGroupId | null
	go: (id: HubGroupId) => void
	kind: Kind
	to: To
}) {
	const groups = sections.map((s) => s.group.id)
	const i = Math.max(0, groups.indexOf(at as HubGroupId))
	const section = sections[i]
	const next = (d: number) => groups[(i + d + groups.length) % groups.length]
	const step = (d: number) => go(next(d))
	const panel = useRef<HTMLDivElement>(null)
	useSwipe(panel, step)
	if (!section) return null
	const { group } = section
	return (
		<section
			id="groups"
			aria-labelledby="groups-head"
			className="relative isolate mt-12 scroll-mt-32 border-t border-white/[0.06]"
		>
			<Light color={group.color} />
			<div className={`${WRAP} py-10 sm:py-12`}>
				<SectionHeading id="groups-head">Browse by group</SectionHeading>
				<GroupChips kind={kind} groups={groups} at={group.id} onPick={go} className="mt-4" />
				<div
					ref={panel}
					id="group-panel"
					role="tabpanel"
					aria-labelledby={`group-tab-${group.id}`}
					className="mt-8"
				>
					<Swap id={group.id}>
						<GroupHead group={group} aside={<GroupStepper i={i} groups={groups} step={step} />} />
						<div className="mt-7">
							<Stage key={group.id} section={section} kind={kind} to={to} />
						</div>
						<div className="mt-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
							<div className="min-w-0 flex-1 basis-full sm:basis-auto">
								<WholeGroup key={group.id} section={section} kind={kind} to={to} />
							</div>
							<NextGroup kind={kind} next={hubGroup(next(1))} onPick={() => step(1)} />
						</div>
					</Swap>
				</div>
			</div>
		</section>
	)
}

/** A group's own page: the same stage, then every trope of the group. */
export function GroupPage({
	group,
	groups,
	section,
	list: first,
	kind,
	to,
}: {
	group: HubGroup
	groups: readonly HubGroupId[]
	section: HubSection
	list: HubList
	kind: Kind
	to: To
}) {
	const { list, busy, load } = useList(kind, first)
	const next = groups[(groups.indexOf(group.id) + 1) % groups.length]
	// A later page of the list is only the list.
	const staged = first.at === 0
	if (!list) return null
	return (
		<section aria-label={group.name} className="relative isolate mt-8 border-t border-white/[0.06]">
			<Light color={group.color} />
			<div className={`${WRAP} py-8 sm:py-10`}>
				<h2 className="sr-only">Tropes of {group.name}</h2>
				<GroupChips kind={kind} groups={groups} at={group.id} />
				{staged && (
					<div className="mt-8">
						<Stage key={group.id} section={section} kind={kind} to={to} />
					</div>
				)}
				<div className={staged ? "mt-8 border-t border-white/[0.07] pt-4" : "mt-6"}>
					<GroupRows
						group={group}
						list={list}
						busy={busy}
						more={() => load({ group: group.id }, list.at + list.rows.length)}
						stage={staged ? section : undefined}
						kind={kind}
						to={to}
					/>
				</div>
				<div className="mt-6 flex justify-end">
					<NextGroup kind={kind} next={hubGroup(next)} />
				</div>
			</div>
		</section>
	)
}
