// Streaming changes (/streaming-changes): what arrived on and left each big US streaming service this month. The
// heading, one summary sentence and the lead cards (the totals against the same days of last month, the services that
// changed the most, the biggest jump), one table of every service, the month day by day, each service's best-known
// arrivals and departures, the moves between services, and how GoodWatch counts. Everything is in the server HTML with image sizes reserved, so nothing moves after the first
// paint; nothing animates.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import {
	type Tally,
	changeWords,
	periodWords,
	shortPeriodWords,
	yearOf,
} from "~/domain/streaming-changes"
import type {
	ChangeService,
	ChangeTitle,
	ServiceChanges,
	StreamingChangesData,
} from "~/server/streaming-changes.server"
import { Caption, Kicker } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { MoreLink } from "~/ui/info-page"
import { WRAP } from "~/ui/my-pages/style"
import { Logo, PosterImage, Score, Sub } from "~/ui/new-on-services/parts"
import { PANEL } from "~/ui/browse/base"

const counted = (n: number) => n.toLocaleString("en-US")
const signed = (n: number) => (n > 0 ? `+${counted(n)}` : n < 0 ? `−${counted(-n)}` : "0")
const ARRIVED = "text-sky-300"
const LEFT = "text-red-300"

const dateWords = (day: number) =>
	new Date(day).toLocaleDateString("en-US", {
		month: "long",
		day: "numeric",
		year: "numeric",
		timeZone: "UTC",
	})

/** The page's services as the Logo part takes them. */
const asLogo = (service: ChangeService) => ({
	id: 0,
	slug: service.slug,
	name: service.name,
	logo_path: service.logo_path ?? "",
})

/** "up 12% on November 1–13", or nothing without a base. */
function Versus({
	now,
	before,
	label,
}: {
	now: number
	before: number | undefined
	label: string
}) {
	const words = before === undefined ? null : changeWords(now, before)
	if (!words) return null
	return (
		<span className="block text-sm text-gray-400">
			{words} vs {label}
		</span>
	)
}

/** The services the page names, by slug, for their logos. */
const servicesOf = (data: StreamingChangesData) => {
	const map = new Map<string, ChangeService>()
	for (const service of data.services) map.set(service.slug, service)
	for (const move of data.moves)
		for (const service of [move.from, move.to]) map.set(service.slug, service)
	return map
}

/** Service logos side by side; `arrow` points from the first to the second (a move). */
function Logos({
	services,
	size,
	arrow = false,
}: {
	services: ChangeService[]
	size: number
	arrow?: boolean
}) {
	return (
		<span className="flex shrink-0 items-center gap-1">
			{services.map((service, i) => (
				<span key={service.slug} className="flex items-center gap-1">
					{arrow && i > 0 && <ArrowRightIcon className="h-3.5 w-3.5 text-gray-500" aria-hidden />}
					<Logo service={asLogo(service)} size={size} />
				</span>
			))}
		</span>
	)
}

/** The biggest move, as its two logos and words: "Paramount+ to HBO Max, 10". */
function TopMove({ data }: { data: StreamingChangesData }) {
	const top = data.moves[0]
	if (!top) return null
	return (
		<span className="mt-1 flex items-center gap-2 text-sm text-gray-400">
			<Logos services={[top.from, top.to]} size={20} arrow />
			<span className="min-w-0">
				Most from {top.from.name} to {top.to.name} ({counted(top.count)})
			</span>
		</span>
	)
}

const TONE = { arrived: ARRIVED, left: LEFT }

/** The lead under the summary sentence: the totals and the highlights as one set of cards. */
function LeadCards({ data }: { data: StreamingChangesData }) {
	const { total, periods } = data
	const earlier = periods.earlier ? shortPeriodWords(periods.earlier) : ""
	const services = servicesOf(data)
	return (
		<div className="flex flex-col gap-3">
			<dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
				<div className={`${PANEL} p-4`}>
					<dt>
						<Caption as="span">Arrived</Caption>
					</dt>
					<dd className="mt-1">
						<span className={`font-display text-4xl font-bold tabular-nums sm:text-5xl ${ARRIVED}`}>
							{counted(total.month.arrived)}
						</span>
						<Versus now={total.month.arrived} before={total.earlier?.arrived} label={earlier} />
					</dd>
				</div>
				<div className={`${PANEL} p-4`}>
					<dt>
						<Caption as="span">Left</Caption>
					</dt>
					<dd className="mt-1">
						<span className={`font-display text-4xl font-bold tabular-nums sm:text-5xl ${LEFT}`}>
							{counted(total.month.left)}
						</span>
						<Versus now={total.month.left} before={total.earlier?.left} label={earlier} />
					</dd>
				</div>
				<div className={`${PANEL} col-span-2 p-4 sm:col-span-1`}>
					<dt>
						<Caption as="span">Moved between services</Caption>
					</dt>
					<dd className="mt-1">
						<span className="font-display text-4xl font-bold tabular-nums text-white sm:text-5xl">
							{counted(data.moved)}
						</span>
						<TopMove data={data} />
					</dd>
				</div>
			</dl>
			{data.copy.highlights.length > 0 && (
				<ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2">
					{data.copy.highlights.map((item) => (
						<li key={item.label} className={`${PANEL} flex items-start gap-3 p-4`}>
							<Logos services={item.slugs.flatMap((slug) => services.get(slug) ?? [])} size={36} />
							<p className="min-w-0 leading-snug">
								<span className={`font-display text-2xl font-bold tabular-nums ${TONE[item.tone]}`}>
									{counted(item.value)}
								</span>{" "}
								<b className="font-semibold text-white">{item.label}</b>
								<span className="mt-0.5 block text-sm text-gray-400">{item.detail}</span>
							</p>
						</li>
					))}
				</ul>
			)}
		</div>
	)
}

