// The week's chapters: what everyone watched (the members' average on each poster, the faces of who watched it), what
// everyone loved (the most loved title with its poster and the faces who loved it, the runners-up beside it, a small
// score card), the shows people finished, and one review as a pull quote with this week's share lists under it. A
// chapter without enough to show leaves no trace.
import { Link } from "@remix-run/react"
import { COMMUNITY_PATHS, tastePath } from "~/domain/member-paths"
import type { CommunityOverview } from "~/server/community/overview.server"
import { Caption } from "~/ui/eyebrow"
import { MoreLink } from "~/ui/info-page"
import { PosterImg, ScoreChip } from "~/ui/profile/parts"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { PANEL } from "~/ui/profile/taste/parts"
import { ShareListTile } from "~/ui/share-lists/ShareListTile"
import { Chapter, CompactBars, Faces, FitGrid, LIFT } from "./parts"
import { Say, lovedBy, num, say } from "./words"

type Week = CommunityOverview
type Tally = Week["mostWatched"][number]

/** Scores counted before the loved chapter shows its score card. */
const SCORE_CARD_MIN = 50

/**
 * A title's poster with the members' average on it (bottom right, like the posters in the activity feed) and, when
 * asked, the faces of who watched it (bottom left).
 */
function ScoredPoster({
	t,
	width,
	big = false,
	faces = 0,
	className = "",
}: {
	t: Tally
	width: number
	big?: boolean
	/** How many faces fit on the poster (0: none). */
	faces?: number
	className?: string
}) {
	const who = t.faces.map((f) => "@" + f.handle).join(", ")
	return (
		<Link
			to={t.href}
			prefetch="intent"
			title={faces ? `${t.title} · ${who}` : t.title}
			aria-label={
				t.title +
				(t.average != null ? `, ${t.average} from members` : "") +
				(faces ? `, watched by ${who}` : "")
			}
			className={`relative block overflow-hidden ring-1 ring-white/10 ${LIFT} ${className}`}
		>
			<PosterImg title={t} width={width} />
			{faces > 0 && t.faces.length > 0 && (
				// Phones fit one face fewer beside the score.
				<span className="absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2">
					<span className="sm:hidden">
						<Faces faces={t.faces} members={t.members} max={Math.max(2, faces - 1)} still />
					</span>
					<span className="max-sm:hidden">
						<Faces faces={t.faces} members={t.members} max={faces} still />
					</span>
				</span>
			)}
			{t.average != null && (
				<span
					className={`absolute ${big ? "right-3 bottom-3" : "right-1.5 bottom-1.5 sm:right-2 sm:bottom-2"}`}
				>
					<ScoreChip score={t.average} size={big ? "md" : "sm"} />
				</span>
			)}
		</Link>
	)
}

export function Watched({ week }: { week: Week }) {
	const top = week.mostWatched
	if (top.length < 3) return null
	const [a] = top
	return (
		<Chapter
			id="watched"
			kicker="Most watched"
			lead={`${Say(a.members)} members watched`}
			accent={a.title}
			tail="."
		>
			<FitGrid
				items={top}
				rows={[2, 1]}
				cols="grid-cols-3 gap-x-3 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] sm:gap-x-5 sm:gap-y-8"
				render={(t) => (
					<li key={t.href} className="flex flex-col gap-2.5">
						<ScoredPoster t={t} width={180} faces={4} className="rounded-xl" />
						<div className="flex flex-col gap-0.5 px-0.5">
							<Link
								to={t.href}
								className="line-clamp-2 text-xs leading-snug font-semibold text-white hover:underline sm:text-sm"
							>
								{t.title}
							</Link>
							<span className="text-xs text-gray-400 sm:text-sm">{t.members} members</span>
						</div>
					</li>
				)}
			/>
		</Chapter>
	)
}

