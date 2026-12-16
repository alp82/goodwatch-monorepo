// Real frames for /random frame (`server-data/frame-stills.json.gz`): a movie's TMDB backdrops that Jev judged to be a
// frame from the film itself rather than key art. Written offline by scripts/discord-frame-stills.mjs; nothing is
// asked at draw time. Read and unzipped once per process on the first frame draw; an unreadable file means no
// stills (the draw says so) and the next draw tries again.
import { readFile } from "node:fs/promises"
import path from "node:path"
import { gunzipSync } from "node:zlib"

const FILE = path.join(process.cwd(), "server-data", "frame-stills.json.gz")
const PATH = /^\/[A-Za-z0-9]{8,48}\.(?:jpg|png)$/

/** Movie title ids ("movie:603") to their checked stills; anything malformed is left out. */
export function parseFrameStills(file: Buffer): ReadonlyMap<string, readonly string[]> {
	const stills = new Map<string, readonly string[]>()
	let movies: unknown
	try {
		movies = (JSON.parse(gunzipSync(file).toString("utf8")) as { movies?: unknown }).movies
	} catch {
		return stills
	}
	if (!movies || typeof movies !== "object") return stills
	for (const [id, paths] of Object.entries(movies)) {
		if (!/^[1-9]\d{0,9}$/.test(id) || !Array.isArray(paths)) continue
		const safe = paths.filter((p): p is string => typeof p === "string" && PATH.test(p))
		if (safe.length) stills.set("movie:" + id, safe)
	}
	return stills
}

let loading: Promise<ReadonlyMap<string, readonly string[]>> | null = null

export const frameStills = (): Promise<ReadonlyMap<string, readonly string[]>> =>
	(loading ??= readFile(FILE)
		.then(parseFrameStills, (error) => {
			console.error("Frame stills unavailable", error)
			return new Map()
		})
		.then((stills) => {
			if (!stills.size) loading = null
			return stills
		}))
