// PROTOTYPE - throwaway (community activity exploration). Shared pieces for the variants: member chips, event rows,
// bursts, the neighbor histogram, follow buttons. Built from the site's real components (ProfileAvatar, MovieTvCard
// with OwnerScore, ScoreRing, ShareListTile, buttons, headings).
import { Link } from "@remix-run/react"
import { type ReactNode, useState } from "react"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { OwnerScore } from "~/ui/poster-card/OwnerScore"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import type { PosterProps } from "~/ui/Poster"
import type { Score } from "~/server/scores.server"
import { titlePath } from "~/utils/helpers"
import { getVibeColorValue } from "~/utils/ratings"
import {
	type ActivityEvent,
	type FeedItem,
	type Member,
	type Title,
	memberByHandle,
	tierOf,
	whenOf,
} from "./data"

export const hrefOf = (t: Title) => titlePath(t.mediaType, t.tmdbId, t.title)

// ---------- Members ----------

/** The profile avatar at the site's sizes, plus a smaller `xs` for stacks and compact rows. */
export function Avatar({ member, size = "sm" }: { member: Member; size?: "xs" | "sm" | "md" }) {
	if (size === "xs")
		return (
			<span className="inline-flex [&>*]:size-8! [&>*]:text-sm! [&>*]:ring-2!">
				<ProfileAvatar handle={member.handle} avatar={member.avatar} size="sm" />
			</span>
		)
	return (
		<ProfileAvatar
			handle={member.handle}
			avatar={member.avatar}
			size={size === "md" ? "md" : "sm"}
		/>
	)
}

/** "@ana" as the profile link. Prototype members don't exist, so it's a styled name, not a link. */
export function Handle({ handle, className = "" }: { handle: string; className?: string }) {
	return (
		<span
			className={`font-semibold text-white decoration-white/40 underline-offset-2 hover:underline ${className}`}
		>
			@{handle}
		</span>
	)
}

/** A row of overlapping avatars: "who" at a glance. */
export function AvatarStack({ members, max = 5 }: { members: Member[]; max?: number }) {
	const shown = members.slice(0, max)
	const more = members.length - shown.length
	return (
		<span className="flex items-center">
			{shown.map((member, i) => (
				<span key={member.handle} className={i ? "-ml-2" : ""}>
					<Avatar member={member} size="xs" />
				</span>
			))}
			{more > 0 && (
				<span className="-ml-2 flex size-8 items-center justify-center rounded-full bg-gray-800 text-xs font-bold text-gray-200 ring-2 ring-gray-950">
					+{more}
				</span>
			)}
		</span>
	)
}

/** Follow / Following, local only: the follow table doesn't exist yet. */
export function FollowButton({
	handle,
	following,
	onChange,
	size = "md",
}: {
	handle: string
	following?: boolean
	onChange?: (next: boolean) => void
	size?: "sm" | "md"
}) {
	const [own, setOwn] = useState(false)
	const on = following ?? own
	const box = size === "sm" ? "h-8 px-3 text-sm" : "h-9 px-4 text-sm"
	return (
		<button
			type="button"
			aria-pressed={on}
			aria-label={on ? `Unfollow @${handle}` : `Follow @${handle}`}
			onClick={() => (onChange ? onChange(!on) : setOwn(!on))}
			className={`${box} shrink-0 rounded-full font-bold transition-[background-color,color,transform] duration-150 active:scale-95 ${
				on
					? "bg-white/[0.12] text-white ring-1 ring-white/15 hover:bg-white/20"
					: "bg-transparent text-amber-300 ring-1 ring-amber-400/55 ring-inset hover:bg-amber-400/12"
			}`}
		>
			{on ? "Following" : "Follow"}
		</button>
	)
}

/** One member to follow: avatar, handle, the Compare tastes tier in words, and why they're suggested. */
export function MemberSuggestion({
	member,
	reason,
	following,
	onFollow,
}: {
	member: Member
	reason?: ReactNode
	following?: boolean
	onFollow?: (next: boolean) => void
}) {
	return (
		<li className="flex items-center gap-3 py-2.5">
			<Avatar member={member} />
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm">
					<Handle handle={member.handle} />
				</p>
				<p className="truncate text-sm text-gray-200">{tierOf(member)}</p>
				{reason ? <p className="truncate text-xs text-gray-400">{reason}</p> : null}
			</div>
			<FollowButton handle={member.handle} following={following} onChange={onFollow} size="sm" />
		</li>
	)
}

// ---------- Titles ----------

const CARD_SIZES = (px: number): PosterProps["sizes"] => [[null, `${px}px`]]