/** The runners-up as a short ranked list: poster, title, who loved it, their average. */
function AlsoLoved({ items }: { items: Tally[] }) {
	return (
		<div className="flex flex-col gap-4">
			<Caption>Also loved</Caption>
			<ol className="flex flex-col gap-3">
				{items.map((t, i) => (
					<li key={t.href}>
						<Link
							to={t.href}
							prefetch="intent"
							className="group -m-1.5 flex items-center gap-4 rounded-xl p-1.5 transition-colors duration-200 hover:bg-white/[0.04] focus-visible:bg-white/[0.04] focus-visible:outline-none"
						>
							<span className="w-4 shrink-0 text-right text-sm font-bold text-gray-500 tabular-nums">
								{i + 2}
							</span>
							<span className="w-11 shrink-0 overflow-hidden rounded-md ring-1 ring-white/10 sm:w-12">
								<PosterImg title={t} width={92} />
							</span>
							<span className="flex min-w-0 flex-1 flex-col gap-1.5">
								<span className="truncate font-semibold text-white group-hover:underline">
									{t.title}
								</span>
								<span className="flex items-center gap-2 text-sm text-gray-400">
									<Faces faces={t.faces} members={t.members} max={3} still />
									{say(t.members)} members
								</span>
							</span>
							{t.average != null && (
								<span className="shrink-0">
									<ScoreChip score={t.average} size="sm" />
								</span>
							)}
						</Link>
					</li>
				))}
			</ol>
		</div>
	)
}

/** This week's scores in one small card. */
function ScoreCard({ week }: { week: Week }) {
	return (
		<div className={`${PANEL} flex w-full flex-col gap-1 px-4 pt-3.5 pb-3`}>
			<p className="text-sm text-gray-400">
				<span className="font-semibold text-white">All scores, last 7 days</span>
				{week.average != null ? ` · average ${week.average}` : ""}
			</p>
			<CompactBars scores={week.scores} />
		</div>
	)
}

export function Loved({ week }: { week: Week }) {
	const scored = week.scores.reduce((a, b) => a + b, 0)
	const star = week.mostLoved[0]
	if (scored < SCORE_CARD_MIN && !star) return null
	const also = week.mostLoved.slice(1, 5)
	const card = scored >= SCORE_CARD_MIN ? <ScoreCard week={week} /> : null
	const faces = star && (
		<Faces
			faces={star.faces}
			members={star.members}
			max={6}
			label={lovedBy(
				star.faces.map((f) => f.handle),
				star.members,
			)}
		/>
	)
	return (
		<Chapter
			id="loved"
			kicker="Most loved"
			lead="Members gave"
			accent={`${num(week.scores[9])} perfect 10s`}
			tail="in the last 7 days."
		>
			{star ? (
				<div className="flex flex-col gap-10 lg:flex-row lg:gap-14">
					{/* The poster and its title read as one unit; the score card fills the foot of the text column. */}
					<div className="flex min-w-0 flex-1 gap-5 sm:gap-10">
						<ScoredPoster
							t={star}
							width={240}
							big
							className="w-32 shrink-0 self-start rounded-2xl shadow-2xl shadow-black/40 sm:w-52 lg:w-60"
						/>
						<div className="flex min-w-0 flex-1 flex-col justify-between gap-8 max-sm:self-center">
							<div className="flex flex-col gap-2.5 sm:gap-3.5 sm:pt-1">
								<h3 className="font-display text-2xl leading-[1.08] font-bold tracking-tight text-balance text-white sm:text-[2.6rem]">
									<Link to={star.href} prefetch="intent" className="hover:underline">
										{star.title}
									</Link>
								</h3>
								<div className="mt-1 max-sm:hidden">{faces}</div>
							</div>
							{card && <div className="max-w-md max-sm:hidden">{card}</div>}
						</div>
					</div>
					<div className="-mt-3 sm:hidden">{faces}</div>
					{also.length > 0 && (
						<div className="lg:w-80 lg:shrink-0 lg:border-l lg:border-white/10 lg:pl-12 xl:w-96">
							<AlsoLoved items={also} />
						</div>
					)}
					{card && <div className="sm:hidden">{card}</div>}
				</div>
			) : (
				card && <div className="max-w-md">{card}</div>
			)}
		</Chapter>
	)
}

