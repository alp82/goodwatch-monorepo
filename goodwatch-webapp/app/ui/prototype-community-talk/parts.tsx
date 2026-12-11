// PROTOTYPE - throwaway. The pieces every community talk layout shares: a member's avatar and byline, a review or
// comment with reactions, spoiler cover, report menu and replies, the composer with its write-time check, and the
// empty state. Looks come from the site (ProfileAvatar's gradients, the score keys, LIST/ROW, MoreRow, Segmented).
import {
	EllipsisHorizontalIcon,
	EyeIcon,
	EyeSlashIcon,
	FaceSmileIcon,
	FlagIcon,
} from "@heroicons/react/24/outline"
import { type ReactNode, useEffect, useRef, useState } from "react"
import type { Score } from "~/server/scores.server"
import { MoreRow } from "~/ui/details/page-ui"
import { getVibeColorValue, scoreLabels, selectedScoreStyle } from "~/utils/ratings"
import { type AvatarColor, type Member, type Post, REACTIONS, type ReactionKey, YOU } from "./data"
import { MIN_WORDS, type Place, type Verdict, check, useTalk } from "./store"

const GRADIENT: Record<AvatarColor, [string, string, string]> = {
	amber: ["#fbbf24", "#b45309", "#451a03"],
	rose: ["#fb7185", "#be123c", "#4c0519"],
	violet: ["#a78bfa", "#6d28d9", "#2e1065"],
	sky: ["#38bdf8", "#0369a1", "#082f49"],
	emerald: ["#34d399", "#047857", "#022c22"],
	slate: ["#e2e8f0", "#64748b", "#0f172a"],
}

/** ProfileAvatar's letter-on-gradient look at comment size. */
export function Avatar({ member, size = 36 }: { member: Member; size?: number }) {
	const [from, to, ink] = GRADIENT[member.color]
	return (
		<span
			aria-hidden
			className="flex shrink-0 items-center justify-center rounded-full font-extrabold shadow-lg ring-2 ring-gray-950"
			style={{
				width: size,
				height: size,
				fontSize: size * 0.42,
				background: `linear-gradient(135deg, ${from}, ${to})`,
				color: ink,
			}}
		>
			{member.handle.charAt(0).toUpperCase()}
		</span>
	)
}

/** A row of overlapping avatars, for "mara_reels and 2 others". */
export function Faces({ members, size = 24 }: { members: Member[]; size?: number }) {
	return (
		<span className="flex -space-x-1.5">
			{members.slice(0, 3).map((m) => (
				<Avatar key={m.handle} member={m} size={size} />
			))}
		</span>
	)
}

export const isYou = (m: Member) => m.handle === YOU.handle

export function Handle({ member }: { member: Member }) {
	if (isYou(member)) return <span className="font-semibold text-white">You</span>
	return (
		<span
			className="cursor-pointer font-semibold text-white decoration-white/30 underline-offset-2 hover:underline"
			title={`/u/${member.handle}`}
		>
			{member.handle}
		</span>
	)
}

/** A member's own score, in the colors of the score keys: "9 Excellent". */
export function MemberScore({ score, small = false }: { score: number; small?: boolean }) {
	return (
		<span className="inline-flex items-center gap-1.5">
			<span
				className={`inline-flex items-center justify-center rounded-md font-extrabold tabular-nums ${small ? "h-5 min-w-5 px-1 text-[11px]" : "h-6 min-w-6 px-1.5 text-xs"}`}
				style={selectedScoreStyle(score as Score)}
			>
				{score}
			</span>
			<span
				className={`font-semibold ${small ? "text-xs" : "text-sm"}`}
				style={{ color: `color-mix(in srgb, ${getVibeColorValue(score as Score)} 72%, white)` }}
			>
				{scoreLabels[score]}
			</span>
		</span>
	)
}

