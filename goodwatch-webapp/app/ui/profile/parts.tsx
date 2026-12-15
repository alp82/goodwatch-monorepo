import { inviteShare } from "~/domain/taste-invite"
import { sharedLink } from "~/utils/shared-link"
// Pieces every profile page shares: buttons, the member's score chip, posters from TMDB paths, the score spread,
// the notice for a hidden part, and the "You" tag a signed-in visitor sees on
// titles they rated too.
import { CheckIcon, LockClosedIcon, ShareIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type ReactNode, useState } from "react"
import type { ProfileShell, ProfileTitle } from "~/domain/profile"
import type { Score } from "~/server/scores.server"
import { type CardTitle, MovieTvCard } from "~/ui/MovieTvCard"
import { OwnerScore } from "~/ui/poster-card/OwnerScore"
import { PrimaryButton, primaryButtonClass } from "~/ui/button/PrimaryButton"
import type { PosterProps } from "~/ui/Poster"
import { TmdbImage } from "~/ui/TmdbImage"
import { imageLoadingProps } from "~/utils/tmdb-image"
import { SortControl } from "~/ui/filter-bar/controls"
import type { SortOption } from "~/ui/filter-bar/labels"
import { WRAP, tmdbImage } from "~/ui/my-pages/bits"
import { BUTTON_BOX } from "~/ui/my-pages/style"
import { vibe } from "./format"

export const TILE = "rounded-2xl bg-white/[0.04] ring-1 ring-white/10"
export { BUTTON_BOX } from "~/ui/my-pages/style"

export const QUIET_BUTTON = `${BUTTON_BOX} rounded-full bg-white/[0.06] font-bold text-gray-100 ring-1 ring-white/15 hover:bg-white/[0.1]`

export { count, vibe } from "./format"

/** A TMDB poster or backdrop path at a size; a full URL (share-list cards carry those) stays as it is; null stays null. */
export const posterUrl = (path: string | null, size = "w342") =>
	!path ? null : /^https?:/.test(path) ? path : tmdbImage(path, size)
export const backdropUrl = (path: string | null, size = "w1280") => posterUrl(path, size)

/** "Mar 4, 2025", in UTC so server and browser agree. */
export const shortDate = (iso: string | null) =>
	iso
		? new Date(iso).toLocaleDateString("en-US", {
				month: "short",
				day: "numeric",
				year: "numeric",
				timeZone: "UTC",
			})
		: "No date"

/** The member's own score in its strip colour, as on Your scores. */
export function ScoreChip({ score, size = "md" }: { score: number | null; size?: "sm" | "md" }) {
	if (!score) return null
	return (
		<span
			className={`inline-flex items-center justify-center rounded-lg font-black tabular-nums ${Math.round(score) <= 3 ? "text-white" : "text-gray-950"} ring-2 ring-white/80 ${size === "sm" ? "h-6 min-w-7 px-1 text-xs" : "h-8 min-w-9 px-1.5 text-sm"}`}
			style={{ background: vibe(score) }}
			title={`Scored ${score}`}
		>
			{score}
		</span>
	)
}

/** A poster sized by its box. */
export function PosterImg({
	title,
	width,
	priority,
	className = "",
}: {
	title: Pick<ProfileTitle, "poster">
	width?: number
	priority?: PosterProps["priority"]
	className?: string
}) {
	const path = title.poster
	const imageClass = `aspect-[2/3] w-full bg-white/5 object-cover ${className}`
	if (width && path && !/^https?:/.test(path))
		return (
			<TmdbImage
				kind="poster"
				path={path}
				width={width}
				priority={priority}
				className={imageClass}
			/>
		)
	const src = posterUrl(path)
	return src ? (
		<img {...imageLoadingProps(priority)} src={src} alt="" className={imageClass} />
	) : (
		<span className={`block aspect-[2/3] w-full bg-white/10 ${className}`} />
	)
}

/** A profile title in the shape the poster card reads. */
export const profileCardTitle = (title: ProfileTitle): CardTitle => ({
	tmdb_id: title.tmdbId,
	title: title.title,
	release_year: title.year,
	poster_path: title.poster,
	goodwatch_overall_score_normalized_percent: title.gw,
})

