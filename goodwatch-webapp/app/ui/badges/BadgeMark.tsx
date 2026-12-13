import {
	LockClosedIcon,
	StarIcon,
	FireIcon,
	GlobeAltIcon,
	FilmIcon,
	BookmarkIcon,
	MusicalNoteIcon,
	HeartIcon,
	SunIcon,
	SparklesIcon,
	TicketIcon,
	ClockIcon,
	EyeIcon,
	UserGroupIcon,
	TrophyIcon,
	LightBulbIcon,
	MoonIcon,
	LanguageIcon,
	MapIcon,
	ChatBubbleLeftRightIcon,
	CalendarDaysIcon,
	BeakerIcon,
	TvIcon,
	SwatchIcon,
	GiftIcon,
} from "@heroicons/react/24/solid"
import { progress } from "~/domain/badge-progress"
import type { Card } from "~/server/badges/view"
const icons = [
	SparklesIcon,
	GlobeAltIcon,
	TicketIcon,
	FilmIcon,
	HeartIcon,
	BookmarkIcon,
	MusicalNoteIcon,
	SunIcon,
	FireIcon,
	StarIcon,
	ClockIcon,
	EyeIcon,
	UserGroupIcon,
	TrophyIcon,
	LightBulbIcon,
	MoonIcon,
	LanguageIcon,
	MapIcon,
	ChatBubbleLeftRightIcon,
	CalendarDaysIcon,
	BeakerIcon,
	TvIcon,
	SwatchIcon,
	GiftIcon,
]
const palette = [
	["#68efd5", "#0e9282"],
	["#c2acff", "#8250ce"],
	["#ffa198", "#db4862"],
	["#8bdaff", "#2884cb"],
	["#ffbd82", "#cc5937"],
	["#d2ed78", "#659633"],
	["#ff9bde", "#b93482"],
	["#9cb9ff", "#4763d6"],
	["#81edaf", "#068854"],
	["#ffe286", "#bc7225"],
	["#91ecff", "#0d94b2"],
	["#e9adff", "#9f48cd"],
	["#ffabab", "#bb3647"],
	["#a9efda", "#228878"],
]
export const hues = (item: Card) => palette[item.index % palette.length]
export function BadgeMark({ item, size = 66 }: { item: Card; size?: number }) {
	const [light, deep] = hues(item)
	const Icon = item.locked ? LockClosedIcon : icons[item.index % icons.length]
	const fraction = item.locked ? 0 : progress(item).fraction
	return (
		<span
			aria-hidden
			className="relative inline-grid shrink-0 place-items-center"
			style={{ width: size, height: size }}
		>
			{item.fresh > 0 && (
				<span
					className="absolute inset-1 rounded-full motion-safe:animate-pulse"
					style={{ boxShadow: "0 0 22px " + deep }}
				/>
			)}
			<svg
				viewBox="0 0 64 64"
				className="absolute inset-0 -rotate-90"
				fill="none"
				strokeWidth="2.5"
			>
				<circle cx="32" cy="32" r="30" stroke={item.step || fraction ? deep + "66" : "#ffffff20"} />
				{fraction > 0 && (
					// The arc toward the next step, in the badge's light tone over its deep track. It fades in (opacity only).
					<circle
						cx="32"
						cy="32"
						r="30"
						pathLength={1}
						strokeDasharray={fraction + " 1"}
						strokeLinecap="round"
						stroke={light}
						className="transition-opacity duration-700 starting:opacity-0 motion-reduce:transition-none"
					/>
				)}
			</svg>
			<span
				className="relative grid size-[80%] place-items-center rounded-full"
				style={{
					color: item.fresh ? "#0a1422" : item.step ? light : "#9ca3af",
					background: item.fresh
						? `linear-gradient(150deg,${light},${deep})`
						: item.step
							? `linear-gradient(150deg,${deep}77,${deep}29)`
							: "transparent",
					boxShadow: item.step ? "inset 0 0 0 1px " + light + "55" : undefined,
				}}
			>
				<Icon className="size-[55%]" />
			</span>
		</span>
	)
}
