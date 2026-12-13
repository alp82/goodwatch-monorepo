// A badge's colours (badge spec, Badge design): each badge's duotone pair, the ink they sit on, and the blends the
// Badges page, the step effects, the earned banner and the link preview draw with. Pure and browser-safe.

export type Rgb = [number, number, number]

/** The dark ground every badge colour sits on. */
export const INK = "#0b0f19"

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

/** A badge's duotone pair, light and deep, by catalogue order. */
export const badgeHue = (index: number) => palette[index % palette.length]

export const rgb = (hex: string): Rgb =>
	[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb

/** `t` of colour `a` over `b`. */
export const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
	a.map((c, i) => Math.round(c * t + b[i] * (1 - t))) as Rgb

/** `t` of colour `a` over `b`, as CSS: for renderers without color-mix (the link preview). */
export const blend = (a: string, b: string, t: number) =>
	`rgb(${mix(rgb(a), rgb(b), t).join(", ")})`