/**
 * A scored poster on a profile: the site's poster card (the visitor's own pill and actions). `owner` names the
 * profile's member on someone else's profile: their score shows as the card's filled square. On the owner's own pages
 * it is left out (the pill's "you" says it), and where the page shows it already (a Scores tier's heading).
 * `skipScore`: the viewer's own score leaves the pill too, for the owner's Scores tiers, so GoodWatch's shows.
 */
export function ProfilePoster({
	title,
	owner,
	sizes,
	skipScore = false,
	posterPriority,
	skipOffscreen,
}: {
	title: ProfileTitle
	posterPriority?: PosterProps["priority"]
	skipOffscreen?: boolean
	owner?: string | null
	sizes?: PosterProps["sizes"]
	skipScore?: boolean
}) {
	return (
		<MovieTvCard
			posterPriority={posterPriority}
			skipOffscreen={skipOffscreen}
			posterPaintBeforeScripts={posterPriority === "high"}
			details={profileCardTitle(title)}
			mediaType={title.mediaType}
			posterSizes={sizes}
			ownerScore={
				owner && title.score != null
					? (className) => (
							<OwnerScore
								score={title.score as Score}
								name={`@${owner}`}
								size="auto"
								className={className}
							/>
						)
					: undefined
			}
			skipScore={skipScore}
		/>
	)
}

/** The profile's member, for `ProfilePoster`'s `owner`: null when the viewer is that member. */
export const posterOwner = (shell: Pick<ProfileShell, "viewer" | "handle">) =>
	shell.viewer === "owner" ? null : shell.handle

/** Round icon-only buttons on phones (the profile header's actions). */
export const ICON_ON_PHONE = "max-sm:size-10 max-sm:justify-center max-sm:px-0"

/**
 * Copies the profile address, or a page under it at `path` (or opens the share sheet on touch devices); says "Link
 * copied" for a moment. `compact`: the icon alone on phones.
 */
export function ShareButton({
	handle,
	path = "",
	label = "Share profile",
	className = primaryButtonClass("pill", BUTTON_BOX),
	compact = false,
	message,
	name,
}: {
	handle: string
	path?: string
	label?: string
	className?: string
	compact?: boolean
	message?: { title: string; text: string; url: string }
	/** The accessible name, when the visible label alone doesn't say what is shared. */
	name?: string
}) {
	const [copied, setCopied] = useState(false)
	const confirmation = message ? "Result copied" : "Link copied"
	const onClick = async () => {
		const url = message?.url ?? (await sharedLink(`https://goodwatch.app/u/${handle}${path}`))
		try {
			if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
				await navigator.share(
					message ?? {
						...(path === "/taste/invite"
							? inviteShare(handle)
							: { title: `@${handle} on GoodWatch` }),
						url,
					},
				)
				return
			}
			await navigator.clipboard.writeText(message ? `${message.text}\n${url}` : url)
		} catch {
			return
		}
		setCopied(true)
		setTimeout(() => setCopied(false), 1600)
	}
	return (
		<button
			type="button"
			onClick={onClick}
			aria-label={compact || name ? (copied ? confirmation : (name ?? label)) : undefined}
			className={`${className} ${compact ? ICON_ON_PHONE : ""}`}
		>
			{copied ? (
				<CheckIcon className="size-4" aria-hidden />
			) : (
				<ShareIcon className="size-4" aria-hidden />
			)}
			<span className={compact ? "max-sm:hidden" : ""}>{copied ? confirmation : label}</span>
		</button>
	)
}

