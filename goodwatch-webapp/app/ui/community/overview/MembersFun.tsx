// "Fun across members": one chapter, then up to four facts with one shape each (a small caps label, a sentence, a
// quiet line, a way onward) and one small picture labelled where it's drawn, so nothing needs a legend: the trope that
// wins members over and the one that doesn't, the taste most share and the one that splits them, the title everyone
// agrees on and the one nobody does, and where members part ways with IMDb. Anonymous throughout; the numbers come
// from the daily /stats snapshot (server/community/members-fun.server.ts).
import { Link } from "@remix-run/react"
import type { ReactNode } from "react"
import type {
	FunTitle,
	FunTasteView,
	FunTropeView,
	MembersFun as Fun,
	RangeTitle,
	VersusTitle,
} from "~/server/community/members-fun.server"
import { COMMUNITY_PATHS } from "~/domain/member-paths"
import { MoreLink } from "~/ui/info-page"
import { PosterImg, vibe } from "~/ui/profile/parts"
import { SectionHead } from "~/ui/profile/taste/parts"
import { LIFT } from "./parts"
import { cap, num, share } from "./words"

const MEMBER_STATS = "/stats#members"

/** A word that carries its colour in a sentence. */
function Hue({ color, children }: { color: string; children: ReactNode }) {
	return (
		<span className="font-semibold" style={{ color }}>
			{children}
		</span>
	)
}
const W = ({ children }: { children: ReactNode }) => (
	<span className="font-semibold text-white">{children}</span>
)

/** The small line that opens every picture: what this part shows, in plain words. */
const CUE = "text-sm text-gray-400"

