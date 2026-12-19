import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { Link } from "@remix-run/react"
import {
	activityDay,
	activitySessions,
	newestBadgeSteps,
	type ActivityItem,
	type ActivityScope,
} from "~/domain/activity"
import { tastePath } from "~/domain/member-paths"
import type { ActivityPage } from "~/server/community/activity.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { TalkSpoiler } from "~/ui/talk/TalkText"
import { ReactionControls } from "~/ui/talk/Reactions"
import { SectionHeading } from "~/ui/heading"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { PosterImg, ScoreChip } from "~/ui/profile/parts"

type Row = ActivityPage["rows"][number]
export const activityVerbs = {
	rated: "rated",
	review: "reviewed",
	list: "made a share list",
	finished: "finished",
	badge: "reached",
}
function when(at: number, now: number) {
	const minutes = Math.floor((now - at) / 60000)
	if (minutes < 1) return "Just now"
	if (minutes < 60) return minutes + "m ago"
	if (minutes < 1440) return Math.floor(minutes / 60) + "h ago"
	return new Date(at).toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		timeZone: "UTC",
	})
}
const count = (n: number, one: string) => n + " " + one + (n === 1 ? "" : "s")
function titlesOf(rows: Row[]) {
	const titles = new Map<string, ActivityItem>()
	for (const row of rows)
		for (const item of row.items) if (!titles.has(item.href)) titles.set(item.href, item)
	return [...titles.values()]
}

type Links = { pick: Record<string, string>; open: () => void }

/**
 * Posters that fit the row's width, the last slot a "+N" tile; opening it wraps the rest onto more lines. Never
 * scrolls sideways.
 */
function Posters({
	items,
	link,
	big,
	pick,
	open,
}: Links & { items: ActivityItem[]; link?: string; big?: boolean }) {
	const box = useRef<HTMLDivElement>(null)
	const [fit, setFit] = useState(8)
	const [all, setAll] = useState(false)
	useLayoutEffect(() => {
		const row = box.current
		const tile = row?.firstElementChild
		if (!row || !tile) return
		const measure = () => {
			const gap = parseFloat(getComputedStyle(row).columnGap) || 0
			const width = tile.getBoundingClientRect().width
			setFit(Math.max(1, Math.floor((row.clientWidth + gap + 1) / (width + gap))))
		}
		measure()
		const watch = new ResizeObserver(measure)
		watch.observe(row)
		return () => watch.disconnect()
	}, [])
	const shown = all || items.length <= fit ? items : items.slice(0, fit - 1)
	const rest = items.length - shown.length
	const width = big ? "w-24" : "w-[min(5rem,calc((100%_-_1.5rem)/4))] sm:w-20"
	return (
		<div
			ref={box}
			className={`mt-2 flex shrink-0 items-start gap-2 sm:gap-3 ${all ? "flex-wrap" : "overflow-hidden"}`}
		>
			{shown.map((item) => (
				<Link
					key={item.href}
					to={link ?? item.href}
					{...pick}
					onClick={open}
					aria-label={item.title + (item.score ? " · " + item.score : "")}
					title={item.title}
					className={`relative shrink-0 overflow-hidden rounded-xl ring-inset hover:opacity-90 ${width}`}
				>
					<PosterImg title={item} width={96} />
					{item.score && (
						<span className="absolute right-2 bottom-2">
							<ScoreChip score={item.score} size="sm" />
						</span>
					)}
				</Link>
			))}
			{rest > 0 && (
				<button
					type="button"
					onClick={() => setAll(true)}
					aria-label={"Show " + rest + " more"}
					className={`flex aspect-[2/3] shrink-0 cursor-pointer items-center justify-center rounded-xl bg-white/5 text-sm font-bold text-gray-300 hover:bg-white/10 hover:text-white ${width}`}
				>
					+{rest}
				</button>
			)}
		</div>
	)
}

