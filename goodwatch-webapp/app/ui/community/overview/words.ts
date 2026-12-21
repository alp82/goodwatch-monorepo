// How the Community Overview says its numbers: small ones in words, shares as people say them, scores by their name.

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]
const PLURAL = [
	"",
	"ones",
	"twos",
	"threes",
	"fours",
	"fives",
	"sixes",
	"sevens",
	"eights",
	"nines",
	"tens",
]

export const num = (n: number) => n.toLocaleString("en-US")
/** "three", "1,204". */
export const say = (n: number) => (n >= 0 && n <= 10 ? WORDS[n] : num(n))
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** "Three", "1,204". */
export const Say = (n: number) => cap(say(n))

/** "Tuesday, December 15": the first of the seven days as the kicker says it. */
export const sinceDay = (since: number) =>
	new Date(since).toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
		timeZone: "UTC",
	})

/** "254 eights", "a single 2", "no fours". */
export const countOf = (score: number, n: number) =>
	n === 0 ? `no ${PLURAL[score]}` : n === 1 ? `a single ${score}` : `${num(n)} ${PLURAL[score]}`

/** A share as people say it: "half", "two in three", "seven in ten". */
export function share(f: number): string {
	const named: [number, string][] = [
		[1 / 2, "half"],
		[1 / 3, "a third"],
		[2 / 3, "two in three"],
		[1 / 4, "a quarter"],
		[3 / 4, "three in four"],
		[1 / 5, "one in five"],
		[4 / 5, "four in five"],
		[1 / 10, "one in ten"],
		[9 / 10, "nine in ten"],
	]
	for (const [v, w] of named) if (Math.abs(f - v) < 0.025) return w
	const tenths = Math.round(f * 10)
	return tenths <= 0 ? "hardly any" : tenths >= 10 ? "nearly all" : `${WORDS[tenths]} in ten`
}

/** "Loved by @a and @b", "Loved by @a, @b and three more" (`members` counts the faces left out too). */
export function lovedBy(handles: string[], members: number) {
	const names = handles.map((h) => "@" + h)
	if (members <= 2 && names.length === members) return `Loved by ${names.join(" and ")}`
	return `Loved by ${names.slice(0, 2).join(", ")} and ${say(members - Math.min(2, names.length))} more`
}
