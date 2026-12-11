// PROTOTYPE - throwaway (community achievements). Shared pieces for the variants, built from the site's own parts:
// ProfileAvatar, ProfileCard (the poster card), the rating flow's amber "lit" disc (TasteStrip) for an earned badge,
// the GoodWatch ring's proportions for progress, SegmentedTabs, PrimaryButton, share cards (ScaledCard).
import {
	ArrowPathIcon,
	CheckIcon,
	ClockIcon,
	FingerPrintIcon,
	GlobeAltIcon,
	PencilIcon,
	QueueListIcon,
	ScaleIcon,
	SparklesIcon,
	Squares2X2Icon,
	StarIcon,
	TrophyIcon,
	UsersIcon,
} from "@heroicons/react/24/solid"
import { MapIcon } from "@heroicons/react/24/solid"
import { XMarkIcon } from "@heroicons/react/20/solid"
import { type ReactNode, useEffect } from "react"
import { WRAP } from "~/ui/my-pages/style"
import { PageTitle } from "~/ui/heading"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { ProfileCard } from "~/ui/profile/ProfileCard"
import { PosterImg } from "~/ui/profile/parts"
import type { PosterProps } from "~/ui/Poster"
import { designByKey } from "~/ui/share-card/designs"
import type { CardTitle, ThemeKey } from "~/ui/share-card/model"
import { ScaledCard } from "~/ui/share-card/ScaledCard"
import {
	type AvatarColor,
	type Badge,
	type BadgeIcon,
	type Title,
	YOU,
	isEarned,
	tierOf,
} from "./data"

// ---------------------------------------------------------------- members

export function Face({
	handle,
	color,
	size = "sm",
}: {
	handle: string
	color: AvatarColor
	size?: "xs" | "sm" | "md" | "lg"
}) {
	if (size === "xs")
		return (
			<span className="inline-flex [&>*]:size-8! [&>*]:text-sm! [&>*]:ring-2!">
				<ProfileAvatar handle={handle} avatar={{ url: null, color }} size="sm" />
			</span>
		)
	return <ProfileAvatar handle={handle} avatar={{ url: null, color }} size={size} />
}

export function Handle({ handle, you = false }: { handle: string; you?: boolean }) {
	return <span className="font-semibold text-white">{you ? "You" : `@${handle}`}</span>
}