function Badges({ rows, pick, open }: Links & { rows: Row[] }) {
	const [all, setAll] = useState(false)
	const shown = all ? rows : rows.slice(0, 4)
	const rest = rows.length - shown.length
	return (
		<>
			{rows.length > 4 && count(rows.length, "badge") + ": "}
			{shown.map((row, i) => (
				<span key={row.id}>
					{i > 0 && (i === shown.length - 1 && !rest ? " and " : " · ")}
					<Link
						to={row.href ?? "#"}
						{...pick}
						onClick={open}
						className="font-semibold hover:underline"
						style={{ color: row.color }}
					>
						{row.label}
					</Link>
				</span>
			))}
			{rest > 0 && (
				<>
					{" · "}
					<button
						type="button"
						onClick={() => setAll(true)}
						className="cursor-pointer font-semibold text-gray-300 hover:text-white hover:underline"
					>
						{rest} more
					</button>
				</>
			)}
		</>
	)
}

function Titles({ items, unit, pick, open }: Links & { items: ActivityItem[]; unit: string }) {
	const title = (item: ActivityItem) => (
		<Link
			to={item.href}
			{...pick}
			onClick={open}
			className="font-semibold text-white hover:underline"
		>
			{item.title}
		</Link>
	)
	if (items.length === 1) return title(items[0])
	if (items.length === 2)
		return (
			<>
				{title(items[0])} and {title(items[1])}
			</>
		)
	return <span>{count(items.length, unit)}</span>
}

type Shown = { text: string; proof: string } | null
/** A review keeps its text and spoiler cover; it is never merged into a session. */
function ReviewText({
	row,
	now,
	shown,
	setShown,
	pick,
	open,
}: Links & {
	row: Row
	now: number
	shown: Shown
	setShown: (next: Shown) => void
}) {
	if (!row.href) return null
	const uncover = async () => {
		if (!row.reveal) return null
		const response = await fetch(
			"/api/community/activity?reveal=" + encodeURIComponent(row.reveal),
			{ cache: "no-store" },
		)
		if (!response.ok) return null
		const next = await response.json()
		setShown(next)
		return next.text
	}
	return row.spoiler && (row.review != null || row.reveal) ? (
		<div className="min-w-0 max-w-prose">
			<TalkSpoiler
				key={row.reveal ? now : row.review}
				text={shown?.text ?? row.review ?? null}
				load={uncover}
				cover={row.reveal ? "Spoiler · tap to show" : null}
				className="mt-1 line-clamp-6 text-sm leading-6 break-words text-gray-300"
			/>
		</div>
	) : (
		<Link
			className="mt-1 line-clamp-6 max-w-prose text-sm leading-6 break-words text-gray-300 hover:text-white"
			to={row.href}
			{...pick}
			onClick={open}
		>
			{row.review ?? "Spoiler covered"}
		</Link>
	)
}

