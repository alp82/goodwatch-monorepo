// Offline pass for /random frame: which catalog backdrops are real frames from the film, not key art.
//
// TMDB's most-voted textless backdrops are mostly posters and composites, so each candidate is shown once to Jev
// with one typed question. Backdrops answering 0.7 or higher are kept, at most STORED per movie, in
// server-data/frame-stills.json.gz, which the bot reads; nothing is asked at draw time.
//
// Refresh (TMDB's terms cap cached data at 6 months):
//   CRATE_SQL_URL=http://<read-only crate>/_sql TYPESAFE_API_KEY=… node scripts/discord-frame-stills.mjs --work <dir>
// Reads only: CrateDB (SELECT), image.tmdb.org and the TypeSafe API. Every request and answer goes to <dir>, and a
// rerun with the same <dir> skips movies already checked, so it resumes after a stop. Options:
//   --budget <usd>  stop before spending more (default 8)   --limit <n>  check at most n more movies
//   --write-only    rebuild the data file from <dir> without asking anything
import { createHash } from "node:crypto"
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { gzipSync } from "node:zlib"

export const QUESTION = {
	type: "noul",
	instructions: "Is `image` a frame from the film itself, as a viewer would see it on screen?",
	criteria: {
		true: "One moment from a scene: the characters are inside the film's setting, mid-action or mid-conversation, framed like a camera shot.",
		false:
			"Artwork made for marketing: characters arranged or composited together, a painted or collage design, a posed portrait against a plain or graphic background, or poster art with empty space left for a title.",
	},
}
export const KEEP = 0.7
/** Stop asking about a movie once this many frames are kept, or after CHECKED_MAX candidates. */
export const WANT = 8
export const CHECKED_MAX = 24
/** Frames per movie in the data file. */
export const STORED = 6
/** The movies the bot's pool draws from: Discover's vote count, a poster, not adult. */
export const MIN_VOTES = 50_000
/** Today's most popular movies go first, so the bot's current pool is covered even if the budget runs out. */
export const POPULAR_FIRST = 300
const USD_PER_TOKEN = 0.042 / 1e6
const BATCH = 6
const PARALLEL_MOVIES = 2
const PATH = /^\/[A-Za-z0-9]{8,48}\.(?:jpg|png)$/
const OUT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"..",
	"server-data",
	"frame-stills.json.gz",
)

/** Popular first, then the best-known by IMDb votes, then by GoodWatch votes; ties by id so reruns agree. */
export function orderMovies(rows) {
	const byPopularity = [...rows].sort(
		(a, b) => b.popularity - a.popularity || a.tmdb_id - b.tmdb_id,
	)
	const first = byPopularity.slice(0, POPULAR_FIRST)
	const seen = new Set(first.map((r) => r.tmdb_id))
	const rest = rows
		.filter((r) => !seen.has(r.tmdb_id))
		.sort(
			(a, b) =>
				(b.imdb_votes ?? 0) - (a.imdb_votes ?? 0) || b.votes - a.votes || a.tmdb_id - b.tmdb_id,
		)
	return [...first, ...rest].map((r) => r.tmdb_id)
}

/** Hamming distance of two 64-bit difference hashes as hex. */
export function distance(a, b) {
	let x = BigInt("0x" + a) ^ BigInt("0x" + b)
	let n = 0
	while (x) {
		n += Number(x & 1n)
		x >>= 1n
	}
	return n
}
/** The same shot in another grade or crop stays within this many bits. */
export const SAME_SHOT = 6

/** Kept paths for a movie: real frames in the order asked, near-duplicates of an earlier keep left out. */
export function keptFrames(checked) {
	const kept = []
	for (const c of checked) {
		if (!(c.is_frame >= KEEP) || !PATH.test(c.path)) continue
		if (c.hash && kept.some((k) => k.hash && distance(k.hash, c.hash) <= SAME_SHOT)) continue
		kept.push(c)
	}
	return kept.map((c) => c.path)
}

/** The data file: tmdb id → up to STORED kept backdrop paths; movies with none are left out. */
export function dataFile(records, generated) {
	const movies = {}
	for (const r of [...records].sort((a, b) => a.tmdb_id - b.tmdb_id)) {
		const kept = keptFrames(r.checked).slice(0, STORED)
		if (kept.length) movies[r.tmdb_id] = kept
	}
	return { generated, question: questionVersion(), threshold: KEEP, movies }
}

