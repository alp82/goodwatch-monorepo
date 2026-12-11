// PROTOTYPE - throwaway (community: finding members). The shared pieces every variant uses: the follow state, the Follow
// button and its four states, member faces, the tier word, small posters and the one switcher.
import {
	CheckIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	PlusIcon,
	UserGroupIcon,
} from "@heroicons/react/20/solid"
import { Link, useSearchParams } from "@remix-run/react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import {
	type ReactNode,
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react"
import { matchTier } from "~/domain/profile-taste"
import { useAccountSummary } from "~/ui/account/useAccountSummary"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { matchColor } from "~/ui/profile/match"
import {
	BASIS_STEPS,
	CROWDS,
	type Crowd,
	MEMBERS,
	MIN_SHARED,
	type Member,
	basisStep,
	t,
} from "./data"

export const EASE = [0.16, 1, 0.3, 1] as const

// ---------- follow state ----------

type FollowMap = Record<string, boolean>
const FollowContext = createContext<{
	follows: FollowMap
	set: (handle: string, on: boolean) => void
}>({
	follows: {},
	set: () => {},
})

/** Follows live in memory only: nothing is written anywhere. */
export function FollowProvider({ children }: { children: ReactNode }) {
	const [follows, setFollows] = useState<FollowMap>(() =>
		Object.fromEntries(MEMBERS.map((m) => [m.handle, m.youFollow])),
	)
	const set = useCallback(
		(handle: string, on: boolean) => setFollows((f) => ({ ...f, [handle]: on })),
		[],
	)
	const value = useMemo(() => ({ follows, set }), [follows, set])
	return <FollowContext.Provider value={value}>{children}</FollowContext.Provider>
}

export type FollowState = "none" | "followsYou" | "following" | "friends"

export function useFollow(member: Member) {
	const { follows, set } = useContext(FollowContext)
	const youFollow = follows[member.handle] ?? member.youFollow
	const state: FollowState = youFollow
		? member.followsYou
			? "friends"
			: "following"
		: member.followsYou
			? "followsYou"
			: "none"
	return { state, youFollow, toggle: () => set(member.handle, !youFollow) }
}

/** How many of these members you follow right now. */
export function useFollowingCount(members: Member[]) {
	const { follows } = useContext(FollowContext)
	return members.filter((m) => follows[m.handle] ?? m.youFollow).length
}

export function useIsFollowing() {
	const { follows } = useContext(FollowContext)
	return (m: Member) => follows[m.handle] ?? m.youFollow
}

// ---------- Follow button ----------

const LABEL: Record<FollowState, string> = {
	none: "Follow",
	followsYou: "Follow back",
	following: "Following",
	friends: "Friends",
}

/**
 * One-way follow. Not following: "Follow" (or "Follow back" when they follow you). Following: "Following"; when you
 * follow each other: "Friends". Hovering a follow you have shows "Unfollow". Quiet grey everywhere, the profile too
 * (owner, round 2), so a page of people never turns amber.
 */
export function FollowButton({
	member,
	size = "md",
	className = "",
}: {
	member: Member
	size?: "sm" | "md"
	className?: string
}) {
	const { state, youFollow, toggle } = useFollow(member)
	const still = useReducedMotion() ?? false
	const [hover, setHover] = useState(false)
	const box = size === "sm" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-sm"
	const look = youFollow
		? `rounded-full font-bold ring-1 ring-inset transition-colors ${hover ? "bg-white/5 text-rose-300 ring-rose-300/40" : "bg-white/[0.06] text-gray-100 ring-white/15"}`
		: "rounded-full bg-white/10 font-bold text-white ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/15"
	const label = youFollow && hover ? "Unfollow" : LABEL[state]
	const Icon = youFollow ? (state === "friends" ? UserGroupIcon : CheckIcon) : PlusIcon
	return (
		<button
			type="button"
			onClick={(e) => {
				e.preventDefault()
				e.stopPropagation()
				toggle()
				setHover(false)
			}}
			onMouseEnter={() => setHover(true)}
			onMouseLeave={() => setHover(false)}
			aria-pressed={youFollow}
			aria-label={`${LABEL[state]} @${member.handle}`}
			className={`relative inline-flex shrink-0 items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.97] ${box} ${look} ${className}`}
			style={{ minWidth: size === "sm" ? 104 : 124 }}
		>
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.span
					key={label}
					className="inline-flex items-center gap-1.5"
					initial={still ? false : { opacity: 0, y: 8 }}
					animate={{ opacity: 1, y: 0 }}
					exit={still ? undefined : { opacity: 0, y: -8 }}
					transition={{ duration: 0.22, ease: EASE }}
				>
					{label !== "Unfollow" && <Icon className="size-4 shrink-0" aria-hidden />}
					{label}
				</motion.span>
			</AnimatePresence>
		</button>
	)
}

