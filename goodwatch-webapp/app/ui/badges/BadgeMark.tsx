import { ringTone, segments } from "~/domain/badge-progress"
import type { Card } from "~/server/badges/view"
import { badgeIcon } from "./icons"
const palette: [string, string][] = [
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
const EVENODD = { fillRule: "evenodd", clipRule: "evenodd" } as const
/** A badge's duotone pair, light and deep, by catalogue order. */
export const badgeHue = (index: number) => palette[index % palette.length]
export const hues = (item: Pick<Card, "index">) => badgeHue(item.index)
export function BadgeMark({ item, size = 66 }: { item: Card; size?: number }) {
	const [light, deep] = hues(item)
	const arcs = item.locked ? [] : segments(item)
	const tone = ringTone(item.step, [light, deep])
	// One arc per step around the mark, with small gaps between them.
	const gap = arcs.length > 1 ? Math.min(0.04, 0.3 / arcs.length) : 0
	const span = arcs.length ? 1 / arcs.length : 1
	const rings = arcs.length
		? arcs.map((fill, at) => ({ goal: item.steps[at].goal, fill, at }))
		: [{ goal: 0, fill: 0, at: 0 }]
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
				{rings.map(({ goal, fill, at: position }) => {
					const length = span - gap
					const at = {
						cx: 32,
						cy: 32,
						r: 30,
						pathLength: 1,
						strokeDashoffset: -(position * span + gap / 2),
					}
					return (
						<g key={goal}>
							<circle {...at} strokeDasharray={`${length} ${1 - length}`} stroke={tone.track} />
							{fill > 0 && (
								// A reached step's arc lights up in the badge's light tone; the next step's arc fills with progress.
								// It fades in (opacity only).
								<circle
									{...at}
									strokeDasharray={`${length * fill} ${1 - length * fill}`}
									stroke={tone.fill}
									className="transition-opacity duration-700 starting:opacity-0 motion-reduce:transition-none"
								/>
							)}
						</g>
					)
				})}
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
				<svg viewBox="0 0 24 24" fill="currentColor" className="size-[55%]">
					{badgeIcon(item.index, item.locked).map((p) => (
						<path key={p.d.slice(0, 24)} d={p.d} {...(p.evenodd ? EVENODD : {})} />
					))}
				</svg>
			</span>
		</span>
	)
}