function Arrow({ up }: { up: boolean }) {
	return (
		<svg
			aria-hidden
			viewBox="0 0 12 12"
			className={`size-3 shrink-0 ${up ? "" : "rotate-180"}`}
			style={{ color: vibe(up ? 9 : 3) }}
		>
			<path
				d="M6 10.5V2M2.5 5.5 6 2l3.5 3.5"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.75"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	)
}

function SmallPoster({
	t,
	width = 180,
	className = "",
}: {
	t: FunTitle
	width?: number
	className?: string
}) {
	return (
		<Link
			to={t.href}
			prefetch="intent"
			title={t.title}
			aria-label={t.title}
			className={`block shrink-0 overflow-hidden rounded-lg ring-1 ring-white/10 ${LIFT} ${className}`}
		>
			<PosterImg title={t} width={width} />
		</Link>
	)
}

function Fact({
	label,
	say,
	line,
	more,
	children,
}: {
	label: string
	say: ReactNode
	line: ReactNode
	more: { to: string; label: string }
	children: ReactNode
}) {
	return (
		// Phones read sentence, picture, way onward; wide screens keep the way onward under the sentence, left of the
		// picture, so every fact has the same left column.
		<li className="cov-rise grid items-start gap-y-7 border-t border-white/10 py-12 first:border-t-0 first:pt-0 last:pb-0 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_1fr] lg:gap-x-16 lg:gap-y-6">
			<div className="flex max-w-md flex-col lg:col-start-1 lg:row-start-1">
				<p className="text-xs font-bold tracking-[0.14em] text-gray-500 uppercase">{label}</p>
				<h3 className="mt-3 text-lg leading-snug font-light text-pretty text-gray-300 sm:text-xl">
					{say}
				</h3>
				<p className="mt-3 text-sm leading-relaxed text-pretty text-gray-400">{line}</p>
			</div>
			<div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">{children}</div>
			<MoreLink to={more.to} className="text-sm lg:col-start-1 lg:row-start-2">
				{more.label}
			</MoreLink>
		</li>
	)
}

// ---------------------------------------------------------------------------------------------------------------
// Tropes: the one that wins members over and the one that doesn't, each with titles that play it straight. The two
// halves share their rows (subgrid), so the posters line up even when one line wraps.

function TropeHalf({ side, up }: { side: FunTropeView; up: boolean }) {
	return (
		<div className="row-span-4 grid grid-rows-subgrid">
			<p className={`flex items-center gap-1.5 ${CUE}`}>
				<Arrow up={up} />
				<span className="sm:hidden">{up ? "Scored higher" : "Scored lower"}</span>
				<span className="max-sm:hidden">
					{up ? "Members score it higher" : "Members score it lower"}
				</span>
			</p>
			<Link
				to={side.href}
				prefetch="intent"
				className="group flex w-fit items-baseline gap-1.5 text-lg font-semibold text-white"
			>
				<span className="decoration-white/40 underline-offset-4 group-hover:underline">
					{side.label}
				</span>
				<span
					aria-hidden
					className="text-gray-500 transition-transform duration-200 group-hover:translate-x-0.5"
				>
					→
				</span>
			</Link>
			<p className="text-sm text-pretty text-gray-400">{side.line}</p>
			<ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
				{side.titles.slice(0, 3).map((t, i) => (
					<li key={t.href} className={i === 2 ? "max-sm:hidden" : ""}>
						<SmallPoster t={t} className="w-full" />
					</li>
				))}
			</ul>
		</div>
	)
}

function Tropes({ tropes }: { tropes: NonNullable<Fun["tropes"]> }) {
	const { up, down } = tropes
	return (
		<Fact
			label="Tropes"
			say={
				<>
					Stories <W>{up.say}</W> win members over. Stories {down.say}?{" "}
					<span className="whitespace-nowrap text-amber-400">Not so much.</span>
				</>
			}
			line={`${cap(share(up.above))} members score ${up.label} stories above their own usual. For ${down.label}, only ${share(down.above)} do.`}
			more={{ to: up.href, label: `More ${up.label} stories` }}
		>
			<div className="grid grid-cols-2 grid-rows-[repeat(4,auto)] gap-x-4 gap-y-1 sm:gap-x-8">
				<TropeHalf side={up} up />
				<TropeHalf side={down} up={false} />
			</div>
		</Fact>
	)
}

// ---------------------------------------------------------------------------------------------------------------
// Taste: how many members lean which way, as a quiet histogram. Bars right of the middle are members whose scores rise
// with the trait (in its colour), left of it the ones whose scores fall (gray), the faint middle the ones it barely
// moves. The words under each end say the shares, in the same colours, so the picture reads itself.

const LOWER = "rgb(156 163 175 / 0.6)"
/** A bin's middle as a correlation, -0.7 to 0.7. */
const binCenter = (i: number, n: number) => (-1 + (2 * (i + 0.5)) / n) * 0.7

function TasteStrip({ s, max, first }: { s: FunTasteView; max: number; first: boolean }) {
	const n = s.bins.length
	// Bars grow from the middle outwards.
	const bars = s.bins.map((count, i) => ({
		count,
		at: binCenter(i, n),
		delay: Math.abs(i - (n - 1) / 2) * 18,
	}))
	return (
		<figure className="flex flex-col gap-2.5">
			<figcaption className="text-base font-semibold" style={{ color: s.color }}>
				{cap(s.phrase)}
			</figcaption>
			<div className="relative" aria-hidden>
				<div className="flex h-11 items-end gap-[2px] border-b border-white/15 sm:h-12 sm:gap-[3px]">
					{bars.map((bar) => (
						<span
							key={bar.at}
							className="cov-fun-bar block min-w-0 flex-1 rounded-t-[2px]"
							style={{
								height: bar.count ? `max(3px, ${(bar.count / max) * 100}%)` : 0,
								background:
									bar.at > 0.1 ? s.color : bar.at < -0.1 ? LOWER : "rgb(255 255 255 / 0.14)",
								transitionDelay: `${bar.delay}ms`,
							}}
						/>
					))}
				</div>
				<span className="absolute -bottom-1.5 left-1/2 h-3 w-px bg-white/30" />
			</div>
			<div className="relative flex items-start justify-between gap-6 text-xs sm:text-sm">
				{first && (
					<span
						aria-hidden
						className="absolute left-1/2 -translate-x-1/2 text-xs text-gray-500 max-sm:hidden"
					>
						No real difference
					</span>
				)}
				<span className="text-gray-400">
					<b className="font-semibold text-gray-200">{cap(share(s.punishes))}</b> score it lower
				</span>
				<span className="text-right" style={{ color: s.color }}>
					<b className="font-semibold">{cap(share(s.rewards))}</b> score it higher
				</span>
			</div>
		</figure>
	)
}

function Taste({ taste }: { taste: NonNullable<Fun["taste"]> }) {
	const [shared, split, punished] = taste.strips
	// One scale for all three, so a flat strip really is a spread-out room.
	const max = Math.max(1, ...taste.strips.flatMap((s) => s.bins))
	return (
		<Fact
			label="Taste"
			say={
				<>
					{shared.rewards >= 0.6 ? "Most members" : cap(share(shared.rewards))} reward{" "}
					<Hue color={shared.color}>{shared.phrase}</Hue>.{" "}
					<Hue color={split.color}>{cap(split.phrase)}</Hue> splits the room, and{" "}
					<Hue color={punished.color}>{punished.phrase}</Hue> mostly loses.
				</>
			}
			line={`From the ${num(taste.members)} members who share their Taste: how their scores move as a title has more of each.`}
			more={{ to: COMMUNITY_PATHS.find, label: "Find members with your taste" }}
		>
			<div className="flex flex-col gap-7 sm:gap-8">
				{taste.strips.map((s, i) => (
					<TasteStrip key={s.key} s={s} max={max} first={i === 0} />
				))}
			</div>
		</Fact>
	)
}

// ---------------------------------------------------------------------------------------------------------------
// Agreement: where most scores fall for the most agreed and the most divided title, both on one 1-to-10 scale that's
// numbered once underneath.

const at10 = (x: number) => `${((Math.min(10, Math.max(1, x)) - 1) / 9) * 100}%`
const RANGE_ROW =
	"grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-x-6"

function RangeRow({ t, label }: { t: RangeTitle; label: string }) {
	const narrow = t.high - t.low <= 2
	return (
		<li className={`${RANGE_ROW} items-center`}>
			<SmallPoster t={t} className="w-full" />
			<div className="flex min-w-0 flex-col">
				<p className={CUE}>{label}</p>
				<Link
					to={t.href}
					prefetch="intent"
					className="truncate text-base font-semibold text-white hover:underline"
				>
					{t.title}
				</Link>
				<div className="relative mt-4 h-3" aria-hidden>
					<span className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
					<span
						className="cov-fun-range absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full"
						style={{
							left: at10(t.low),
							width: `${((t.high - t.low) / 9) * 100}%`,
							background: `linear-gradient(to right, ${vibe(t.low)}, ${vibe(t.high)})`,
						}}
					/>
					<span
						className="cov-fun-pin absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-[3px] ring-gray-900"
						style={{ left: at10(t.average) }}
					/>
				</div>
				<p className="mt-3 text-sm text-gray-400">
					{narrow ? "Most give it " : "Anything from "}
					<b className="font-semibold text-gray-200">
						a {t.low} to {narrow ? "" : "a "}
						{t.high}
					</b>
					<span className="text-gray-500"> · {t.average.toFixed(1)} on average</span>
				</p>
			</div>
		</li>
	)
}

function Agree({ agree }: { agree: NonNullable<Fun["agree"]> }) {
	return (
		<Fact
			label="Agreement"
			say={
				<>
					Everyone agrees on <W>{agree.agreed.title}</W>. Nobody agrees on{" "}
					<span className="text-amber-400">{agree.split.title}</span>.
				</>
			}
			line={`${num(agree.agreed.members)} members scored ${agree.agreed.title}, ${num(agree.split.members)} scored ${agree.split.title}.`}
			more={{ to: MEMBER_STATS, label: "More in member stats" }}
		>
			<div className="flex flex-col gap-4">
				<ul className="flex flex-col gap-7">
					<RangeRow t={agree.agreed} label="Everyone agrees" />
					<RangeRow t={agree.split} label="Nobody agrees" />
				</ul>
				<div className={RANGE_ROW} aria-hidden>
					<span />
					<div className="relative h-4 border-t border-white/10">
						{Array.from({ length: 10 }, (_, i) => (
							<span
								key={i}
								className="absolute top-1.5 -translate-x-1/2 text-[11px] font-bold text-gray-500 tabular-nums"
								style={{ left: at10(i + 1) }}
							>
								{i + 1}
							</span>
						))}
					</div>
				</div>
			</div>
		</Fact>
	)
}

// ---------------------------------------------------------------------------------------------------------------
// Against IMDb: two short lists side by side, tougher and kinder. Each row says its two scores and ends on the gap,
// white where members are tougher and amber where they're kinder, the same colours as the sentence.

function GapRow({ t, kinder }: { t: VersusTitle; kinder: boolean }) {
	const gap = t.here - t.imdb
	return (
		<li className="flex items-center gap-3.5 py-3">
			<SmallPoster t={t} width={92} className="w-10" />
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<Link
					to={t.href}
					prefetch="intent"
					className="line-clamp-2 text-sm leading-snug font-semibold text-gray-200 hover:text-white hover:underline"
				>
					{t.title}
				</Link>
				<p className="text-xs text-gray-400 tabular-nums">
					<b className="font-semibold text-gray-200">{t.here.toFixed(1)}</b> here ·{" "}
					<b className="font-semibold text-gray-200">{t.imdb.toFixed(1)}</b> on IMDb
				</p>
			</div>
			<span
				className={`shrink-0 text-lg font-bold tabular-nums ${kinder ? "text-amber-400" : "text-white"}`}
			>
				{gap > 0 ? "+" : "−"}
				{Math.abs(gap).toFixed(1)}
			</span>
		</li>
	)
}

function GapList({ label, rows, kinder }: { label: string; rows: VersusTitle[]; kinder: boolean }) {
	return (
		<div className="flex flex-col">
			<p className={`flex items-center gap-1.5 border-b border-white/10 pb-2.5 ${CUE}`}>
				<Arrow up={kinder} />
				{label}
			</p>
			<ol className="flex flex-col divide-y divide-white/5">
				{rows.map((t) => (
					<GapRow key={t.href} t={t} kinder={kinder} />
				))}
			</ol>
		</div>
	)
}

function Imdb({ imdb }: { imdb: NonNullable<Fun["imdb"]> }) {
	const [worst] = imdb.below
	const [best] = imdb.above
	const say = imdb.showsTougher ? (
		<>
			Members are <W>tougher on shows</W> than IMDb is
			{imdb.franchise ? (
				<>
					, and a little <span className="text-amber-400">softer on {imdb.franchise}</span>.
				</>
			) : (
				"."
			)}
		</>
	) : (
		<>
			Members score <W>{worst.title}</W> lower than IMDb does, and{" "}
			<span className="text-amber-400">{best.title}</span> higher.
		</>
	)
	return (
		<Fact
			label="Versus IMDb"
			say={say}
			line={`${worst.title} gets ${worst.here.toFixed(1)} here and ${worst.imdb.toFixed(1)} on IMDb, the widest gap of all.`}
			more={{ to: MEMBER_STATS, label: "Every gap in member stats" }}
		>
			<div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
				<GapList label="Members score it lower than IMDb" rows={imdb.below} kinder={false} />
				<GapList label="Members score it higher than IMDb" rows={imdb.above} kinder />
			</div>
		</Fact>
	)
}

export function MembersFun({ fun }: { fun: Fun }) {
	return (
		<section
			id="fun"
			aria-labelledby="fun-h"
			className="flex scroll-mt-28 flex-col gap-12 sm:gap-16"
		>
			<div className="cov-rise">
				{fun.members ? (
					<SectionHead
						id="fun-h"
						eyebrow="Fun across members"
						lead="What"
						accent={`${num(fun.members)} members`}
						tail="reward, punish and can't agree on."
						sub="From every score ever given here, not just this week's."
					/>
				) : (
					<SectionHead
						id="fun-h"
						eyebrow="Fun across members"
						lead="What members"
						accent="agree on"
						tail="and what splits them."
					/>
				)}
			</div>
			<ol className="flex flex-col">
				{fun.tropes && <Tropes tropes={fun.tropes} />}
				{fun.taste && <Taste taste={fun.taste} />}
				{fun.agree && <Agree agree={fun.agree} />}
				{fun.imdb && <Imdb imdb={fun.imdb} />}
			</ol>
		</section>
	)
}
