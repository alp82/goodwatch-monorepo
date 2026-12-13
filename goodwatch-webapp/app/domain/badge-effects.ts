// The step effects by rarity (badge spec, Step display; owner picks Q61-Q66). Pure and browser-safe: the effect
// component, the earned banner and the tests read from here.
//
// pixelfx effects (MIT, see ui/explorer/effects/pixelfx/LICENSE.md) are baked once to sprite sheets in public/badge-fx,
// each in one demo badge's colours. A badge plays them in its own colour pair: the page recolours a sheet once when it
// loads (`recolour`), mapping the bake's five-colour ramp onto the badge's ramp. Fourteen colour pairs times nine sheets
// baked ahead would weigh about 67 MB; one set plus a recolour on load weighs 4.8 MB and loads only where a step shows.

import type { Rarity } from "./badges.ts"

export interface Sheet {
	fps: number
	frames: number
	w: number
	h: number
	columns: number
	pivot: [number, number]
	/** The frame shown under reduced motion: a moment where the effect reads at a glance. */
	still: number
}

/** Light and deep tones of the demo badge each tier's sheets were baked in (the bake script's TIERS). */
const BAKED: Record<string, [string, string]> = {
	common: ["#bef264", "#65a30d"],
	uncommon: ["#fdba74", "#ea580c"],
	rare: ["#fda4af", "#e11d48"],
	epic: ["#6ee7b7", "#059669"],
	legendary: ["#c4b5fd", "#7c3aed"],
}

export const SHEETS = {
	"common-collect-burst": {
		fps: 30,
		frames: 42,
		w: 112,
		h: 108,
		columns: 7,
		pivot: [56, 94],
		still: 6,
	},
	"uncommon-mana-burst": {
		fps: 30,
		frames: 55,
		w: 208,
		h: 150,
		columns: 7,
		pivot: [104, 124],
		still: 14,
	},
	"rare-sunburst": { fps: 30, frames: 120, w: 128, h: 128, columns: 11, pivot: [64, 64], still: 0 },
	"epic-holy-pillar": {
		fps: 30,
		frames: 106,
		w: 192,
		h: 232,
		columns: 12,
		pivot: [96, 204],
		still: 40,
	},
	"epic-magic-circle-cast": {
		fps: 30,
		frames: 118,
		w: 200,
		h: 220,
		columns: 12,
		pivot: [100, 192],
		still: 60,
	},
	"epic-rarity-beam": {
		fps: 30,
		frames: 72,
		w: 96,
		h: 176,
		columns: 12,
		pivot: [48, 162],
		still: 30,
	},
	"legendary-sunburst": {
		fps: 30,
		frames: 120,
		w: 128,
		h: 128,
		columns: 11,
		pivot: [64, 64],
		still: 0,
	},
	"legendary-collect-burst": {
		fps: 30,
		frames: 42,
		w: 112,
		h: 108,
		columns: 7,
		pivot: [56, 94],
		still: 6,
	},
	"legendary-confetti": {
		fps: 30,
		frames: 103,
		w: 200,
		h: 140,
		columns: 9,
		pivot: [100, 126],
		still: 30,
	},
} satisfies Record<string, Sheet>
export type SheetName = keyof typeof SHEETS

export interface Layer {
	sheet: SheetName
	/** center: the frame's middle (or `point`) on the mark's middle; foot: the effect's pivot on the mark's foot. */
	anchor: "center" | "foot"
	point?: [number, number]
	scale: 1 | 2 | 3
	delayMs?: number
	/** In front of the mark instead of behind it. */
	front?: boolean
}

/** The owner's picks, at the Badges page's pixel sizes. */
export const EFFECTS: Record<Rarity, Layer[]> = {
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

/** The layers for a rarity: the Badges page's sizes, or every layer at 1x in the earned banner. */
export function effectLayers(rarity: Rarity | undefined, size: "page" | "banner"): Layer[] {
	const layers = rarity ? EFFECTS[rarity] : []
	return size === "banner" ? layers.map((l) => ({ ...l, scale: 1 })) : layers
}

/** The rarity of the latest step reached, which picks the effect. "Thanks for being here" climbs with the years. */
export const effectRarity = (card: { step: number; steps: { rarity: Rarity }[] }) =>
	card.steps[card.step - 1]?.rarity

/**
 * Whether an effect plays: it loops only while a New step is shown (its badge open on the Badges page, or its earned
 * banner up), and stands still under reduced motion. Before the page runs, reduced motion is unknown and nothing plays.
 */
export function effectMode(state: {
	fresh: boolean
	shown: boolean
	reducedMotion: boolean | undefined
}): "loop" | "still" | "none" {
	if (!state.fresh || !state.shown || state.reducedMotion === undefined) return "none"
	return state.reducedMotion ? "still" : "loop"
}

export type Rgb = [number, number, number]
const INK = "#0b0f19"
const rgb = (hex: string): Rgb =>
	[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb
/** `t` of colour `a` over `b`. */
const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
	a.map((c, i) => Math.round(c * t + b[i] * (1 - t))) as Rgb

/** A badge's ramp, dark to bright as pixelfx ramps go: ink-shaded deep, deep, between, light, white. */
export function ramp(light: string, deep: string): Rgb[] {
	const [l, d] = [rgb(light), rgb(deep)]
	return [mix(d, rgb(INK), 0.45), d, mix(l, d, 0.5), l, [255, 255, 255]]
}

/** The ramp a sheet was baked in. */
export function sourceRamp(sheet: SheetName) {
	const [light, deep] = BAKED[sheet.slice(0, sheet.indexOf("-"))]
	return ramp(light, deep)
}

/** Where a colour sits on a ramp: the nearest point of the ramp's polyline, as a segment and a fraction along it. */
function place(c: Rgb, from: Rgb[]) {
	let best = { at: 0, t: 0, d: Number.POSITIVE_INFINITY }
	for (let at = 0; at < from.length - 1; at++) {
		const [a, b] = [from[at], from[at + 1]]
		const ab = b.map((v, i) => v - a[i])
		const length = ab.reduce((s, v) => s + v * v, 0)
		const t = length
			? Math.min(1, Math.max(0, ab.reduce((s, v, i) => s + v * (c[i] - a[i]), 0) / length))
			: 0
		const d = c.reduce((s, v, i) => s + (v - (a[i] + ab[i] * t)) ** 2, 0)
		if (d < best.d) best = { at, t, d }
	}
	return best
}

/**
 * Recolours RGBA pixels in place from one ramp to another. The bake stores colours scaled by alpha, so each pixel is
 * unscaled, placed on the source ramp, given the target ramp's colour at that place and scaled back. Colours repeat a
 * lot in pixel art, so each distinct pixel is worked out once.
 */
export function recolour(data: Uint8ClampedArray, from: Rgb[], to: Rgb[]) {
	const known = new Map<number, number>()
	for (let i = 0; i < data.length; i += 4) {
		const a = data[i + 3]
		if (!a) continue
		const key = ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | a) >>> 0
		let out = known.get(key)
		if (out === undefined) {
			const c = [0, 1, 2].map((k) => Math.min(255, (data[i + k] * 255) / a)) as Rgb
			const { at, t } = place(c, from)
			const target = mix(to[at + 1], to[at], t)
			const [r, g, b] = target.map((v) => Math.round((v * a) / 255))
			out = ((r << 16) | (g << 8) | b) >>> 0
			known.set(key, out)
		}
		data[i] = (out >> 16) & 255
		data[i + 1] = (out >> 8) & 255
		data[i + 2] = out & 255
	}
}