export function Finished({ week }: { week: Week }) {
	const shows = week.finished
	if (shows.length < 3) return null
	return (
		<Chapter
			id="finished"
			kicker="Finished shows"
			lead="Members finished"
			accent={`${say(shows.length)} shows`}
			tail="in the last 7 days."
		>
			<FitGrid
				items={shows}
				rows={[2, 1]}
				cols="grid-cols-4 gap-x-2.5 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] sm:gap-x-3"
				render={(t) => (
					<li key={t.href} className="flex flex-col gap-2">
						<Link
							to={t.href}
							prefetch="intent"
							className={`relative block overflow-hidden rounded-xl ring-1 ring-white/10 ${LIFT}`}
						>
							<PosterImg title={t} width={100} />
							{t.score ? (
								<span className="absolute right-1.5 bottom-1.5">
									<ScoreChip score={t.score} size="sm" />
								</span>
							) : null}
						</Link>
						<Link
							to={t.href}
							className="line-clamp-2 px-0.5 text-xs leading-snug font-semibold text-gray-200 hover:underline sm:text-sm"
						>
							{t.title}
						</Link>
					</li>
				)}
			/>
		</Chapter>
	)
}

/** One review as a pull quote, and the share lists made this week under it (only when there are some). */
export function Said({ week }: { week: Week }) {
	const review = week.review
	if (!review) return null
	const t = review.title
	return (
		<Chapter
			id="said"
			kicker="Reviews"
			lead={week.reviews > 0 ? "Members wrote" : "A review of"}
			accent={
				week.reviews > 0 ? `${say(week.reviews)} review${week.reviews === 1 ? "" : "s"}` : t.title
			}
			tail={week.reviews > 0 ? "in the last 7 days." : "."}
			className="sm:gap-12"
		>
			<figure className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-x-8">
				<div className="lg:col-span-8">
					<span
						aria-hidden
						className="block font-display text-7xl leading-none font-black text-amber-400/80 sm:text-8xl"
					>
						“
					</span>
					<blockquote className="-mt-5 sm:-mt-7">
						<Link to={review.href} prefetch="intent" className="group block">
							<p className="font-display text-2xl leading-[1.3] font-bold tracking-tight text-balance text-white transition-colors group-hover:text-gray-100 sm:text-4xl sm:leading-[1.2]">
								{review.text}
							</p>
						</Link>
					</blockquote>
					<figcaption className="mt-7 flex items-center gap-4">
						<Link to={tastePath(review.handle)} aria-label={"@" + review.handle}>
							<ProfileAvatar
								size="sm"
								handle={review.handle}
								avatar={review.avatar ?? { url: null, color: "amber" }}
							/>
						</Link>
						<span className="min-w-0 leading-snug">
							<Link to={tastePath(review.handle)} className="font-bold text-white hover:underline">
								@{review.handle}
							</Link>{" "}
							<span className="text-gray-400">on</span>{" "}
							<Link to={t.href} className="font-semibold text-white hover:underline">
								{t.title}
							</Link>
						</span>
					</figcaption>
					<MoreLink to={`${COMMUNITY_PATHS.activity}?show=reviews`} className="mt-7">
						Read more reviews
					</MoreLink>
				</div>
				<Link
					to={review.href}
					prefetch="intent"
					aria-label={t.title + (t.score ? ` · ${t.score}` : "")}
					className={`relative hidden w-full overflow-hidden rounded-2xl shadow-2xl shadow-black/40 ring-1 ring-white/10 lg:col-span-3 lg:col-start-10 lg:mx-auto lg:block lg:w-4/5 ${LIFT}`}
				>
					<PosterImg title={t} width={300} />
					{t.score != null && (
						<span className="absolute right-3 bottom-3">
							<ScoreChip score={t.score} />
						</span>
					)}
				</Link>
			</figure>
			{week.lists.length > 0 && (
				<div className="grid grid-cols-2 gap-x-4 gap-y-6 border-t border-white/10 pt-10 sm:gap-x-6 lg:grid-cols-4 lg:gap-8">
					<div className="col-span-2 flex flex-col gap-3 lg:pt-2 lg:pr-10">
						<p className="text-xl font-semibold text-white">Share lists made in the last 7 days</p>
						<MoreLink to={COMMUNITY_PATHS.find} className="mt-1">
							More share lists
						</MoreLink>
					</div>
					<ul className="contents">
						{week.lists.map(({ handle, list }) => (
							<ShareListTile key={list.id} list={list} handle={handle} imagePriority="lazy">
								<Link
									to={tastePath(handle)}
									className="mt-1 inline-block text-sm text-gray-400 hover:text-white hover:underline"
								>
									by @{handle}
								</Link>
							</ShareListTile>
						))}
					</ul>
				</div>
			)}
		</Chapter>
	)
}
