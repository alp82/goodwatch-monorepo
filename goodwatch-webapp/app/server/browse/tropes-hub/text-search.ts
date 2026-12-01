// A small in-memory search over names and one-liners: every word must match (exactly, as the start of a word, or with a
// typo or two), names count more than one-liners, and a better-known entry wins a tie. "chekovs gun", "mcguffin",
// "redherring" and "gun on the wall" all find what they mean. Pure.
import { norm } from "~/domain/tropes/search-words"
import { timeSlice } from "~/server/time-slice"

export interface SearchDoc {
	/** The name: matches here count most. */
	label: string
	/** Other text to search (the one-liner, the title phrase). */
	say: string
	line: string
}

export interface SearchHit {
	i: number
	score: number
}

export interface SearchResult {
	hits: SearchHit[]
	/** The query as it was read, when a word needed a typo fix for the best hit. */
	meant: string | null
	/** Nothing has every word; these have most. */
	loose: boolean
	/** Words that matched through a typo fix, for marking. */
	terms: string[]
}

const STOP = new Set(
	"the a an of to in on and or is it its with for that this as at by be are was from when who you your they their them".split(
		" ",
	),
)

/** Query words remembered. */
const RECENT = 64

const LABEL = 1
const SAY = 2
const LINE = 4

/** Typos allowed for a word of this length. */
const typos = (length: number) => (length <= 3 ? 0 : length <= 7 ? 1 : 2)

/**
 * Edits between two words (insert, delete, replace, swap of neighbors), or `max + 1` when there are more. With `prefix`
 * the first word only has to match the start of the second.
 */
export function edits(a: string, b: string, max: number, prefix = false): number {
	const n = a.length
	const m = prefix ? Math.min(b.length, n + max) : b.length
	if (!prefix && Math.abs(n - m) > max) return max + 1
	if (prefix && n - m > max) return max + 1
	let prev2: number[] = []
	let prev = Array.from({ length: m + 1 }, (_, j) => j)
	for (let i = 1; i <= n; i++) {
		const row = [i]
		let low = i
		for (let j = 1; j <= m; j++) {
			const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1
			let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost)
			if (
				i > 1 &&
				j > 1 &&
				a.charCodeAt(i - 1) === b.charCodeAt(j - 2) &&
				a.charCodeAt(i - 2) === b.charCodeAt(j - 1)
			)
				v = Math.min(v, prev2[j - 2] + 1)
			row.push(v)
			if (v < low) low = v
		}
		if (low > max) return max + 1
		prev2 = prev
		prev = row
	}
	if (!prefix) return prev[m]
	let best = max + 1
	for (let j = Math.max(0, n - max); j <= m; j++) if (prev[j] < best) best = prev[j]
	return best
}

export class TextSearch {
	private readonly words: string[] = []
	private readonly wordId = new Map<string, number>()
	/**
	 * Every word's entries, one word after the other, in entry order: the entry and, in the lowest three bits, which of
	 * its fields hold the word. Flat, because as an array per word it takes ten times the memory.
	 */
	private postings = new Int32Array(0)
	/** Where each word's entries start, and after the last word where they end. */
	private starts = new Int32Array(1)
	/** The last query words and what they may stand for: the costly part, and typing on repeats them. */
	private readonly recent = new Map<string, Map<number, number>>()
	private readonly labels: string[] = []
	private readonly squashed: string[] = []
	private readonly labelWords: number[] = []

	private constructor() {}

	get size() {
		return this.labels.length
	}

	/** Built in slices: an entry's place in `docs` is its index in every hit. */
	static async of(docs: readonly SearchDoc[], slice = timeSlice()): Promise<TextSearch> {
		const search = new TextSearch()
		const perWord: number[][] = []
		for (const doc of docs) {
			if (slice.due()) await slice.pause()
			search.add(doc, perWord)
		}
		search.starts = new Int32Array(perWord.length + 1)
		perWord.forEach((list, id) => {
			search.starts[id + 1] = search.starts[id] + list.length
		})
		search.postings = new Int32Array(search.starts[perWord.length])
		for (let id = 0; id < perWord.length; id++) {
			if (slice.due()) await slice.pause()
			search.postings.set(perWord[id], search.starts[id])
		}
		return search
	}