/** "Follows you" as a quiet tag next to a handle. Phones leave it out: the button already says "Follow back". */
export function FollowsYouTag({ member }: { member: Member }) {
	const { state } = useFollow(member)
	if (state !== "followsYou") return null
	return (
		<span className="shrink-0 rounded-md max-sm:hidden bg-white/[0.07] px-1.5 py-0.5 text-[11px] font-semibold text-gray-300">
			Follows you
		</span>
	)
}

// ---------- faces and names ----------

/** ProfileAvatar's 64 px avatar scaled to any size (transform only). */
export function Face({
	handle,
	color,
	px,
}: {
	handle: string
	color: Member["color"]
	px: number
}) {
	return (
		<span className="relative block shrink-0" style={{ width: px, height: px }}>
			<span
				className="absolute top-0 left-0 block size-16 origin-top-left"
				style={{ transform: `scale(${px / 64})` }}
			>
				<ProfileAvatar handle={handle} avatar={{ url: null, color }} size="md" />
			</span>
		</span>
	)
}

/** The signed-in visitor's own face, or a plain "Y" for a guest. */
export function YouFace({ px }: { px: number }) {
	const me = useAccountSummary()
	return (
		<span className="relative block shrink-0" style={{ width: px, height: px }}>
			<span
				className="absolute top-0 left-0 block size-16 origin-top-left"
				style={{ transform: `scale(${px / 64})` }}
			>
				<ProfileAvatar
					handle={me.handle ?? "you"}
					avatar={{ url: me.avatarUrl, color: me.color }}
					size="md"
				/>
			</span>
		</span>
	)
}

export function useYouHandle() {
	return useAccountSummary().handle ?? "you"
}

/** A member's profile, in this prototype the profile variant for them (the members are made up). */
export function profileHref(handle: string, params: URLSearchParams) {
	const p = new URLSearchParams(params)
	p.set("variant", "profile")
	p.set("member", handle)
	return `?${p.toString()}`
}

export function MemberLink({
	member,
	className = "",
	children,
}: {
	member: Member
	className?: string
	children?: ReactNode
}) {
	const [params] = useSearchParams()
	return (
		<Link to={profileHref(member.handle, params)} preventScrollReset={false} className={className}>
			{children ?? `@${member.handle}`}
		</Link>
	)
}

// ---------- the match in words ----------

/** A member has a match from MIN_SHARED titles in common. */
export const matched = (m: Member) => m.shared >= MIN_SHARED

/** "Like-minded" in its color, "Like-minded so far" below 15 titles in common. Without a match, grey words say why. */
export function TierWord({
	member,
	shared = member.shared,
	percent = member.percent,
	className = "",
}: {
	member: Member
	/** Overrides, for the "how a match firms up" ladder. */
	shared?: number
	percent?: number
	className?: string
}) {
	if (shared < MIN_SHARED)
		return (
			<span className={`font-semibold text-gray-400 ${className}`}>
				Fewer than {MIN_SHARED} titles in common
			</span>
		)
	return (
		<span className={`font-semibold ${className}`} style={{ color: matchColor(percent) }}>
			{matchTier(percent)}
			{shared < BASIS_STEPS[1] && <span className="font-normal"> so far</span>}
		</span>
	)
}

