// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant y, "It learns you": a quality's color.
// The site's own fingerprint colors (ui/fingerprint/fingerprintMeta), which are chip fills: translucent, and some too
// deep to read as words on the dark panel (Crime, Historical). As ink the same hue is used, lifted to a lightness a
// word can be read at. The plain "funny" takes the mood Funny's color.
import { MOODS } from "~/domain/moods"
import { getFingerprintMeta } from "~/ui/fingerprint/fingerprintMeta"

const FUNNY = MOODS.find((mood) => mood.key === "funny")?.hue ?? "#facc15"

const inks = new Map<string, string>()

/** The color a quality's words are written in. `words`: as said ("funny" for dark humor beside "dark" is the laugh). */
export function inkOf(key: string, words?: string): string {
	if (words === "funny") return FUNNY
	const had = inks.get(key)
	if (had) return had
	let ink = FUNNY
	if (key !== "humor") {
		const [r = 158, g = 158, b = 158] = (getFingerprintMeta(key).color.match(/[\d.]+/g) ?? []).map(Number)
		const max = Math.max(r, g, b) / 255
		const min = Math.min(r, g, b) / 255
		const light = (max + min) / 2
		const spread = max - min
		const saturation = spread === 0 ? 0 : spread / (1 - Math.abs(2 * light - 1))
		let hue = 0
		if (spread !== 0) {
			if (max === r / 255) hue = ((g - b) / 255 / spread) % 6
			else if (max === g / 255) hue = (b - r) / 255 / spread + 2
			else hue = (r - g) / 255 / spread + 4
		}
		// Blues and purples need more light than yellows and greens to read alike.
		const deg = Math.round((hue * 60 + 360) % 360)
		const lift = deg >= 200 && deg <= 300 ? 0.76 : deg <= 20 || deg >= 320 ? 0.72 : 0.66
		ink = `hsl(${deg} ${Math.round(Math.min(0.92, Math.max(0.4, saturation)) * 100)}% ${Math.round(Math.max(light, lift) * 100)}%)`
	}
	inks.set(key, ink)
	return ink
}