	private add(d: SearchDoc, perWord: number[][]) {
		const i = this.labels.length
		const label = norm(d.label)
		this.labels.push(label)
		this.squashed.push(label.replace(/ /g, ""))
		const seen = new Map<string, number>()
		const tokens = label.split(" ").filter(Boolean)
		this.labelWords.push(tokens.length)
		for (const w of tokens) seen.set(w, (seen.get(w) ?? 0) | LABEL)
		for (const w of norm(d.say).split(" ")) if (w) seen.set(w, (seen.get(w) ?? 0) | SAY)
		for (const w of norm(d.line).split(" ")) if (w) seen.set(w, (seen.get(w) ?? 0) | LINE)
		for (const [w, fields] of seen) {
			let id = this.wordId.get(w)
			if (id === undefined) {
				id = this.words.length
				this.words.push(w)
				this.wordId.set(w, id)
				perWord.push([])
			}
			perWord[id].push(i * 8 + fields)
		}
	}

	/** Whether an entry has a word. The word's entries are in order: a binary search. */
	private holds(id: number, doc: number): boolean {
		let lo = this.starts[id]
		let hi = this.starts[id + 1] - 1
		while (lo <= hi) {
			const mid = (lo + hi) >> 1
			const at = this.postings[mid] >> 3
			if (at === doc) return true
			if (at < doc) lo = mid + 1
			else hi = mid - 1
		}
		return false
	}

	/** The words a query word may stand for, each with what the match costs (0 exact, more for a guess). */
	private candidates(token: string, typing: boolean): Map<number, number> {
		const key = `${token}${typing ? "…" : ""}`
		const hit = this.recent.get(key)
		const found = hit ?? this.wordsLike(token, typing)
		this.recent.delete(key)
		this.recent.set(key, found)
		if (this.recent.size > RECENT) this.recent.delete(this.recent.keys().next().value as string)
		return found
	}

	private wordsLike(token: string, typing: boolean): Map<number, number> {
		const out = new Map<number, number>()
		const exact = this.wordId.get(token)
		if (exact !== undefined) out.set(exact, 0)
		// A word the texts know as it stands is never read as a typo of another ("wall" is not "will").
		const max = exact === undefined ? typos(token.length) : 0
		for (let id = 0; id < this.words.length; id++) {
			if (id === exact) continue
			const w = this.words[id]
			if (token.length >= 2 && w.length > token.length && w.startsWith(token)) {
				out.set(id, typing ? 0.15 : 0.4)
				continue
			}
			if (!max) continue
			const d = edits(token, w, max)
			if (d <= max) {
				// A stop word is never what a typo meant ("thier" is not "their" here: it would match everything).
				if (!STOP.has(w)) out.set(id, d === 1 ? 1 : 1.9)
				continue
			}
			if (max && typing && token.length >= 5 && w.length > token.length + 1) {
				if (edits(token, w, 1, true) <= 1 && !STOP.has(w)) out.set(id, 1.3)
			}
		}
		return out
	}