/** The site's poster card; with `by` and `score`, that member's score as the filled square. */
export function Poster({
	title,
	by,
	score,
	width = 112,
	className = "",
}: {
	title: Title
	by?: string
	score?: number
	width?: number
	className?: string
}) {
	return (
		<div className={`shrink-0 ${className}`} style={{ width }}>
			<MovieTvCard
				details={{
					tmdb_id: title.tmdbId,
					title: title.title,
					release_year: title.year,
					poster_path: title.poster,
					goodwatch_overall_score_normalized_percent: title.gw,
				}}
				mediaType={title.mediaType}
				posterSizes={CARD_SIZES(width)}
				ownerScore={
					by && score != null
						? (cls) => (
								<OwnerScore score={score as Score} name={`@${by}`} size="auto" className={cls} />
							)
						: undefined
				}
			/>
		</div>
	)
}

export function TitleLink({ title }: { title: Title }) {
	return (
		<Link
			to={hrefOf(title)}
			className="font-semibold text-white decoration-white/40 underline-offset-2 hover:underline"
		>
			{title.title}
		</Link>
	)
}

/** A member's score as the inline filled square (the same square their profile cards show). */
export function InlineScore({ score, by }: { score: number; by: string }) {
	return (
		<OwnerScore
			score={score as Score}
			name={`@${by}`}
			size="S"
			className="relative -top-px align-middle"
		/>
	)
}

// ---------- Events ----------

/** The plain sentence for an event, after the handle: "rated The Odyssey 9". */
export function EventWords({ e }: { e: ActivityEvent }) {
	switch (e.kind) {
		case "rated":
			return (
				<>
					{e.review ? "reviewed" : "rated"} <TitleLink title={e.title as Title} />{" "}
					{e.score != null && <InlineScore score={e.score} by={e.who} />}
				</>
			)
		case "finished":
			return (
				<>
					finished <TitleLink title={e.title as Title} />
					{e.score != null && (
						<>
							{" "}
							<InlineScore score={e.score} by={e.who} />
						</>
					)}
				</>
			)
		case "list":
			return (
				<>
					made a share list, <span className="font-semibold text-white">{e.list?.title}</span>
				</>
			)
		case "achievement":
			return (
				<>
					reached <span className="font-semibold text-amber-300">{e.achievement?.name}</span>
				</>
			)
		case "wishlist":
			return (
				<>
					wants to see <TitleLink title={e.title as Title} />
				</>
			)
		case "episode":
			return (
				<>
					watched <TitleLink title={e.title as Title} /> S{e.episode?.season} E{e.episode?.number}
				</>
			)
	}
}

export function Review({ text, className = "" }: { text: string; className?: string }) {
	return (
		<blockquote
			className={`border-l-2 border-white/20 pl-3 text-[15px] leading-relaxed text-gray-200 ${className}`}
		>
			{text}
		</blockquote>
	)
}

/** One feed item in full: the avatar column, the sentence, then the review, the posters or the share list. */
export function FeedRow({ item, showAvatar = true }: { item: FeedItem; showAvatar?: boolean }) {
	const who = item.type === "burst" ? item.who : item.event.who
	const member = memberByHandle(who)
	const ago = item.type === "burst" ? item.ago : item.event.ago
	return (
		<li className="flex gap-3 py-4 sm:gap-4">
			{showAvatar ? <Avatar member={member} /> : <span className="w-11 shrink-0" />}
			<div className="min-w-0 flex-1">
				<p className="text-[15px] leading-7 text-gray-300">
					<Handle handle={who} />{" "}
					{item.type === "burst" ? (
						<>rated {item.events.length} titles</>
					) : (
						<EventWords e={item.event} />
					)}
					<span className="ml-2 whitespace-nowrap text-sm text-gray-500">{whenOf(ago)}</span>
				</p>
				{item.type === "burst" ? (
					<PosterStrip
						items={item.events.map((e) => ({ title: e.title as Title, score: e.score, by: e.who }))}
					/>
				) : (
					<EventBody e={item.event} />
				)}
			</div>
		</li>
	)
}

function EventBody({ e }: { e: ActivityEvent }) {
	if (e.kind === "list" && e.list)
		return (
			<PosterStrip
				items={e.list.items.map((title) => ({ title }))}
				note={`${e.list.items.length} titles`}
			/>
		)
	if (e.kind === "achievement")
		return <p className="mt-0.5 text-sm text-gray-400">{e.achievement?.line}</p>
	if (!e.title) return null
	return (
		<div className="mt-2 flex items-start gap-4">
			<Poster
				title={e.title}
				by={e.kind === "rated" || e.kind === "finished" ? e.who : undefined}
				score={e.score}
				width={96}
			/>
			{e.review && <Review text={e.review} className="mt-1 max-w-prose" />}
		</div>
	)
}