const net = (tally: Tally) => tally.arrived - tally.left

function ServiceTable({ data }: { data: StreamingChangesData }) {
	const { periods } = data
	const month = periodWords(periods.month)
	return (
		<section aria-labelledby="services-heading">
			<SectionHeading id="services-heading">Every service, {month}</SectionHeading>
			<Sub>
				How many titles arrived on and left each service, with last month beside them on wider
				screens.
			</Sub>
			<div className={`${PANEL} mt-3 overflow-hidden`}>
				<table className="w-full text-left text-sm tabular-nums">
					<caption className="sr-only">
						Arrivals and departures per US streaming service, {month}, {yearOf(periods.month.from)}
					</caption>
					<thead className="text-xs text-gray-400">
						<tr className="border-b border-white/10">
							<th scope="col" className="py-3 pl-4 pr-2 font-semibold">
								Service
							</th>
							<th scope="col" className="px-2 py-3 text-right font-semibold">
								Arrived
							</th>
							<th scope="col" className="py-3 pl-2 pr-4 text-right font-semibold sm:pr-2">
								Left
							</th>
							<th scope="col" className="hidden px-2 py-3 text-right font-semibold sm:table-cell">
								Net
							</th>
							{periods.earlier && (
								<th scope="col" className="hidden px-2 py-3 text-right font-semibold md:table-cell">
									{periodWords(periods.earlier)}
								</th>
							)}
							{periods.lastMonth && (
								<th
									scope="col"
									className="hidden py-3 pl-2 pr-4 text-right font-semibold sm:table-cell"
								>
									All {periodWords(periods.lastMonth, true)}
								</th>
							)}
						</tr>
					</thead>
					<tbody className="divide-y divide-white/5">
						{data.services.map((service) => (
							<tr key={service.slug}>
								<th scope="row" className="py-2.5 pl-4 pr-2 font-semibold text-white">
									<a
										href={`#${service.slug}`}
										className="flex min-w-0 items-center gap-2.5 hover:underline"
									>
										<Logo service={asLogo(service)} size={28} />
										<span className="truncate">{service.name}</span>
									</a>
								</th>
								<td className={`px-2 py-2.5 text-right font-bold ${ARRIVED}`}>
									{counted(service.month.arrived)}
								</td>
								<td className={`py-2.5 pl-2 pr-4 text-right font-bold sm:pr-2 ${LEFT}`}>
									{counted(service.month.left)}
								</td>
								<td className="hidden px-2 py-2.5 text-right text-gray-200 sm:table-cell">
									{signed(net(service.month))}
								</td>
								{periods.earlier && (
									<td className="hidden whitespace-nowrap px-2 py-2.5 text-right text-gray-400 md:table-cell">
										{service.earlier
											? `${counted(service.earlier.arrived)} / ${counted(service.earlier.left)}`
											: "–"}
									</td>
								)}
								{periods.lastMonth && (
									<td className="hidden whitespace-nowrap py-2.5 pl-2 pr-4 text-right text-gray-400 sm:table-cell">
										{service.lastMonth
											? `${counted(service.lastMonth.arrived)} / ${counted(service.lastMonth.left)}`
											: "–"}
									</td>
								)}
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{periods.lastMonth && (
				<p className="mt-2 hidden text-xs text-gray-500 sm:block">
					Earlier months read arrived / left.
				</p>
			)}
		</section>
	)
}

/** The month day by day: arrivals up, departures down, on one shared scale. */
function Days({ data }: { data: StreamingChangesData }) {
	const peak = Math.max(1, ...data.days.flatMap((day) => [day.arrived, day.left]))
	const height = (n: number) => `${Math.max(n ? 2 : 0, Math.round((n / peak) * 100))}%`
	return (
		<section aria-labelledby="days-heading">
			<SectionHeading id="days-heading">Day by day</SectionHeading>
			<Sub>
				<span className={ARRIVED}>Arrivals</span> above the line,{" "}
				<span className={LEFT}>departures</span> below, over every service.
			</Sub>
			<div className={`${PANEL} mt-3 p-4`}>
				<ol className="flex h-56 items-stretch gap-[3px] sm:gap-1.5">
					{data.days.map((day) => {
						const date = new Date(day.day).getUTCDate()
						return (
							<li
								key={day.day}
								className="flex min-w-0 flex-1 flex-col"
								title={`${dateWords(day.day)}: ${counted(day.arrived)} arrived, ${counted(day.left)} left`}
							>
								<span className="sr-only">
									{dateWords(day.day)}: {counted(day.arrived)} arrived, {counted(day.left)} left
								</span>
								<span className="flex flex-1 items-end" aria-hidden>
									<span
										className="w-full rounded-t-sm bg-sky-400"
										style={{ height: height(day.arrived) }}
									/>
								</span>
								<span className="h-px bg-white/30" aria-hidden />
								<span className="flex flex-1 items-start" aria-hidden>
									<span
										className="w-full rounded-b-sm bg-red-300/80"
										style={{ height: height(day.left) }}
									/>
								</span>
								<span
									className={`mt-1 text-center text-[10px] text-gray-500 tabular-nums ${date % 2 === 0 ? "hidden sm:block" : ""}`}
									aria-hidden
								>
									{date}
								</span>
							</li>
						)
					})}
				</ol>
				<p className="mt-2 text-xs text-gray-500">
					The tallest bar is {counted(peak)} titles in one day.
				</p>
			</div>
		</section>
	)
}

/** A row of linked posters: it scrolls sideways on a phone and fills eight columns from `sm`. */
function TitleRow({ titles, label }: { titles: ChangeTitle[]; label: string }) {
	if (!titles.length) return null
	return (
		<div className="mt-3">
			<Caption as="p">{label}</Caption>
			<ul className="-mx-4 mt-2 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-8 sm:overflow-visible sm:px-0">
				{titles.map((title) => (
					<li key={title.key} className="w-[92px] shrink-0 sm:w-auto">
						<Link to={title.path} prefetch="intent" className="group block">
							<span className="relative block">
								<PosterImage
									path={title.poster_path}
									width={154}
									className="aspect-[2/3] h-auto w-full rounded-lg bg-white/5 object-cover ring-2 ring-gray-800 transition-opacity group-hover:opacity-80"
								/>
								<Score score={title.score} className="absolute right-1 top-1 h-6 text-xs" />
							</span>
							<span className="mt-1.5 block truncate text-xs font-semibold text-gray-100">
								{title.title}
							</span>
							{title.release_year && (
								<span className="block text-[11px] text-gray-500">{title.release_year}</span>
							)}
						</Link>
					</li>
				))}
			</ul>
		</div>
	)
}

function Service({ service, data }: { service: ServiceChanges; data: StreamingChangesData }) {
	const month = periodWords(data.periods.month)
	return (
		<section id={service.slug} aria-labelledby={`${service.slug}-heading`} className="scroll-mt-24">
			<div className="flex items-center gap-3">
				<Logo service={asLogo(service)} size={40} className="rounded-xl" />
				<div className="min-w-0">
					<SectionHeading as="h3" size="group" className="truncate">
						<span id={`${service.slug}-heading`}>{service.name}</span>
					</SectionHeading>
					<p className="text-sm text-gray-400">
						<b className={ARRIVED}>{counted(service.month.arrived)} arrived</b> ·{" "}
						<b className={LEFT}>{counted(service.month.left)} left</b>, {month}
					</p>
				</div>
			</div>
			<TitleRow titles={service.left} label={`Best known that left ${service.name}`} />
			<TitleRow titles={service.arrived} label={`Best known that arrived`} />
			<Link
				to={service.path}
				prefetch="intent"
				className="mt-1 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-gray-300 hover:text-white"
			>
				New on {service.name} in the last 14 days
				<ArrowRightIcon className="h-4 w-4" aria-hidden />
			</Link>
		</section>
	)
}

function Moves({ data }: { data: StreamingChangesData }) {
	if (!data.moves.length) return null
	return (
		<section aria-labelledby="moves-heading">
			<SectionHeading id="moves-heading">Moved between services</SectionHeading>
			<Sub>
				Titles that left one service and arrived on another within three days,{" "}
				{periodWords(data.periods.month)}.
			</Sub>
			<ul className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-2">
				{data.moves.map((move) => (
					<li key={`${move.from.slug}-${move.to.slug}`} className={`${PANEL} p-4`}>
						<p className="flex items-center gap-2 text-sm font-semibold text-white">
							<Logo service={asLogo(move.from)} size={28} />
							<span className="truncate">{move.from.name}</span>
							<ArrowRightIcon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden />
							<Logo service={asLogo(move.to)} size={28} />
							<span className="truncate">{move.to.name}</span>
							<span className="ml-auto shrink-0 font-display text-2xl font-bold tabular-nums">
								{counted(move.count)}
							</span>
						</p>
						<ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-sm">
							{move.titles.map((title) => (
								<li key={title.key}>
									<Link
										to={title.path}
										prefetch="intent"
										className="text-gray-300 hover:text-white hover:underline"
									>
										{title.title}
										{title.release_year ? ` (${title.release_year})` : ""}
									</Link>
								</li>
							))}
						</ul>
					</li>
				))}
			</ul>
		</section>
	)
}

function HowWeCount({ data }: { data: StreamingChangesData }) {
	return (
		<section aria-labelledby="how-heading" className="max-w-3xl">
			<SectionHeading id="how-heading">How GoodWatch counts</SectionHeading>
			<div className="mt-3 flex flex-col gap-3 leading-relaxed text-gray-300">
				<p>
					Every day GoodWatch reads the full US catalog of each service on this page and checks
					every title that appeared or disappeared against the title's own list of offers. GoodWatch
					keeps each of those days, and these numbers count that history, not press releases or
					"coming soon" lists. Streaming data from JustWatch, through TMDB.
				</p>
				<p>
					A title <b className="text-white">arrives</b> on the first day it streams on a service
					with a subscription, free or ad-supported plan, after a time when it didn't. It{" "}
					<b className="text-white">leaves</b> on the first day none of the service's plans carry
					it. A service's plans count as one service (Netflix with ads is Netflix), a change of plan
					or a gap of a single day is not a departure, and rent and buy offers are not counted. A
					title on two services counts once on each.
				</p>
				<p>
					The counts start on November 1, 2026, when the daily checks covered every service on this
					page. A day counts in UTC. The page reads the history again every hour; the latest day
					here is {dateWords(data.through)}.
				</p>
			</div>
		</section>
	)
}

function More({ data }: { data: StreamingChangesData }) {
	return (
		<nav aria-labelledby="more-heading">
			<SectionHeading id="more-heading">More on US streaming</SectionHeading>
			<ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
				<li>
					<MoreLink to="/new/us">New on streaming in the US</MoreLink>
				</li>
				{data.services.slice(0, 4).map((service) => (
					<li key={service.slug}>
						<MoreLink to={service.path}>New on {service.name}</MoreLink>
					</li>
				))}
				<li>
					<MoreLink to="/stats">GoodWatch in numbers</MoreLink>
				</li>
			</ul>
		</nav>
	)
}

export function StreamingChangesPage({ data }: { data: StreamingChangesData | null }) {
	if (!data)
		return (
			<div className={`${WRAP} pb-28 pt-8`}>
				<PageTitle className="text-4xl text-white">Streaming changes</PageTitle>
				<p className="mt-3 max-w-xl text-gray-300">
					GoodWatch is counting this month's arrivals and departures. Look again in a few minutes.
				</p>
			</div>
		)
	// The first sentence of the intro; its other facts are the cards (the Dataset keeps every sentence).
	const [summary] = data.copy.intro
	return (
		<div className="pb-28">
			<header className={`${WRAP} flex flex-col pb-12 pt-6 sm:pt-10`}>
				<Kicker>Streaming changes · United States</Kicker>
				<PageTitle className="mt-3 max-w-4xl text-4xl leading-[1.05] text-white md:text-6xl">
					{data.copy.heading}
				</PageTitle>
				<p className="mt-4 max-w-2xl text-lg leading-relaxed text-gray-200">{summary}</p>
				<p className="mt-2 text-sm text-gray-400">
					Counts through {dateWords(data.through)}. Updated every day.
				</p>
				<div className="mt-6">
					<LeadCards data={data} />
				</div>
			</header>
			<div className={`${WRAP} flex flex-col gap-14`}>
				<ServiceTable data={data} />
				<Days data={data} />
				<section aria-labelledby="titles-heading">
					<SectionHeading id="titles-heading">
						What left and arrived, service by service
					</SectionHeading>
					<Sub>
						The best-known titles first, by how many ratings they have. A title that left and came
						back is not named as gone.
					</Sub>
					<div className="mt-5 flex flex-col gap-10">
						{data.services.map((service) => (
							<Service key={service.slug} service={service} data={data} />
						))}
					</div>
				</section>
				<Moves data={data} />
				<HowWeCount data={data} />
				<More data={data} />
			</div>
		</div>
	)
}