/** One member's session: the newest line beside the name, then "and …" lines for the other kinds. */
function ActivityLine({
	rows,
	now,
	scope,
	face,
}: {
	rows: Row[]
	now: number
	scope: ActivityScope
	face: boolean
}) {
	const lead = rows[0]
	const { handle, at } = lead
	const profile = tastePath(handle)
	// Each line's links carry that line's kind, so a badge opened from a session counts as a badge.
	const linksFor = (kind: Row["kind"]): Links => ({
		open: () => captureProductEvent("activity row opened", { kind, scope, place: "community" }),
		pick: {
			"data-activity-source": scope === "following" ? "following" : "pulse",
			"data-activity-kind": kind,
			"data-activity-handle": handle,
		},
	})
	const links = linksFor(lead.kind)
	const [revealed, setRevealed] = useState<Shown>(null)
	const of = (kind: Row["kind"]) => rows.filter((r) => r.kind === kind)
	const lines: { key: string; text: ReactNode; body?: ReactNode }[] = []
	if (lead.kind === "review" || lead.kind === "list") {
		const label = lead.kind === "list" ? (lead.label ?? lead.items[0]?.title) : lead.items[0]?.title
		lines.push({
			key: lead.id,
			text: (
				<>
					{activityVerbs[lead.kind]}{" "}
					<Link
						to={lead.href ?? lead.items[0]?.href ?? "#"}
						{...links.pick}
						onClick={links.open}
						className="font-semibold text-white hover:underline"
					>
						{label}
					</Link>
				</>
			),
			body: (
				<div className={lead.kind === "review" ? "flex items-start gap-3 sm:gap-4" : undefined}>
					{!!lead.items.length && (
						<Posters items={lead.items} link={lead.href} big={lead.kind === "review"} {...links} />
					)}
					{lead.kind === "review" && (
						<div className="min-w-0 flex-1">
							<ReviewText row={lead} now={now} shown={revealed} setShown={setRevealed} {...links} />
						</div>
					)}
				</div>
			),
		})
	} else {
		const order = [...new Set(rows.map((r) => r.kind))]
		for (const kind of order) {
			if (kind === "badge") {
				lines.push({
					key: kind,
					text: (
						<>
							reached <Badges rows={newestBadgeSteps(of(kind))} {...linksFor(kind)} />
						</>
					),
				})
				continue
			}
			const titles = titlesOf(of(kind))
			const unit = kind === "finished" ? "show" : "title"
			lines.push({
				key: kind,
				text: (
					<>
						{activityVerbs[kind]} <Titles items={titles} unit={unit} {...linksFor(kind)} />
					</>
				),
				body: <Posters items={titles} big={titles.length === 1} {...linksFor(kind)} />,
			})
		}
	}
	// A session reacts on its row that already has reactions, else its newest row, so pills don't move when the
	// member adds more activity. A revealed spoiler review switches to its uncovered target.
	const reacted = rows.find((r) => r.reactions.length > 0) ?? lead
	const target = revealed ? lead.reveal : reacted.target
	const reactions = reacted.reactions
	return (
		<li className="ph-no-capture flex gap-3 py-3 motion-safe:animate-fade-in sm:gap-4">
			{face ? (
				<Link to={profile} aria-label={"@" + handle} className="h-fit">
					<ProfileAvatar
						size="sm"
						handle={handle}
						avatar={lead.avatar ?? { url: null, color: "amber" }}
					/>
				</Link>
			) : (
				<span className="w-11 shrink-0" />
			)}
			<div className="min-w-0 flex-1">
				<div className="flex items-start justify-between gap-2">
					<p className="min-w-0 text-[15px] leading-7 wrap-anywhere text-gray-300">
						<Link className="font-bold text-white hover:underline" to={profile}>
							@{handle}
						</Link>{" "}
						{lines[0]?.text}
						<time
							dateTime={new Date(at).toISOString()}
							className="ml-2 whitespace-nowrap text-sm text-gray-500"
						>
							{when(at, now)}
						</time>
					</p>
					{(target || reactions.length > 0) && (
						<div className="-my-2 flex shrink-0 items-center gap-1">
							<ReactionControls target={target} proof={revealed?.proof} reactions={reactions} />
						</div>
					)}
				</div>
				{lines[0]?.body}
				{lines.slice(1).map((line) => (
					<div key={line.key} className="mt-2">
						<p className="text-[15px] leading-7 wrap-anywhere text-gray-300">
							<span className="text-gray-500">and </span>
							{line.text}
						</p>
						{line.body}
					</div>
				))}
			</div>
		</li>
	)
}
export function ActivityRows({ page }: { page: ActivityPage }) {
	const groups = new Map<string, Row[][]>()
	for (const session of activitySessions(page.rows, page.now)) {
		const day = activityDay(session[0].at, page.now)
		groups.set(day, [...(groups.get(day) ?? []), session])
	}
	if (!groups.size) return <p className="mt-6 text-gray-400">Nothing this week.</p>
	return (
		<>
			{[...groups].map(([day, sessions]) => (
				<section key={day} className="mt-6">
					<SectionHeading size="group">{day}</SectionHeading>
					<ul className="divide-y divide-white/[0.06]">
						{sessions.map((rows, i) => (
							<ActivityLine
								key={rows[0].handle + ":" + rows[0].id}
								rows={rows}
								scope={page.scope}
								now={page.now}
								face={sessions[i - 1]?.[0].handle !== rows[0].handle}
							/>
						))}
					</ul>
				</section>
			))}
		</>
	)
}