export function FaceStack({
	people,
	max = 5,
}: {
	people: { handle: string; color: AvatarColor }[]
	max?: number
}) {
	const shown = people.slice(0, max)
	const more = people.length - shown.length
	return (
		<span className="flex items-center">
			{shown.map((m, i) => (
				<span key={m.handle} className={i ? "-ml-2" : ""}>
					<Face handle={m.handle} color={m.color} size="xs" />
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

// ---------------------------------------------------------------- badges

const ICON: Record<BadgeIcon, typeof StarIcon> = {
	star: StarIcon,
	fingerprint: FingerPrintIcon,
	scale: ScaleIcon,
	compass: MapIcon,
	sparkles: SparklesIcon,
	clock: ClockIcon,
	globe: GlobeAltIcon,
	squares: Squares2X2Icon,
	check: CheckIcon,
	trophy: TrophyIcon,
	arrowPath: ArrowPathIcon,
	pencil: PencilIcon,
	list: QueueListIcon,
	users: UsersIcon,
}

export type BadgeTone = "new" | "earned" | "locked"

export const toneOf = (b: Badge): BadgeTone => (b.fresh ? "new" : isEarned(b) ? "earned" : "locked")

const INK = "#0b0f19"
const mix = (color: string, pct: number, base = "transparent") =>
	`color-mix(in srgb, ${color} ${pct}%, ${base})`

/** The pulse round a badge nobody has opened yet: transform and opacity only, off with reduced motion. */
const PULSE = `
@keyframes badge-pulse { from { transform: scale(1); opacity: .55; } to { transform: scale(1.35); opacity: 0; } }
.badge-pulse { animation: badge-pulse 1.8s cubic-bezier(.16,1,.3,1) infinite; }
@media (prefers-reduced-motion: reduce) { .badge-pulse { animation: none; opacity: 0; } }
`

/**
 * A badge's mark, in its own colour pair (a light and a deep tone of one hue):
 * - earned: muted duotone, a deep-tinted disc with the icon in the light tone;
 * - new (a step reached and not opened yet): full colour, light to deep, with a soft pulse. The one loud state;
 * - locked (not earned yet): an empty outlined disc, with the way to its first step in the badge's colour.
 * Around it, the way to the next step as a thin ring in the GoodWatch ring's proportions. A badge with steps shows
 * the step it reached.
 */
export function BadgeMark({
	badge,
	size = 56,
	ring = true,
	tone: forced,
}: {
	badge: Badge
	size?: number
	ring?: boolean
	tone?: BadgeTone
}) {
	const tone = forced ?? toneOf(badge)
	const [light, deep] = badge.hue
	const { reached, next } = tierOf(badge)
	const Icon = ICON[badge.icon]
	const stroke = Math.max(2, size / 22)
	const r = (size - stroke) / 2
	const c = 2 * Math.PI * r
	const prev = reached > 0 ? badge.tiers[reached - 1] : 0
	const part = next == null ? 1 : Math.max(0.04, (badge.have - prev) / (next - prev))
	const disc = ring ? size - stroke * 5 : size
	const discStyle =
		tone === "new"
			? {
					background: `linear-gradient(160deg, ${light}, ${deep})`,
					color: INK,
					boxShadow: `0 0 0 2px ${mix(light, 45)}, 0 10px 28px ${mix(deep, 55)}`,
				}
			: tone === "earned"
				? {
						background: `linear-gradient(160deg, ${mix(deep, 42, INK)}, ${mix(deep, 22, INK)})`,
						color: light,
						boxShadow: `inset 0 0 0 1px ${mix(light, 28)}`,
					}
				: {
						background: "transparent",
						color: "#9ca3af",
						boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,.16)",
					}
	const arc = tone === "new" ? light : tone === "earned" ? mix(light, 70) : mix(light, 55)
	return (
		<span
			className="relative inline-flex shrink-0 items-center justify-center"
			style={{ width: size, height: size }}
		>
			{tone === "new" && (
				<>
					<style>{PULSE}</style>
					<span
						aria-hidden
						className="badge-pulse absolute rounded-full"
						style={{ width: disc, height: disc, boxShadow: `0 0 0 3px ${light}` }}
					/>
				</>
			)}
			{ring && (
				<svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
					<circle
						cx={size / 2}
						cy={size / 2}
						r={r}
						fill="none"
						stroke="rgba(255,255,255,.08)"
						strokeWidth={stroke}
					/>
					{(next != null || tone !== "locked") && (
						<circle
							cx={size / 2}
							cy={size / 2}
							r={r}
							fill="none"
							stroke={arc}
							strokeWidth={stroke}
							strokeLinecap="round"
							strokeDasharray={`${part * c} ${c}`}
						/>
					)}
				</svg>
			)}
			<span
				className="relative flex items-center justify-center rounded-full"
				style={{ width: disc, height: disc, ...discStyle }}
			>
				<Icon style={{ width: disc * 0.46, height: disc * 0.46 }} aria-hidden />
			</span>
			{tone !== "locked" && badge.tiers.length > 1 && reached > 0 && (
				<span
					className="absolute -right-0.5 -bottom-0.5 flex min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-black tabular-nums ring-2 ring-gray-950"
					style={
						tone === "new" ? { background: light, color: INK } : { background: INK, color: light }
					}
				>
					{reached}
				</span>
			)}
		</span>
	)
}

/** A badge's steps as words in a row: reached steps white, the rest grey. */
export function TierSteps({ badge }: { badge: Badge }) {
	const { reached } = tierOf(badge)
	if (badge.tiers.length < 2) return null
	return (
		<ol className="flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums" aria-label="Steps">
			{badge.tiers.map((n, i) => (
				<li
					key={n}
					className={`flex items-center gap-1.5 ${i < reached ? "font-bold text-gray-100" : "text-gray-500"}`}
				>
					{i > 0 && (
						<span className="text-gray-700" aria-hidden>
							·
						</span>
					)}
					{n.toLocaleString("en-US")}
				</li>
			))}
		</ol>
	)
}

// ---------------------------------------------------------------- posters

export const sizes = (px: number): PosterProps["sizes"] => [[null, `${px}px`]]

export function Poster({ title, width = 112 }: { title: Title; width?: number }) {
	// Below ~90 px the card's title text and score pill don't fit: a plain poster (the Stats tab's rank rows do this).
	if (width < 90)
		return (
			<span
				className="block shrink-0 overflow-hidden rounded-md ring-1 ring-white/10"
				style={{ width }}
				title={title.title}
			>
				<PosterImg title={title} width={width} />
			</span>
		)
	return (
		<div className="shrink-0" style={{ width }}>
			<ProfileCard title={title} posterSizes={sizes(width)} />
		</div>
	)
}

// ---------------------------------------------------------------- your profile (header + tabs)

const TABS = [
	"Overview",
	"Seen",
	"Scores",
	"Wishlist",
	"Shows",
	"Lists",
	"Stats",
	"Tropes",
	"Badges",
]

/** Your own profile's header, as on /u/:handle, with a Badges tab. `aside` sits right of the name (a level). */
export function ProfileTop({
	tab = "Badges",
	avatar,
	line,
	aside,
}: {
	tab?: string
	/** Replaces the plain avatar (the levels variant puts a ring round it). */
	avatar?: ReactNode
	line?: ReactNode
	aside?: ReactNode
}) {
	return (
		<header className="relative isolate bg-linear-to-b from-gray-900/70 to-gray-950">
			<div className={`${WRAP} flex flex-wrap items-center gap-x-5 gap-y-4 py-6 sm:py-9`}>
				{avatar ?? <Face handle={YOU.handle} color={YOU.color} size="lg" />}
				<div className="min-w-0 flex-1">
					<PageTitle className="truncate text-2xl text-white sm:text-4xl">@{YOU.handle}</PageTitle>
					<p className="mt-1 text-sm text-gray-400">
						{line ?? (
							<>
								Since {YOU.since}
								<span className="mx-2 text-gray-600">·</span>
								<b className="font-bold text-gray-100">{YOU.seen.toLocaleString("en-US")}</b> seen
							</>
						)}
					</p>
				</div>
				{aside}
			</div>
			<nav
				aria-label="Profile"
				className={`${WRAP} flex gap-6 overflow-x-auto border-b border-white/10 text-sm [scrollbar-width:none]`}
			>
				{TABS.map((name) => (
					<span
						key={name}
						className={`-mb-px shrink-0 border-b-2 py-3 font-semibold ${name === tab ? "border-amber-400 text-white" : "border-transparent text-gray-400"}`}
					>
						{name}
					</span>
				))}
			</nav>
		</header>
	)
}

// ---------------------------------------------------------------- the earned moment

/**
 * The toast when a badge step lands: slides up from the bottom (transform and opacity only), stays until closed or
 * 7 seconds pass. Sits above the prototype switcher.
 */
export function EarnedToast({
	badge,
	words,
	open,
	onClose,
	children,
}: {
	badge: Badge
	words: string
	open: boolean
	onClose: () => void
	children?: ReactNode
}) {
	useEffect(() => {
		if (!open) return
		const id = window.setTimeout(onClose, 7000)
		return () => window.clearTimeout(id)
	}, [open, onClose])
	return (
		<output
			aria-live="polite"
			className={`fixed inset-x-3 bottom-48 z-[70] mx-auto max-w-md transition-[opacity,transform] duration-300 ease-out lg:bottom-24 ${open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-6 opacity-0"}`}
		>
			<div className="relative isolate flex items-center gap-3 overflow-hidden rounded-2xl bg-gray-900 p-3 pr-10 shadow-2xl ring-1 ring-amber-400/50">
				<span
					aria-hidden
					className="absolute inset-0 -z-10 bg-linear-to-r from-amber-400/25 via-amber-400/10 to-amber-400/[0.04]"
				/>
				<BadgeMark badge={badge} size={52} ring={false} tone="new" />
				<div className="min-w-0 flex-1">
					<p className="text-sm font-extrabold text-amber-100">{badge.name}</p>
					<p className="text-xs text-amber-200/80">{words}</p>
					{children}
				</div>
				<button
					type="button"
					onClick={onClose}
					aria-label="Close"
					className="absolute top-2 right-2 rounded-full p-1 text-amber-100/70 hover:bg-white/10 hover:text-white"
				>
					<XMarkIcon className="size-4" />
				</button>
			</div>
		</output>
	)
}

// ---------------------------------------------------------------- share cards

/** A share card in the page: the share list card designs, used for an achievement or the year's top 5. */
export function Card({
	design,
	title,
	items,
	theme,
	maxHeight = 520,
}: {
	design: string
	title: string
	items: CardTitle[]
	theme: ThemeKey
	maxHeight?: number
}) {
	return (
		<ScaledCard
			design={designByKey(design)}
			card={{ title, items, name: `@${YOU.handle}`, theme, date: "Dec 11, 2026" }}
			maxHeight={maxHeight}
		/>
	)
}

/** A quiet panel for empty and small-community states. */
export function Quiet({ children }: { children: ReactNode }) {
	return (
		<div className="rounded-2xl bg-white/[0.035] p-5 text-sm text-gray-300 ring-1 ring-white/10">
			{children}
		</div>
	)
}