/** Posters in one row that scrolls sideways on phones; every card keeps its real size. */
export function PosterStrip({
	items,
	width = 104,
	note,
}: {
	items: { title: Title; score?: number; by?: string }[]
	width?: number
	note?: string
}) {
	return (
		<div className="-mx-4 mt-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
			<div className="flex w-max gap-2.5">
				{items.map((x) => (
					<Poster key={x.title.key} title={x.title} by={x.by} score={x.score} width={width} />
				))}
			</div>
			{note && <p className="mt-1.5 text-sm text-gray-500">{note}</p>}
		</div>
	)
}

/** One compact line: avatar, sentence, time; no posters (drawer, side columns). */
export function CompactRow({ item }: { item: FeedItem }) {
	const who = item.type === "burst" ? item.who : item.event.who
	const ago = item.type === "burst" ? item.ago : item.event.ago
	const first = item.type === "single" ? item.event : null
	return (
		<li className="flex gap-3 py-2.5">
			<Avatar member={memberByHandle(who)} size="xs" />
			<div className="min-w-0 flex-1 text-sm leading-6 text-gray-300">
				<p>
					<Handle handle={who} />{" "}
					{item.type === "burst" ? (
						<>
							rated {item.events.length} titles:{" "}
							{item.events.slice(0, 3).map((e, i) => (
								<span key={e.id}>
									{i ? ", " : ""}
									<TitleLink title={e.title as Title} />
								</span>
							))}
							{item.events.length > 3 && <> and {item.events.length - 3} more</>}
						</>
					) : (
						<EventWords e={first as ActivityEvent} />
					)}
				</p>
				{first?.review && <p className="mt-0.5 line-clamp-2 text-gray-400">“{first.review}”</p>}
				<p className="text-xs text-gray-500">{whenOf(ago)}</p>
			</div>
		</li>
	)
}

// ---------- Aggregates ----------

/**
 * Scores 1-10 as bars in each score's own colour, tallest = most members. The headline sentence above it does the
 * talking; counts show on hover and for screen readers.
 */
export function Histogram({
	counts,
	height = 72,
	compact = false,
}: {
	counts: number[]
	height?: number
	compact?: boolean
}) {
	const max = Math.max(1, ...counts)
	const total = counts.reduce((a, b) => a + b, 0)
	const bars = counts.map((c, i) => ({ score: i + 1, c }))
	return (
		<figure aria-label={`Scores from ${total} members`} className="w-full">
			<div className="flex items-end gap-1" style={{ height }}>
				{bars.map(({ score, c }) => (
					<div key={score} className="group relative flex h-full flex-1 items-end">
						<div
							title={`${c} scored it ${score}`}
							className="w-full origin-bottom rounded-t-sm transition-transform duration-500 ease-out motion-reduce:transition-none"
							style={{
								height: `${Math.max(c ? 6 : 2, (c / max) * 100)}%`,
								background: c ? getVibeColorValue(score as Score) : "rgba(255,255,255,.1)",
							}}
						/>
						{!compact && c > 0 && (
							<span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 text-[11px] font-bold tabular-nums text-gray-200 opacity-0 transition-opacity group-hover:opacity-100">
								{c}
							</span>
						)}
					</div>
				))}
			</div>
			{!compact && (
				<div className="mt-1 flex gap-1 text-center text-[11px] tabular-nums text-gray-500">
					{bars.map(({ score }) => (
						<span key={score} className="flex-1">
							{score}
						</span>
					))}
				</div>
			)}
		</figure>
	)
}

/** The words above a neighbor histogram: where most of them landed, never one neighbor's opinion. */
export function histogramWords(counts: number[]) {
	const total = counts.reduce((a, b) => a + b, 0)
	const high = counts.slice(7).reduce((a, b) => a + b, 0)
	const share = high / Math.max(1, total)
	if (share >= 0.66) return "Most of them loved it"
	if (share >= 0.4) return "Many of them liked it a lot"
	return "They're split on this one"
}

// ---------- Layout ----------

/** Where this variant would live, in one quiet line above it. */
export function Placement({ children }: { children: ReactNode }) {
	return (
		<p className="mb-4 flex items-center gap-2 text-sm text-gray-400">
			<span className="size-1.5 rounded-full bg-fuchsia-400" aria-hidden />
			{children}
		</p>
	)
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
	return (
		<section className={`rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 sm:p-5 ${className}`}>
			{children}
		</section>
	)
}

export function RateCta({ children = "Rate something you watched" }: { children?: ReactNode }) {
	return (
		<PrimaryButton
			to="/discover"
			variant="outline"
			className="inline-flex h-9 items-center px-4 text-sm"
		>
			{children}
		</PrimaryButton>
	)
}