/** "22 titles in common" in words, with a four-step meter that fills as the count passes 5, 15, 30 and 50. */
export function Basis({
	shared,
	percent,
	short = false,
	className = "",
}: {
	shared: number
	percent: number
	/** "212 in common" for tight rows. */
	short?: boolean
	className?: string
}) {
	const step = basisStep(shared)
	const still = useReducedMotion() ?? false
	return (
		<span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`}>
			<span className="inline-flex items-end gap-0.5" aria-hidden>
				{BASIS_STEPS.map((n, i) => (
					<span
						key={n}
						className="relative block h-2.5 w-1 overflow-hidden rounded-full bg-white/15"
					>
						<motion.span
							className="absolute inset-0 origin-bottom rounded-full"
							style={{ background: matchColor(percent) }}
							initial={false}
							animate={{ scaleY: i < step ? 1 : 0 }}
							transition={{ duration: still ? 0 : 0.3, ease: EASE, delay: still ? 0 : i * 0.04 }}
						/>
					</span>
				))}
			</span>
			<span>
				{shared} {short ? "in common" : `title${shared === 1 ? "" : "s"} in common`}
			</span>
		</span>
	)
}

/** "Arrival, Parasite and Fleabag". */
export function titleList(keys: string[], max = 3) {
	const names = keys.slice(0, max).map((k) => t(k)?.title ?? "")
	if (names.length < 2) return names[0] ?? ""
	return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
}

// ---------- posters ----------

const IMG = (path: string, size: string) => `https://image.tmdb.org/t/p/${size}${path}`

/** A small poster that links to its title. Never tinted; the title shows on hover and to screen readers. */
export function SmallPoster({
	k,
	w = 48,
	className = "",
	link = true,
}: {
	k: string
	w?: number
	className?: string
	link?: boolean
}) {
	const title = t(k)
	if (!title) return null
	const img = (
		<img
			src={IMG(title.poster ?? "", w > 92 ? "w185" : "w154")}
			alt={link ? title.title : ""}
			loading="lazy"
			decoding="async"
			className="size-full bg-white/5 object-cover"
		/>
	)
	const box = `relative block shrink-0 overflow-hidden rounded-md ring-1 ring-white/10 ${className}`
	const size = { width: w, height: Math.round(w * 1.5) }
	if (!link)
		return (
			<span className={box} style={size}>
				{img}
			</span>
		)
	return (
		<Link
			to={title.href}
			prefetch="intent"
			title={`${title.title} (${title.year})`}
			className={`${box} transition-transform duration-200 hover:-translate-y-0.5`}
			style={size}
		>
			{img}
		</Link>
	)
}

export const backdropUrl = (path: string) => IMG(path, "w1280")

// ---------- the switcher ----------

export interface VariantInfo {
	key: string
	label: string
}

/**
 * The one switcher for this exploration: the variant (arrows, ← → keys) and how many people are involved (0, 1, 3,
 * 30), so the small-community state is one tap away. Shown in production too: the owner tries it on goodwatch.app.
 */
export function Switcher({
	variants,
	current,
	crowd,
}: {
	variants: VariantInfo[]
	current: string
	crowd: Crowd
}) {
	const [params, setParams] = useSearchParams()
	const index = Math.max(
		0,
		variants.findIndex((v) => v.key === current),
	)
	const set = (changes: Record<string, string | null>) => {
		const p = new URLSearchParams(params)
		for (const [k, v] of Object.entries(changes)) {
			if (v == null) p.delete(k)
			else p.set(k, v)
		}
		setParams(p, { replace: true, preventScrollReset: true })
	}
	const go = (step: number) =>
		set({ variant: variants[(index + step + variants.length) % variants.length].key, member: null })
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return
			if (e.key === "ArrowLeft") go(-1)
			if (e.key === "ArrowRight") go(1)
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	})
	return (
		<div
			className="fixed inset-x-3 bottom-[5.5rem] z-50 mx-auto flex max-w-xl flex-col gap-1.5 rounded-2xl bg-white p-1.5 text-sm text-gray-950 shadow-2xl ring-2 ring-fuchsia-500 sm:bottom-5 sm:flex-row sm:items-center sm:rounded-full"
			data-prototype-switcher
		>
			<div className="flex min-w-0 flex-1 items-center gap-1">
				<button
					type="button"
					onClick={() => go(-1)}
					className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-gray-200"
					aria-label="Previous variant"
				>
					<ChevronLeftIcon className="size-5" />
				</button>
				<span className="min-w-0 flex-1 truncate text-center font-bold">
					<span className="font-normal text-gray-500 tabular-nums">
						{index + 1}/{variants.length}
					</span>{" "}
					{variants[index].label}
				</span>
				<button
					type="button"
					onClick={() => go(1)}
					className="grid size-8 shrink-0 place-items-center rounded-full hover:bg-gray-200"
					aria-label="Next variant"
				>
					<ChevronRightIcon className="size-5" />
				</button>
			</div>
			<div
				role="radiogroup"
				aria-label="People involved"
				className="flex items-center gap-0.5 rounded-full bg-gray-100 p-0.5"
			>
				<span className="pr-1 pl-2 text-xs font-semibold text-gray-500">People</span>
				{CROWDS.map((n) => (
					<button
						key={n}
						type="button"
						// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- radio pattern on styled buttons
						role="radio"
						aria-checked={n === crowd}
						onClick={() => set({ people: String(n) })}
						className={`h-7 min-w-9 flex-1 rounded-full px-2 text-xs font-bold tabular-nums transition-colors sm:flex-none ${n === crowd ? "bg-gray-950 text-white" : "text-gray-700 hover:bg-gray-200"}`}
					>
						{n}
					</button>
				))}
			</div>
		</div>
	)
}

/** The quiet line under each variant's heading that says the people are made up. */
export function SampleNote() {
	return (
		<p className="mt-10 text-center text-xs text-gray-500">
			Prototype: the members on this page are made up. Titles and posters are real. Follows reset
			when you reload.
		</p>
	)
}