function useOutside(open: boolean, close: () => void) {
	const ref = useRef<HTMLDivElement>(null)
	useEffect(() => {
		if (!open) return
		const onDown = (e: PointerEvent) => {
			if (!ref.current?.contains(e.target as Node)) close()
		}
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && close()
		document.addEventListener("pointerdown", onDown)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("pointerdown", onDown)
			document.removeEventListener("keydown", onKey)
		}
	}, [open, close])
	return ref
}

const names = (list: string[]) =>
	list.length <= 3
		? list.join(", ")
		: `${list.slice(0, 3).join(", ")} and ${list.length - 3} others`

/** The fixed reaction set: counts as small pills, yours lit, and a smile button that opens the four. */
export function Reactions({ post, children }: { post: Post; children?: ReactNode }) {
	const talk = useTalk()
	const [open, setOpen] = useState(false)
	const ref = useOutside(open, () => setOpen(false))
	const mine = talk.myReactions[post.id]
	const shown = REACTIONS.map((r) => {
		const others = (post.reactions[r.key] ?? []).filter((h) => h !== YOU.handle)
		const count = others.length + (mine === r.key ? 1 : 0)
		return { ...r, count, who: mine === r.key ? ["you", ...others] : others }
	}).filter((r) => r.count > 0)
	const pick = (key: ReactionKey) => {
		talk.react(post.id, key)
		setOpen(false)
	}
	return (
		<div className="mt-2 flex flex-wrap items-center gap-1.5">
			{shown.map((r) => (
				<button
					key={r.key}
					type="button"
					onClick={() => pick(r.key)}
					title={`${r.label}: ${names(r.who)}`}
					aria-pressed={mine === r.key}
					className={`ct-pop inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-xs font-bold tabular-nums ring-1 transition-colors duration-150 ${mine === r.key ? "bg-amber-400/15 text-amber-200 ring-amber-400/40" : "bg-white/[0.05] text-gray-300 ring-white/10 hover:bg-white/10"}`}
				>
					<span aria-hidden className="text-[13px]">
						{r.emoji}
					</span>
					{r.count}
				</button>
			))}
			<div ref={ref} className="relative">
				<button
					type="button"
					onClick={() => setOpen((o) => !o)}
					aria-label="React"
					aria-expanded={open}
					className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-xs font-semibold text-gray-400 transition-colors duration-150 hover:bg-white/10 hover:text-white"
				>
					<FaceSmileIcon className="h-4 w-4" />
					{!shown.length && <span>React</span>}
				</button>
				<div
					role="menu"
					className={`absolute bottom-full left-0 z-30 mb-1.5 flex origin-bottom-left gap-0.5 rounded-full bg-gray-950 p-1 shadow-[0_10px_15px_-3px_rgb(0_0_0/0.5)] ring-1 ring-white/10 transition-[opacity,transform] duration-150 ${open ? "scale-100 opacity-100" : "pointer-events-none scale-90 opacity-0"}`}
				>
					{REACTIONS.map((r) => (
						<button
							key={r.key}
							type="button"
							role="menuitem"
							tabIndex={open ? 0 : -1}
							onClick={() => pick(r.key)}
							title={r.label}
							aria-label={r.label}
							className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-lg transition-transform duration-150 hover:scale-125 ${mine === r.key ? "bg-amber-400/15" : "hover:bg-white/10"}`}
						>
							{r.emoji}
						</button>
					))}
				</div>
			</div>
			{children}
		</div>
	)
}

const REPORT_REASONS = [
	"Spoiler without a cover",
	"Spam or ads",
	"Mean to someone",
	"Something else",
]

function PostMenu({ post, onReport }: { post: Post; onReport: () => void }) {
	const talk = useTalk()
	const [open, setOpen] = useState(false)
	const ref = useOutside(open, () => setOpen(false))
	const item =
		"flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-gray-200 hover:bg-white/10"
	return (
		<div ref={ref} className="relative -mr-1.5 -mt-1">
			<button
				type="button"
				aria-label="More"
				aria-expanded={open}
				onClick={() => setOpen((o) => !o)}
				className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-white/10 hover:text-white"
			>
				<EllipsisHorizontalIcon className="h-5 w-5" />
			</button>
			<div
				className={`absolute right-0 top-full z-30 mt-1 w-48 origin-top-right rounded-xl bg-gray-950 p-1 shadow-[0_10px_15px_-3px_rgb(0_0_0/0.5)] ring-1 ring-white/10 transition-[opacity,transform] duration-150 ${open ? "scale-100 opacity-100" : "pointer-events-none scale-95 opacity-0"}`}
			>
				{isYou(post.author) ? (
					<button
						type="button"
						tabIndex={open ? 0 : -1}
						className={item}
						onClick={() => talk.hide(post.id, "deleted")}
					>
						Delete
					</button>
				) : (
					<>
						<button
							type="button"
							tabIndex={open ? 0 : -1}
							className={item}
							onClick={() => {
								setOpen(false)
								onReport()
							}}
						>
							<FlagIcon className="h-4 w-4 text-gray-400" />
							Report
						</button>
						<button
							type="button"
							tabIndex={open ? 0 : -1}
							className={item}
							onClick={() => talk.hide(post.id, "hidden")}
						>
							<EyeSlashIcon className="h-4 w-4 text-gray-400" />
							Hide for me
						</button>
					</>
				)}
			</div>
		</div>
	)
}

function ReportBox({ post, onClose }: { post: Post; onClose: () => void }) {
	const talk = useTalk()
	const [reason, setReason] = useState<string | null>(null)
	return (
		<div className="ct-in mt-3 rounded-xl bg-white/[0.04] p-3 ring-1 ring-white/10">
			<p className="text-sm font-semibold text-white">What's wrong with it?</p>
			<div className="mt-2 grid gap-1 sm:grid-cols-2">
				{REPORT_REASONS.map((r) => (
					<label
						key={r}
						className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-gray-300 hover:bg-white/5"
					>
						<input
							type="radio"
							name={`report-${post.id}`}
							className="accent-amber-400"
							checked={reason === r}
							onChange={() => setReason(r)}
						/>
						{r}
					</label>
				))}
			</div>
			<p className="mt-2 text-xs text-gray-400">
				It disappears for you now. If a few members report it, it's hidden for everyone.
			</p>
			<div className="mt-3 flex gap-2">
				<button
					type="button"
					disabled={!reason}
					onClick={() => talk.hide(post.id, "reported")}
					className="h-9 cursor-pointer rounded-full bg-white px-4 text-sm font-bold text-black transition-opacity hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40"
				>
					Send report
				</button>
				<button
					type="button"
					onClick={onClose}
					className="h-9 cursor-pointer rounded-full bg-white/10 px-4 text-sm font-bold text-gray-100 hover:bg-white/20"
				>
					Cancel
				</button>
			</div>
		</div>
	)
}

/** Whether a post is under a spoiler cover for this reader right now. */
export function useCovered(post: Post, place: Place) {
	const talk = useTalk()
	if (!post.spoiler || isYou(post.author) || talk.revealed[post.id]) return false
	if (place === "title") return !talk.seen
	if (place === "episode") return !talk.episodeWatched
	return true
}

function Body({ post, place }: { post: Post; place: Place }) {
	const talk = useTalk()
	const covered = useCovered(post, place)
	if (!covered)
		return (
			<p className="mt-1 text-[15px] leading-relaxed text-gray-200">
				{post.text}
				{post.spoiler && (
					<span className="ml-2 align-middle text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500">
						Spoiler
					</span>
				)}
			</p>
		)
	const why =
		place === "title"
			? "Covered until you've seen Severance"
			: place === "episode"
				? "Covered until you've watched the episode"
				: "Covered because it gives something away"
	return (
		<button
			type="button"
			onClick={() => talk.reveal(post.id)}
			className="group relative mt-1 block w-full cursor-pointer text-left"
			aria-label="Show spoiler"
		>
			<p aria-hidden className="select-none text-[15px] leading-relaxed text-gray-200 blur-[6px]">
				{post.text}
			</p>
			<span className="absolute inset-0 flex items-center justify-center">
				<span className="inline-flex items-center gap-2 rounded-full bg-gray-950/85 px-3 py-1.5 text-xs font-semibold text-gray-200 ring-1 ring-white/15 backdrop-blur transition-colors group-hover:text-white">
					<EyeIcon className="h-4 w-4 text-amber-300" />
					<span title={why}>Spoiler · tap to show</span>
				</span>
			</span>
		</button>
	)
}

function Hidden({ post, how }: { post: Post; how: "reported" | "hidden" }) {
	const talk = useTalk()
	return (
		<div className="ct-in flex items-center justify-between gap-3 rounded-xl bg-white/[0.025] px-3 py-2.5 text-sm text-gray-400 ring-1 ring-white/[0.07]">
			<span>
				{how === "reported"
					? "Thanks. You reported this and it's hidden for you."
					: `You hid a comment by ${post.author.handle}.`}
			</span>
			<button
				type="button"
				onClick={() => talk.unhide(post.id)}
				className="shrink-0 cursor-pointer font-semibold text-amber-300 hover:text-amber-200"
			>
				Undo
			</button>
		</div>
	)
}

/** One review or comment: byline, the member's score on a review, the words (or their spoiler cover), reactions, replies. */
export function PostCard({
	post,
	place,
	replyable = true,
	compact = false,
}: {
	post: Post
	place: Place
	replyable?: boolean
	compact?: boolean
}) {
	const talk = useTalk()
	const [reporting, setReporting] = useState(false)
	const [replying, setReplying] = useState(false)
	const how = talk.hidden[post.id]
	if (how === "deleted") return null
	if (how) return <Hidden post={post} how={how} />
	const replies = [...(post.replies ?? []), ...(talk.myReplies[post.id] ?? [])]
	return (
		<article className={`ct-in flex gap-3 ${post.held ? "opacity-70" : ""}`}>
			<Avatar member={post.author} size={compact ? 30 : 36} />
			<div className="min-w-0 flex-1">
				<div className="flex items-start justify-between gap-2">
					<p className="min-w-0 text-sm leading-tight text-gray-400">
						<Handle member={post.author} />
						{post.author.friend ? (
							<span className="text-gray-500"> · Friend</span>
						) : post.author.following ? (
							<span className="text-gray-500"> · You follow</span>
						) : null}
						<span className="text-gray-500"> · {post.when}</span>
					</p>
					<PostMenu post={post} onReport={() => setReporting(true)} />
				</div>
				{post.score != null && (
					<div className="mt-1">
						<MemberScore score={post.score} small={compact} />
					</div>
				)}
				<Body post={post} place={place} />
				{post.held && (
					<p className="mt-1.5 flex items-center gap-2 text-xs text-amber-200/90">
						<span
							aria-hidden
							className="h-3 w-3 animate-spin rounded-full border-2 border-white/15 border-t-amber-300"
						/>
						Only you can see this for a few seconds while a second check runs.
					</p>
				)}
				{!post.held && (
					<Reactions post={post}>
						{replyable && (
							<button
								type="button"
								onClick={() => setReplying((r) => !r)}
								className="h-7 cursor-pointer rounded-full px-2 text-xs font-semibold text-gray-400 hover:bg-white/10 hover:text-white"
							>
								Reply
							</button>
						)}
					</Reactions>
				)}
				{reporting && <ReportBox post={post} onClose={() => setReporting(false)} />}
				{(replies.length > 0 || replying) && (
					<div className="mt-3 flex flex-col gap-4 border-l-2 border-white/[0.07] pl-3 sm:pl-4">
						{replies.map((r) => (
							<PostCard key={r.id} post={r} place={place} replyable={false} compact />
						))}
						{replying && (
							<Composer
								compact
								focusOnMount
								placeholder={`Reply to ${post.author.handle}`}
								onPost={(text, spoiler, held) => {
									talk.reply(post.id, text, spoiler, held)
									setReplying(false)
								}}
							/>
						)}
					</div>
				)}
			</div>
		</article>
	)
}

/** A list of posts that shows the first few and folds the rest behind "Show N more". */
export function PostList({
	posts,
	place,
	total,
	first = 3,
	gap = "gap-6",
}: {
	posts: Post[]
	place: Place
	total: number
	first?: number
	gap?: string
}) {
	const [all, setAll] = useState(false)
	const shown = all ? posts : posts.slice(0, first)
	// `total` is what a real page would hold (yours included); past the written words the prototype says so.
	const unwritten = total - posts.length
	return (
		<div className={`flex flex-col ${gap}`}>
			{shown.map((p) => (
				<PostCard key={p.id} post={p} place={place} />
			))}
			{!all && posts.length > first && (
				<MoreRow onClick={() => setAll(true)}>Show {total - first} more</MoreRow>
			)}
			{all && unwritten > 0 && (
				<p className="text-center text-xs text-gray-500">
					Prototype: {unwritten} more would follow here.
				</p>
			)}
		</div>
	)
}

const NOTICE = {
	sky: "bg-sky-950/50 text-sky-100 ring-sky-800/70",
	red: "bg-red-950/50 text-red-100 ring-red-800/70",
	amber: "bg-amber-950/50 text-amber-100 ring-amber-800/70",
	emerald: "bg-emerald-950/50 text-emerald-100 ring-emerald-800/70",
}
export function Notice({ tone, children }: { tone: keyof typeof NOTICE; children: ReactNode }) {
	return (
		<div className={`ct-in rounded-xl px-3 py-2 text-sm ring-1 ${NOTICE[tone]}`}>{children}</div>
	)
}

const CASES: { label: string; text: string }[] = [
	{ label: "too short", text: "So good" },
	{ label: "spoiler", text: "I can't believe how the finale turns out for Mark and Helly." },
	{ label: "link", text: "Watch it free here www.free-shows.xyz no sign up needed" },
	{ label: "rude", text: "Anyone who doesn't like this show is an idiot honestly." },
	{
		label: "shouting",
		text: "THIS IS THE BEST SHOW EVER MADE AND NOBODY CAN TELL ME OTHERWISE!!!",
	},
	{ label: "fine", text: "The music in this show makes every scene feel uneasy in the best way." },
]

/**
 * Write a comment. Nothing is sent until the check has run: too short keeps the button off, a link or a dig at a
 * person is refused with the words kept, a likely spoiler posts under a cover, shouting is held for a few seconds.
 */
export function Composer({
	placeholder = "Say something about it",
	onPost,
	compact = false,
	focusOnMount = false,
	showCases = false,
	cta = "Post",
}: {
	placeholder?: string
	onPost: (text: string, spoiler: boolean, held: boolean) => string | void
	compact?: boolean
	focusOnMount?: boolean
	showCases?: boolean
	cta?: string
}) {
	const talk = useTalk()
	const [text, setText] = useState("")
	const [spoiler, setSpoiler] = useState(false)
	const [busy, setBusy] = useState(false)
	const [result, setResult] = useState<{ verdict: Verdict; id?: string } | null>(null)
	const field = useRef<HTMLTextAreaElement>(null)
	useEffect(() => {
		if (focusOnMount) field.current?.focus()
	}, [focusOnMount])
	const words = text.trim().split(/\s+/).filter(Boolean).length
	const short = words < MIN_WORDS
	const post = () => {
		if (short || busy) return
		setBusy(true)
		setResult(null)
		window.setTimeout(() => {
			const verdict = check(text)
			setBusy(false)
			if (verdict.kind === "link" || verdict.kind === "abuse") return setResult({ verdict })
			const id = onPost(text.trim(), spoiler || verdict.kind === "spoiler", verdict.kind === "hold")
			setResult({ verdict, id: id || undefined })
			setText("")
			setSpoiler(false)
		}, 450)
	}
	return (
		<div className="flex flex-col gap-2">
			<div className="rounded-xl bg-gray-900/70 ring-1 ring-white/15 transition-shadow focus-within:ring-2 focus-within:ring-amber-400">
				<textarea
					value={text}
					ref={field}
					onChange={(e) => {
						setText(e.target.value)
						if (result && result.verdict.kind !== "spoiler" && result.verdict.kind !== "hold")
							setResult(null)
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) post()
					}}
					rows={compact ? 2 : 3}
					placeholder={placeholder}
					className="block w-full resize-none bg-transparent px-3 pt-2.5 text-[15px] text-white placeholder:text-gray-500 focus:outline-none"
				/>
				<div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2">
					<label className="flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-gray-400 hover:bg-white/5 hover:text-gray-200">
						<input
							type="checkbox"
							className="accent-amber-400"
							checked={spoiler}
							onChange={(e) => setSpoiler(e.target.checked)}
						/>
						Spoiler
					</label>
					<div className="flex items-center gap-2">
						{words > 0 && short && (
							<span className="text-xs text-gray-500">
								{MIN_WORDS - words} more {MIN_WORDS - words === 1 ? "word" : "words"}
							</span>
						)}
						<button
							type="button"
							onClick={post}
							disabled={short || busy}
							className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-black transition-opacity hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-35"
						>
							{busy && (
								<span
									aria-hidden
									className="h-3 w-3 animate-spin rounded-full border-2 border-black/20 border-t-black"
								/>
							)}
							{busy ? "Checking" : cta}
						</button>
					</div>
				</div>
			</div>
			{result?.verdict.kind === "link" && (
				<Notice tone="red">
					Not posted: links and ads can't go in comments. Take the link out and post again.
				</Notice>
			)}
			{result?.verdict.kind === "abuse" && (
				<Notice tone="red">
					Not posted: this reads like a dig at a person. Say what you think of the show instead.
				</Notice>
			)}
			{result?.verdict.kind === "spoiler" && (
				<Notice tone="sky">
					Posted under a spoiler cover: it seems to tell what happens.{" "}
					{result.id && (
						<button
							type="button"
							className="cursor-pointer font-semibold text-sky-300 hover:text-sky-200"
							onClick={() => {
								if (result.id) talk.uncover(result.id)
								setResult(null)
							}}
						>
							It isn't a spoiler
						</button>
					)}
				</Notice>
			)}
			{result?.verdict.kind === "hold" && (
				<Notice tone="amber">
					Posted, but only you see it for a few seconds while a second check looks at it.
				</Notice>
			)}
			{showCases && (
				<p className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-gray-500">
					<span>Try the check:</span>
					{CASES.map((c, i) => (
						<span key={c.label}>
							<button
								type="button"
								className="cursor-pointer font-semibold text-gray-400 underline decoration-white/20 underline-offset-2 hover:text-amber-300"
								onClick={() => {
									setText(c.text)
									setResult(null)
								}}
							>
								{c.label}
							</button>
							{i < CASES.length - 1 && <span className="text-gray-600"> ·</span>}
						</span>
					))}
				</p>
			)}
		</div>
	)
}

/** The site's empty state: a dashed box, a title, a line, and an optional action. */
export function Empty({
	title,
	children,
	action,
}: {
	title: string
	children?: ReactNode
	action?: ReactNode
}) {
	return (
		<div className="ct-in rounded-2xl border border-dashed border-white/15 px-5 py-6 text-center">
			<p className="font-display text-lg font-semibold text-white">{title}</p>
			{children && <p className="mx-auto mt-1 max-w-md text-sm text-gray-400">{children}</p>}
			{action && <div className="mt-3">{action}</div>}
		</div>
	)
}

/** An amber text link, the empty state's action. */
export function TextLink({ children, onClick }: { children: ReactNode; onClick: () => void }) {
	return (
		<button
			type="button"
			onClick={onClick}
			className="cursor-pointer text-sm font-semibold text-amber-300 hover:text-amber-200"
		>
			{children}
		</button>
	)
}