export const questionVersion = () =>
	createHash("sha256").update(JSON.stringify(QUESTION)).digest("hex").slice(0, 12)

// ---------- the pass ----------

function args(argv) {
	const out = {
		work: path.join(os.homedir(), ".cache", "goodwatch", "frame-stills"),
		budget: 8,
		limit: Infinity,
	}
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === "--work") out.work = argv[++i]
		else if (argv[i] === "--budget") out.budget = Number(argv[++i])
		else if (argv[i] === "--limit") out.limit = Number(argv[++i])
		else if (argv[i] === "--write-only") out.writeOnly = true
		else throw new Error("Unknown option " + argv[i])
	}
	return out
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Retries throttling and server errors politely, honoring Retry-After. */
async function retrying(label, run) {
	for (let attempt = 0; ; attempt++) {
		const res = await run()
		if (res.ok) return res
		if ((res.status === 429 || res.status >= 500) && attempt < 6) {
			const wait = Number(res.headers.get("retry-after")) * 1000 || 2000 * 2 ** attempt
			await res.arrayBuffer().catch(() => {})
			await sleep(Math.min(wait, 60_000))
			continue
		}
		throw new Error(`${label}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
	}
}

async function sql(stmt, values = []) {
	const headers = { "content-type": "application/json" }
	if (process.env.CRATE_USER)
		headers.authorization =
			"Basic " +
			Buffer.from(`${process.env.CRATE_USER}:${process.env.CRATE_PASS ?? ""}`).toString("base64")
	const res = await retrying("crate", () =>
		fetch(process.env.CRATE_SQL_URL, {
			method: "POST",
			headers,
			body: JSON.stringify({ stmt, args: values }),
		}),
	)
	const body = await res.json()
	return body.rows.map((row) => Object.fromEntries(body.cols.map((c, i) => [c, row[i]])))
}

async function differenceHash(bytes) {
	const { default: sharp } = await import("sharp")
	const px = await sharp(bytes).grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer()
	let bits = 0n
	for (let y = 0; y < 8; y++)
		for (let x = 0; x < 8; x++) bits = (bits << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n)
	return bits.toString(16).padStart(16, "0")
}

async function ask(movie, candidate, log) {
	const image = await retrying("tmdb", () => fetch("https://image.tmdb.org/t/p/w780" + candidate))
	const bytes = Buffer.from(await image.arrayBuffer())
	const format = candidate.endsWith(".png") ? "png" : "jpg"
	const request = {
		model: "jev-latest",
		state: { film: `${movie.title} (${movie.year ?? "unknown year"})`, image: "backdrop" },
		assets: { backdrop: { type: "image", format, data_base64: bytes.toString("base64") } },
		questions: { is_frame: QUESTION },
	}
	const res = await retrying("jev", () =>
		fetch("https://api.typesafe.ai/v1/systemone", {
			method: "POST",
			headers: {
				"content-type": "application/json",
				authorization: "Bearer " + process.env.TYPESAFE_API_KEY,
				"TypeSafe-Danger-Zone-Images": "true",
			},
			body: JSON.stringify(request),
		}),
	)
	const answer = await res.json()
	request.assets.backdrop.data_base64 = "<w780" + candidate + ">"
	log({ tmdb_id: movie.tmdb_id, path: candidate, request, response: answer })
	const is_frame = answer.answers?.is_frame?.noul
	if (typeof is_frame !== "number") throw new Error("jev: no answer for " + candidate)
	return {
		path: candidate,
		is_frame,
		hash: is_frame >= KEEP ? await differenceHash(bytes) : null,
		tokens: answer.usage?.input_tokens ?? 0,
		model: answer.model,
	}
}

async function checkMovie(movie, log) {
	const candidates = (
		await sql(
			"SELECT url_path FROM media_image WHERE media_type = 'movie' AND media_tmdb_id = ? AND image_type = 'backdrops' AND language_code = '' AND width >= 1280 ORDER BY tmdb_vote_count ASC, url_path LIMIT ?",
			[movie.tmdb_id, CHECKED_MAX * 2],
		)
	)
		.map((r) => r.url_path)
		.filter((p) => PATH.test(p))
		.slice(0, CHECKED_MAX)
	const checked = []
	for (let i = 0; i < candidates.length && keptFrames(checked).length < WANT; i += BATCH) {
		const answers = await Promise.allSettled(
			candidates.slice(i, i + BATCH).map((c) => ask(movie, c, log)),
		)
		for (const a of answers) {
			if (a.status === "fulfilled") checked.push(a.value)
			// A missing image is skipped; an API failure fails the movie so a rerun asks again.
			else if (!/^Error: tmdb: HTTP 404/.test(String(a.reason))) throw a.reason
		}
	}
	return { tmdb_id: movie.tmdb_id, candidates: candidates.length, checked }
}

function readRecords(file) {
	if (!existsSync(file)) return []
	return readFileSync(file, "utf8")
		.split("\n")
		.filter(Boolean)
		.map((l) => JSON.parse(l))
}

function writeData(records) {
	const data = dataFile(records, new Date().toISOString().slice(0, 10))
	writeFileSync(OUT, gzipSync(JSON.stringify(data), { level: 9 }))
	const counts = Object.values(data.movies).map((m) => m.length)
	console.log(
		`Wrote ${path.relative(process.cwd(), OUT)}: ${counts.length} movies with frames of ${records.length} checked, ${counts.reduce((a, b) => a + b, 0)} frames`,
	)
}

async function main() {
	const opt = args(process.argv.slice(2))
	mkdirSync(opt.work, { recursive: true })
	const doneFile = path.join(opt.work, "movies.jsonl")
	const requestFile = path.join(opt.work, "requests.jsonl")
	const records = readRecords(doneFile)
	if (opt.writeOnly) return writeData(records)
	if (!process.env.CRATE_SQL_URL || !process.env.TYPESAFE_API_KEY)
		throw new Error("Set CRATE_SQL_URL and TYPESAFE_API_KEY (see the top of this file).")

	const done = new Set(records.map((r) => r.tmdb_id))
	let spent =
		records.reduce((s, r) => s + r.checked.reduce((t, c) => t + c.tokens, 0), 0) * USD_PER_TOKEN
	const rows = await sql(
		`SELECT tmdb_id, title, release_year AS year, popularity, goodwatch_overall_score_voting_count AS votes, imdb_user_score_rating_count AS imdb_votes FROM movie WHERE goodwatch_overall_score_voting_count >= ${MIN_VOTES} AND poster_path IS NOT NULL AND adult = false LIMIT 100000`,
	)
	const byId = new Map(rows.map((r) => [r.tmdb_id, r]))
	const queue = orderMovies(rows)
		.filter((id) => !done.has(id))
		.slice(0, opt.limit)
	console.log(
		`${rows.length} movies, ${done.size} done, ${queue.length} to check, $${spent.toFixed(2)} spent`,
	)

	// A whole movie at most: CHECKED_MAX answers at the largest image size seen so far.
	let tokensPerAnswer = 1600
	let stopped = false
	const log = (entry) => appendFileSync(requestFile, JSON.stringify(entry) + "\n")
	const worker = async () => {
		while (queue.length && !stopped) {
			if (spent + PARALLEL_MOVIES * CHECKED_MAX * tokensPerAnswer * USD_PER_TOKEN > opt.budget) {
				stopped = true
				console.log(`Budget: stopping at $${spent.toFixed(2)} of $${opt.budget}`)
				break
			}
			const movie = byId.get(queue.shift())
			try {
				const record = await checkMovie(movie, log)
				for (const c of record.checked) tokensPerAnswer = Math.max(tokensPerAnswer, c.tokens)
				spent += record.checked.reduce((t, c) => t + c.tokens, 0) * USD_PER_TOKEN
				appendFileSync(doneFile, JSON.stringify(record) + "\n")
				records.push(record)
				if (records.length % 50 === 0)
					console.log(
						`${records.length} movies checked, $${spent.toFixed(2)} spent, ${queue.length} left`,
					)
			} catch (error) {
				console.error(
					`Movie ${movie.tmdb_id} failed, a rerun asks again:`,
					String(error).slice(0, 300),
				)
			}
		}
	}
	await Promise.all(Array.from({ length: PARALLEL_MOVIES }, worker))
	console.log(`Done: ${records.length} movies checked, $${spent.toFixed(2)} spent`)
	writeData(records)
}

if (process.argv[1] === fileURLToPath(import.meta.url))
	main().catch((error) => {
		console.error(error)
		process.exit(1)
	})
