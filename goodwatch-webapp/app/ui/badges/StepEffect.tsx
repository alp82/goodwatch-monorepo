// The step effect behind a badge mark, by the rarity of the step (badge spec, Step display; owner picks Q61-Q66).
// pixelfx effects (MIT, see ui/explorer/effects/pixelfx/LICENSE.md) are baked to sprite sheets in public/badge-fx. A sheet
// is a grid of frames inside a clipped box: each frame only moves the image with `transform`, and the box is scaled with
// `transform` too, so the browser composites the 1x image (no canvas, no layout). Every effect loops while it's shown,
// and a sheet loads only when its effect mounts. Under reduced motion nothing plays.
// The sheets keep the colours they were baked in; recolouring per badge colour pair is the step display build (#819).
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react"

interface Sheet {
	fps: number
	frames: number
	w: number
	h: number
	columns: number
	pivot: [number, number]
}
const SHEETS = {
	"common-collect-burst": { fps: 30, frames: 42, w: 112, h: 108, columns: 7, pivot: [56, 94] },
	"uncommon-mana-burst": { fps: 30, frames: 55, w: 208, h: 150, columns: 7, pivot: [104, 124] },
	"rare-sunburst": { fps: 30, frames: 120, w: 128, h: 128, columns: 11, pivot: [64, 64] },
	"epic-holy-pillar": { fps: 30, frames: 106, w: 192, h: 232, columns: 12, pivot: [96, 204] },
	"epic-magic-circle-cast": {
		fps: 30,
		frames: 118,
		w: 200,
		h: 220,
		columns: 12,
		pivot: [100, 192],
	},
	"epic-rarity-beam": { fps: 30, frames: 72, w: 96, h: 176, columns: 12, pivot: [48, 162] },
	"legendary-sunburst": { fps: 30, frames: 120, w: 128, h: 128, columns: 11, pivot: [64, 64] },
	"legendary-collect-burst": { fps: 30, frames: 42, w: 112, h: 108, columns: 7, pivot: [56, 94] },
	"legendary-confetti": { fps: 30, frames: 103, w: 200, h: 140, columns: 9, pivot: [100, 126] },
} satisfies Record<string, Sheet>
type SheetName = keyof typeof SHEETS

interface Layer {
	sheet: SheetName
	/** center: the frame's middle (or `point`) on the mark's middle; foot: the effect's pivot on the mark's foot. */
	anchor: "center" | "foot"
	point?: [number, number]
	scale: 1 | 2 | 3
	delayMs?: number
	front?: boolean
}

/** The owner's picks, at the Badges page's pixel sizes. */
const EFFECTS: Record<string, Layer[]> = {
	Common: [{ sheet: "common-collect-burst", anchor: "center", scale: 1 }],
	// The burst's flash sits at (104, 94) of its 208 x 150 frame, below the frame's middle.
	Uncommon: [{ sheet: "uncommon-mana-burst", anchor: "center", point: [104, 94], scale: 1 }],
	Rare: [{ sheet: "rare-sunburst", anchor: "center", scale: 2 }],
	Epic: [
		{ sheet: "epic-holy-pillar", anchor: "foot", scale: 1 },
		{ sheet: "epic-magic-circle-cast", anchor: "foot", scale: 1, delayMs: 250 },
		{ sheet: "epic-rarity-beam", anchor: "foot", scale: 2 },
	],
	Legendary: [
		{ sheet: "legendary-sunburst", anchor: "center", scale: 3 },
		{ sheet: "legendary-collect-burst", anchor: "center", scale: 2, front: true },
		{ sheet: "legendary-confetti", anchor: "center", point: [100, 90], scale: 2, front: true },
	],
}

function useReducedMotion() {
	const [reduced, setReduced] = useState(true)
	useEffect(() => {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)")
		setReduced(query.matches)
		const change = () => setReduced(query.matches)
		query.addEventListener("change", change)
		return () => query.removeEventListener("change", change)
	}, [])
	return reduced
}

function Frames({ layer }: { layer: Layer }) {
	const sheet: Sheet = SHEETS[layer.sheet]
	const [live, setLive] = useState(false)
	const img = useRef<HTMLImageElement>(null)
	useEffect(() => {
		let raf = 0
		let shown = -1
		const begin = window.setTimeout(() => {
			setLive(true)
			const start = performance.now()
			const tick = (now: number) => {
				// One-shot sheets start over when they end, so every effect keeps playing.
				const f = Math.floor(((now - start) / 1000) * sheet.fps) % sheet.frames
				if (f !== shown && img.current) {
					shown = f
					const x = (f % sheet.columns) * sheet.w
					const y = Math.floor(f / sheet.columns) * sheet.h
					img.current.style.transform = `translate3d(${-x}px, ${-y}px, 0)`
				}
				raf = requestAnimationFrame(tick)
			}
			raf = requestAnimationFrame(tick)
		}, layer.delayMs ?? 0)
		return () => {
			window.clearTimeout(begin)
			cancelAnimationFrame(raf)
		}
	}, [sheet, layer.delayMs])
	const [px, py] =
		layer.point ?? (layer.anchor === "foot" ? sheet.pivot : [sheet.w / 2, sheet.h / 2])
	const box: CSSProperties = {
		position: "absolute",
		width: sheet.w,
		height: sheet.h,
		left: "50%",
		top: layer.anchor === "foot" ? "100%" : "50%",
		overflow: "hidden",
		pointerEvents: "none",
		transformOrigin: `${px}px ${py}px`,
		transform: `translate3d(${-px}px, ${-py}px, 0) scale(${layer.scale})`,
		imageRendering: "pixelated",
		zIndex: layer.front ? 2 : 0,
		opacity: live ? 1 : 0,
	}
	return (
		<span aria-hidden style={box}>
			<img
				ref={img}
				src={`/badge-fx/${layer.sheet}.webp`}
				alt=""
				decoding="async"
				className="block max-w-none [image-rendering:pixelated] will-change-transform"
			/>
		</span>
	)
}

/**
 * A mark with its step's effect looping behind (and partly in front of) it. `size="page"` uses the Badges page's pixel
 * sizes; `size="compact"` plays every layer at 1x, as the earned banner does, for a mark beside text (the badge detail).
 * Nothing plays under reduced motion.
 */
export function StepEffect({
	rarity,
	size = "page",
	children,
}: {
	rarity?: string
	size?: "page" | "compact"
	children: ReactNode
}) {
	const reduced = useReducedMotion()
	const layers = (!reduced && rarity && EFFECTS[rarity]) || []
	return (
		<span className="relative inline-grid place-items-center">
			{layers.map((layer) => (
				<Frames key={layer.sheet} layer={size === "compact" ? { ...layer, scale: 1 } : layer} />
			))}
			<span className="relative z-[1]">{children}</span>
		</span>
	)
}
