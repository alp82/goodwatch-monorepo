// The step effect around a badge mark, by the rarity of the step (badge spec, Step display; owner picks Q61-Q66).
// A sheet is a grid of frames inside a clipped box: each frame only moves the sheet with `transform`, and the box is
// scaled with `transform` too, so the browser composites a 1x picture (no drawing per frame, no layout). A sheet loads
// only when its effect mounts, and is recoloured once into the badge's colour pair (domain/badge-effects.ts). Effects
// loop while a New step is shown; under reduced motion each layer holds one still frame.
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react"
import {
	type Layer,
	SHEETS,
	type Sheet,
	type SheetName,
	effectLayers,
	effectMode,
	ramp,
	recolour,
	sourceRamp,
} from "~/domain/badge-effects"
import type { Rarity } from "~/domain/badges"

export function useReducedMotion() {
	const [reduced, setReduced] = useState<boolean>()
	useEffect(() => {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)")
		setReduced(query.matches)
		const change = () => setReduced(query.matches)
		query.addEventListener("change", change)
		return () => query.removeEventListener("change", change)
	}, [])
	return reduced
}

type Picture = ImageBitmap | HTMLImageElement
const KEEP_MS = 5000
/**
 * One recolour per sheet and colour pair, shared while any effect shows it. An Epic's sheets take about 45 MB once
 * decoded, so the last effect to leave closes its picture instead of keeping it for the visit.
 */
const painted = new Map<string, { picture: Promise<Picture>; users: number }>()
function paint(sheet: SheetName, hue: [string, string]) {
	const key = `${sheet}|${hue[0]}|${hue[1]}`
	let entry = painted.get(key)
	if (!entry) {
		const picture = (async () => {
			const img = new Image()
			// Not through assetUrl: the static hostname sends no CORS header for public/ images, and a picture from
			// another host taints the canvas, so getImageData below would throw.
			img.src = `/badge-fx/${sheet}.webp`
			await img.decode()
			const canvas = document.createElement("canvas")
			canvas.width = img.naturalWidth
			canvas.height = img.naturalHeight
			const context = canvas.getContext("2d", { willReadFrequently: true })
			if (!context) return img
			context.drawImage(img, 0, 0)
			const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
			recolour(pixels.data, sourceRamp(sheet), ramp(...hue))
			return createImageBitmap(pixels)
		})()
		entry = { picture, users: 0 }
		const failed = entry
		picture.catch(() => {
			if (painted.get(key) === failed) painted.delete(key)
		})
		painted.set(key, entry)
	}
	const held = entry
	held.users++
	// A little later, so an effect that re-runs (still to playing, a new badge page) takes the same picture again.
	const release = () =>
		window.setTimeout(() => {
			if (--held.users > 0 || painted.get(key) !== held) return
			painted.delete(key)
			held.picture.then((p) => "close" in p && p.close()).catch(() => {})
		}, KEEP_MS)
	return { picture: held.picture, release }
}

function Frames({ layer, hue, still }: { layer: Layer; hue: [string, string]; still: boolean }) {
	// The colours, not the pair's identity: a parent's new [light, deep] array on each render must not restart the loop.
	const [light, deep] = hue
	const sheet: Sheet = SHEETS[layer.sheet]
	const [live, setLive] = useState(false)
	const canvas = useRef<HTMLCanvasElement>(null)
	useEffect(() => {
		let raf = 0
		let begin = 0
		let gone = false
		const show = (f: number) => {
			const x = (f % sheet.columns) * sheet.w
			const y = Math.floor(f / sheet.columns) * sheet.h
			if (canvas.current) canvas.current.style.transform = `translate3d(${-x}px, ${-y}px, 0)`
		}
		const { picture: painting, release } = paint(layer.sheet, [light, deep])
		painting
			.then((picture) => {
				const el = canvas.current
				if (gone || !el) return
				el.width = picture.width
				el.height = picture.height
				el.getContext("2d")?.drawImage(picture, 0, 0)
				if (still) {
					show(sheet.still)
					setLive(true)
					return
				}
				begin = window.setTimeout(() => {
					setLive(true)
					const start = performance.now()
					let shown = -1
					const tick = (now: number) => {
						// One-shot sheets start over when they end, so every effect keeps playing.
						const f = Math.floor(((now - start) / 1000) * sheet.fps) % sheet.frames
						if (f !== shown) {
							shown = f
							show(f)
						}
						raf = requestAnimationFrame(tick)
					}
					raf = requestAnimationFrame(tick)
				}, layer.delayMs ?? 0)
			})
			.catch(() => {})
		return () => {
			gone = true
			window.clearTimeout(begin)
			cancelAnimationFrame(raf)
			release()
		}
	}, [sheet, layer.sheet, layer.delayMs, light, deep, still])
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
		<span aria-hidden style={box} data-effect={layer.sheet}>
			<canvas
				ref={canvas}
				width={0}
				height={0}
				className="block max-w-none [image-rendering:pixelated] will-change-transform"
			/>
		</span>
	)
}

/**
 * A mark with its step's effect around (and partly in front of) it, in the badge's colours. It plays only while
 * `fresh` (a New step) and `shown` (its badge open, or its banner up). `size="page"` uses the Badges page's pixel sizes;
 * `size="banner"` plays every layer at 1x, for a mark beside text.
 */
export function StepEffect({
	rarity,
	hue,
	fresh,
	shown = true,
	size = "page",
	children,
}: {
	rarity?: Rarity
	hue: [string, string]
	fresh: boolean
	shown?: boolean
	size?: "page" | "banner"
	children: ReactNode
}) {
	const reducedMotion = useReducedMotion()
	const mode = effectMode({ fresh, shown, reducedMotion })
	const layers = mode === "none" ? [] : effectLayers(rarity, size)
	return (
		<span className="relative inline-grid place-items-center">
			{layers.map((layer) => (
				<Frames key={layer.sheet} layer={layer} hue={hue} still={mode === "still"} />
			))}
			<span className="relative z-[1]">{children}</span>
		</span>
	)
}
