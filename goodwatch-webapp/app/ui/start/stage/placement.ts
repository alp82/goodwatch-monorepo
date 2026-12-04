// The scene's numbers the start page's sheets place the painting with. The stage's own sizes (where the tags, the
// dice and the results stand, and how tall the painting hangs) are roll/roll.css's; this hands it the two paintings'
// measurements, as custom properties on the stage (roll/RollStage.tsx).
import type { RoomScene } from "../room/scene.ts"

/** `hw` is the picture's height per width; the rest are shares of its width or height. */
export function sceneVars(scene: RoomScene) {
	const round = (v: number) => Number(v.toFixed(5))
	return {
		hw: round(scene.height / scene.width),
		/** The sofa's center across, as a share of the picture's width: it stands in the stage's middle. */
		fcx: round(scene.fcx),
		/** The middle of the sofa's backrest, across and down. */
		sbx: scene.sofaBack.x,
		sby: scene.sofaBack.y,
	}
}

/** The custom properties of `sceneVars` for both scenes, for the stage's `style` (`--start-landscape-hw`, …). */
export function sceneStyle(landscape: RoomScene, phone: RoomScene): Record<string, string> {
	const out: Record<string, string> = {}
	for (const [name, scene] of [
		["landscape", landscape],
		["phone", phone],
	] as const)
		for (const [key, value] of Object.entries(sceneVars(scene)))
			out[`--start-${name}-${key}`] = String(value)
	return out
}

/**
 * The painting's drawn width for the browser's choice of file, before layout (the picture's `sizes` and its preload):
 * as wide as the screen while the page is stacked; from 1024 px at most 92% of it (roll.css `92cqw`).
 */
export const WIDE_FROM = 1024
export const WIDE_PICTURE_SHARE = 0.92
export const pictureSizes = () => `(min-width: ${WIDE_FROM}px) ${WIDE_PICTURE_SHARE * 100}vw, 100vw`