/** Ten bars, one per score, each in its score's colour; a bar can jump to its tier. */
export function SpreadBars({
	spread,
	average,
	onPick,
	height = "h-20",
}: {
	spread: number[]
	average?: number | null
	onPick?: (score: number) => void
	height?: string
}) {
	const most = Math.max(1, ...spread)
	return (
		<div className="flex flex-col gap-1">
			<div className={`relative flex ${height} items-end gap-1`}>
				{spread.map((n, i) => {
					const bar = (
						<span
							key="bar"
							className="block w-full rounded-sm opacity-90 transition-opacity group-hover:opacity-100"
							style={{
								height: `${Math.max(4, (n / most) * 100)}%`,
								background: vibe(i + 1),
							}}
						/>
					)
					return onPick ? (
						<button
							// biome-ignore lint/suspicious/noArrayIndexKey: always the ten scores
							key={i}
							type="button"
							disabled={!n}
							onClick={() => onPick(i + 1)}
							className="group flex h-full flex-1 cursor-pointer items-end disabled:cursor-default"
							aria-label={`${n} titles scored ${i + 1}`}
						>
							{bar}
						</button>
					) : (
						// biome-ignore lint/suspicious/noArrayIndexKey: always the ten scores
						<span key={i} className="flex h-full flex-1 items-end">
							{bar}
						</span>
					)
				})}
				{average != null && (
					<span
						aria-hidden
						className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/80"
						style={{ left: `${((average - 0.5) / 10) * 100}%` }}
					>
						<span className="absolute -top-5 -translate-x-1/2 rounded bg-white px-1 text-[10px] font-black text-gray-950">
							{average}
						</span>
					</span>
				)}
			</div>
			<div className="flex gap-1 text-[10px] font-bold tabular-nums text-gray-500" aria-hidden>
				{spread.map((_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: always the ten scores
					<span key={i} className="flex-1 text-center">
						{i + 1}
					</span>
				))}
			</div>
		</div>
	)
}

/** A page's body under the compact head. */
export function Body({ children }: { children: ReactNode }) {
	return <div className={`${WRAP} flex flex-col gap-6 pt-5 pb-32 text-white`}>{children}</div>
}

/** The page's sort: Discover's sort button, with its menu in a portal because it sits in a sticky row. */
export function SortSelect<T extends string>({
	value,
	onChange,
	options,
	compactOnMobile,
}: {
	value: T
	onChange: (v: T) => void
	options: SortOption<T>[]
	compactOnMobile?: boolean
}) {
	return (
		<SortControl
			size="sm"
			compactOnMobile={compactOnMobile}
			align="right"
			portal
			menuClassName="w-64"
			options={options}
			value={value}
			onChange={onChange}
		/>
	)
}

/** What a viewer sees in place of a part the owner keeps to themselves or to members. */
export function HiddenPart({
	handle,
	part,
	members,
}: {
	handle: string
	part: string
	members: boolean
}) {
	return (
		<div className={`${TILE} flex flex-col items-center gap-3 px-6 py-14 text-center`}>
			<LockClosedIcon className="size-6 text-gray-500" aria-hidden />
			<p className="text-lg font-bold text-gray-100">
				{members
					? `@${handle} shares ${part} with members`
					: `@${handle} keeps ${part} to themselves`}
			</p>
			<p className="max-w-md text-sm text-gray-400">
				{members
					? "Sign in or create a free account to see it, and how your taste compares."
					: "Members choose which parts of their profile are public. This one is private."}
			</p>
			{members && (
				<PrimaryButton to="/sign-up" rel="nofollow" className={BUTTON_BOX}>
					Sign up free
				</PrimaryButton>
			)}
		</div>
	)
}

/**
 * One row of a title list: poster, title, year and kind with `logos` before them (the visitor's services), and the
 * row's `end`: the score pill and the owner's score (ui/list-row/RowScores).
 */
export function TitleRow({
	title,
	lead,
	logos,
	end,
}: {
	title: ProfileTitle
	lead?: ReactNode
	logos?: ReactNode
	end?: ReactNode
}) {
	return (
		<li className="flex items-center gap-3 py-2">
			{lead}
			<span className="block w-10 shrink-0">
				<PosterImg title={title} className="rounded" />
			</span>
			<span className="min-w-0 flex-1">
				<Link
					to={title.href}
					className="block truncate font-semibold text-gray-100 hover:text-white"
				>
					{title.title}
				</Link>
				<span className="flex min-w-0 items-center gap-1.5 text-xs text-gray-500">
					{logos}
					<span className="truncate">
						{title.year ?? "–"} · {title.mediaType === "movie" ? "Movie" : "Show"}
					</span>
				</span>
			</span>
			{end}
		</li>
	)
}
