// Which parts of the score pill show, as class names: "hidden" for never, "" for always, else container-query classes
// that switch with the poster card's width. Pure, so it is tested without the app.
import type { CardSize, PartSize } from "./size"

/** The GoodWatch logo in its block, fixed sizes: on L, and on M from an 8rem card. */
const LOGO: Record<CardSize, string> = {
	S: "hidden",
	M: "score-logo",
	L: "h-3.5",
}

export interface PillParts {
	gw: string
	/** The state icon and its hairline. */
	mark: string
	/** "you" before the viewer's number. */
	label: string
	logo: string
	/** The pill itself. */
	pill: string
}

/** Keep personal marks visible even when the poster has no score or is in a narrow shelf. */
export function pillParts(
	size: PartSize,
	scored: boolean,
	_hasGw: boolean,
	mark: boolean,
): PillParts {
	if (size !== "auto") return { gw: "", mark: "", label: "", logo: LOGO[size], pill: "" }
	return {
		gw: "",
		mark:
			scored && mark
				? "inline-flex @max-[6rem]/card:absolute @max-[6rem]/card:top-full @max-[6rem]/card:right-0 @max-[6rem]/card:mt-1 @max-[6rem]/card:rounded-md @max-[6rem]/card:bg-gray-950/90"
				: "",
		label: "sr-only @min-[6.5rem]/card:not-sr-only",
		logo: !scored && !mark ? "score-logo" : "hidden",
		pill: scored && mark ? "relative" : "",
	}
}
