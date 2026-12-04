// A roll's label where Browse's own name for the blend (domain/browse/words.ts `blendName`) doesn't read well as
// one: small fixes of wording, two tropes said as one phrase, and a decade moved in front of a trope's phrase. Pure.

const WORDING: readonly [RegExp, string][] = [
	[/\babout future\b/, "about the future"],
	[/\babout true stories\b/, "based on true stories"],
	[/\babout showbiz\b/, "about show business"],
	[/\bset after the end(?! of)/, "set after the end of the world"],
	[/\bwith true companions\b/, "with a found family"],
	[/\bHistory movies\b/, "Historical movies"],
	[/\bhistory movies\b/, "historical movies"],
]

export function tidyWording(label: string): string {
	let out = label
	for (const [pattern, replacement] of WORDING) out = out.replace(pattern, replacement)
	return out
}

/**
 * Browse says two tropes as "Movies with a red herring with an unreliable narrator"; a roll says "…with a red herring
 * and an unreliable narrator". `says` are the two tropes' own phrases ("with a red herring"). Any other label comes
 * back as it is.
 */
export function joinTwoTropes(label: string, says: readonly string[]): string {
	if (says.length !== 2 || !says.every((say) => say.startsWith("with "))) return label
	for (const [a, b] of [says, [says[1], says[0]]])
		if (label.includes(`${a} ${b}`)) return label.replace(`${a} ${b}`, `${a} and ${b.slice(5)}`)
	return label
}

/** "70s" for the last century's decades, "2010s" for this one's. */
export const shortDecade = (decade: string) => (/^19\d0s$/.test(decade) ? decade.slice(2) : decade)

/**
 * A trope's phrase with a decade behind it reads wrong ("Movies where someone misses the point from the 1970s"), so
 * the decade goes in front: "70s movies where…". `properStart`: the label starts with a proper adjective ("Japanese"),
 * which keeps its capital.
 */
export function decadeInFront(label: string, decade: string, properStart = false): string {
	const behind = ` from the ${decade}`
	if (!label.endsWith(behind)) return label
	const rest = label.slice(0, -behind.length)
	return `${shortDecade(decade)} ${properStart ? rest : rest.charAt(0).toLowerCase() + rest.slice(1)}`
}

/**
 * Browse's name for a blend as a roll's label.
 * - `tropeSays`: the phrases of the blend's tropes, in the name's order.
 * - `decade`: the blend's decade as Browse labels it ("1970s"), when it has one.
 * - `demonym`: the blend's country as an adjective ("Japanese"), when it has one.
 */
export function rollLabel(
	browseName: string,
	parts: {
		tropeSays?: readonly string[]
		decade?: string | null
		demonym?: string | null
	} = {},
): string {
	const says = parts.tropeSays ?? []
	// Joined first: the wording fixes may change a trope's phrase.
	let label = tidyWording(says.length === 2 ? joinTwoTropes(browseName, says) : browseName)
	if (parts.decade && says.length)
		label = decadeInFront(label, parts.decade, !!parts.demonym && label.startsWith(parts.demonym))
	return label
}