	/**
	 * `prior`: a small bonus per entry, 0 to about 8, for the well-known ones. `allow`: which entries may be found.
	 */
	search(
		query: string,
		{
			prior,
			allow,
			limit = 400,
		}: { prior: ArrayLike<number>; allow?: (i: number) => boolean; limit?: number },
	): SearchResult {
		const q = norm(query)
		const none: SearchResult = { hits: [], meant: null, loose: false, terms: [] }
		if (!q) return none
		const typing = !/\s$/.test(query)
		const tokens = q.split(" ").slice(0, 8)
		const hasContent = tokens.some((t) => !STOP.has(t))
		const need = tokens.map((t) => !hasContent || !STOP.has(t))
		const perToken: Float32Array[] = []
		const matched: Map<number, number>[] = []
		tokens.forEach((token, ti) => {
			const cand = this.candidates(token, typing && ti === tokens.length - 1)
			matched.push(cand)
			const best = new Float32Array(this.size)
			for (const [id, cost] of cand) {
				const keep = 1 - 0.3 * cost
				for (let k = this.starts[id]; k < this.starts[id + 1]; k++) {
					const posting = this.postings[k]
					const s = (posting & LABEL ? 10 : posting & SAY ? 4 : 3) * keep
					const doc = posting >> 3
					if (s > best[doc]) best[doc] = s
				}
			}
			perToken.push(best)
		})
		const required = need.filter(Boolean).length
		const squashedQ = q.replace(/ /g, "")
		const score = new Float32Array(this.size)
		let strict = 0
		const coverage = new Uint8Array(this.size)
		for (let i = 0; i < this.size; i++) {
			if (allow && !allow(i)) continue
			let s = 0
			let got = 0
			let inLabel = 0
			for (let t = 0; t < tokens.length; t++) {
				const v = perToken[t][i]
				if (v > 0) {
					s += v
					if (need[t]) got++
					if (v >= 4.2) inLabel++
				}
			}
			const label = this.labels[i]
			const joined = squashedQ.length >= 4 && this.squashed[i].includes(squashedQ)
			if (!got && !joined) continue
			if (joined && got < required) {
				// "redherring", "mac guffin": the name holds the query once the spaces are gone.
				got = required
				s += 8 * tokens.length
			}
			coverage[i] = got
			if (got === required) strict++
			// The exact name wins outright. A name that merely starts with the words gets a nudge, small enough that a
			// far better-known trope with the same words elsewhere in its name still comes first.
			if (label === q) s += 60
			else if (label.startsWith(q)) s += 2.5
			else if (joined) s += 2
			s += (6 * inLabel) / Math.max(1, this.labelWords[i])
			s += prior[i]
			score[i] = s
		}
		let loose = false
		let floor = required
		if (!strict) {
			loose = true
			floor = Math.max(1, Math.ceil(required / 2))
		}
		let hits: SearchHit[] = []
		for (let i = 0; i < this.size; i++) {
			if (coverage[i] < floor) continue
			hits.push({ i, score: loose ? score[i] * (coverage[i] / required) ** 2 : score[i] })
		}
		if (!hits.length && squashedQ.length >= 5) {
			// A joined name with a typo ("chekovsgun"): compare whole names.
			const max = 2
			for (let i = 0; i < this.size; i++) {
				if (allow && !allow(i)) continue
				const d = edits(squashedQ, this.squashed[i], max)
				if (d <= max) hits.push({ i, score: 20 - 5 * d + prior[i] })
			}
			loose = false
			if (hits.length) {
				hits.sort((a, b) => b.score - a.score)
				return {
					hits: hits.slice(0, limit),
					meant: this.labels[hits[0].i],
					loose,
					terms: this.labels[hits[0].i].split(" "),
				}
			}
		}
		if (!hits.length) return none
		hits.sort((a, b) => b.score - a.score)
		const total = hits
		hits = hits.slice(0, limit)

		// How the query was read for the best hit: the word of that trope each query word matched.
		const top = total[0].i
		const terms = new Set<string>()
		let fixed = false
		const read = tokens.map((token, t) => {
			let bestWord = token
			let bestCost = Infinity
			for (const [id, cost] of matched[t]) {
				if (cost >= bestCost) continue
				if (this.holds(id, top)) {
					bestCost = cost
					bestWord = this.words[id]
				}
			}
			if (bestCost >= 1 && bestCost < Infinity) {
				fixed = true
				terms.add(bestWord)
			}
			return bestCost < 1 ? token : bestWord
		})
		for (let t = 0; t < tokens.length; t++)
			for (const [id, cost] of matched[t])
				if (cost >= 1 && terms.size < 60) terms.add(this.words[id])
		return { hits, meant: fixed ? read.join(" ") : null, loose, terms: [...terms] }
	}
}
