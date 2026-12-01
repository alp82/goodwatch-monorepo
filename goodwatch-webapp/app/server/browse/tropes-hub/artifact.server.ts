import { createHash } from "node:crypto"
import { setImmediate } from "node:timers/promises"
import { promisify } from "node:util"
import { gunzip } from "node:zlib"
import { timeSlice } from "~/server/time-slice"
import {
	MAX_TITLES,
	MAX_TROPES,
	type TropeIndexFile,
	VERSION,
	parseTropeIndex,
} from "./index-format"
import { pageDirectoryHash } from "./page-directory"

export const CURRENT_KEY = "{trope-index}:current"
const CHECK_EVERY_MS = 60_000
/** A version that failed to load is tried again after this long: a timeout passes, a bad artifact stays bad. */
const RETRY_FAILED_MS = 15 * 60_000
/** The share of the deployed pages an artifact from another page directory may lack (the shipped file lacks a few). */
const MAX_MISSING = 0.005
const CHUNK_BYTES = 1024 * 1024
const MAX_CHUNKS = 32
const MAX_UNPACKED = 64 * CHUNK_BYTES
const unzip = promisify(gunzip)

interface Redis {
	get(key: string): Promise<string | null>
	getBuffer(key: string): Promise<Buffer | null>
}

interface Pointer {
	format: typeof VERSION
	version: string
	chunks: number
	bytes: number
	sha256: string
	built: string
	directory: string
	titles: number
	tropes: number
}

function pointerOf(raw: string): Pointer {
	const p = JSON.parse(raw) as Pointer
	if (
		p.format !== VERSION ||
		typeof p.version !== "string" ||
		!/^[a-f0-9]{32}$/.test(p.version) ||
		typeof p.built !== "string" ||
		!/^\d{4}-\d{2}-\d{2}$/.test(p.built) ||
		!Number.isFinite(Date.parse(p.built)) ||
		new Date(p.built).toISOString().slice(0, 10) !== p.built ||
		typeof p.directory !== "string" ||
		!/^[a-f0-9]{64}$/.test(p.directory) ||
		!Number.isInteger(p.chunks) ||
		p.chunks < 1 ||
		p.chunks > MAX_CHUNKS ||
		!Number.isInteger(p.bytes) ||
		Math.ceil(p.bytes / CHUNK_BYTES) !== p.chunks ||
		typeof p.sha256 !== "string" ||
		!/^[a-f0-9]{64}$/.test(p.sha256) ||
		!Number.isInteger(p.titles) ||
		p.titles < 1 ||
		p.titles > MAX_TITLES ||
		!Number.isInteger(p.tropes) ||
		p.tropes < 1 ||
		p.tropes > MAX_TROPES
	)
		throw new Error("Invalid trope index pointer")
	return p
}

export async function decodeTropeIndex(file: Buffer): Promise<TropeIndexFile> {
	const bytes = await unzip(file, { maxOutputLength: MAX_UNPACKED })
	return parseTropeIndex(bytes)
}

async function loadArtifact(redis: Redis, pointer: Pointer): Promise<TropeIndexFile> {
	const file = Buffer.allocUnsafe(pointer.bytes)
	const hash = createHash("sha256")
	const slice = timeSlice()
	for (let n = 0; n < pointer.chunks; n++) {
		const chunk = await readRedis(
			redis.getBuffer(`trope-index:artifact:${pointer.version}:${n}`),
			1500,
		)
		const length = Math.min(CHUNK_BYTES, pointer.bytes - n * CHUNK_BYTES)
		if (chunk?.length !== length) throw new Error(`Invalid trope index chunk ${n}`)
		chunk.copy(file, n * CHUNK_BYTES)
		hash.update(chunk)
		if (slice.due()) await slice.pause()
	}
	if (hash.digest("hex") !== pointer.sha256) throw new Error("Trope index checksum mismatch")
	const index = await decodeTropeIndex(file)
	if (
		index.header.built !== pointer.built ||
		index.header.titles !== pointer.titles ||
		index.header.tropes !== pointer.tropes
	)
		throw new Error("Trope index header differs from the pointer")
	return index
}

async function readRedis<T>(read: Promise<T>, timeout: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined
	try {
		return await Promise.race([
			read,
			new Promise<never>((_, reject) => {
				timer = setTimeout(() => reject(new Error("Trope index Redis read timed out")), timeout)
				timer.unref()
			}),
		])
	} finally {
		clearTimeout(timer)
	}
}

interface Shipped<T> {
	value: T | null
	built: string | null
}

/** Requests share the local file load and refresh Redis in the background. */
export function tropeIndexLoader<T>(deps: {
	redis: () => Redis | null
	fallback: () => Promise<Shipped<T>>
	pageIds: () => Promise<readonly string[]>
	prepare: (index: TropeIndexFile) => Promise<T>
	onError: (error: unknown) => void
	now?: () => number
}) {
	const now = deps.now ?? (() => performance.now())
	let loadingShipped: Promise<void> | null = null
	let directory: Promise<{ ids: readonly string[]; hash: string }> | undefined
	let current: T | null = null
	let acceptedBuilt: string | null = null
	let version: string | null = null
	let failed: { version: string; at: number } | null = null
	let checkedAt = -Infinity
	let checking = false
	let initialized = false

	async function check() {
		let attempted: string | null = null
		try {
			const redis = deps.redis()
			if (!redis) return
			const raw = await readRedis(redis.get(CURRENT_KEY), 750)
			if (!raw) return
			const pointer = pointerOf(raw)
			if (pointer.version === version) return
			if (failed?.version === pointer.version && now() - failed.at < RETRY_FAILED_MS) return
			if (acceptedBuilt && pointer.built < acceptedBuilt) return
			attempted = pointer.version
			const pages = await (directory ??= deps.pageIds().then(
				(ids) => ({ ids, hash: pageDirectoryHash(ids) }),
				(error) => {
					directory = undefined
					throw error
				},
			))
			const index = await loadArtifact(redis, pointer)
			if (pointer.directory !== pages.hash) {
				const covered = new Set(index.tropes.map(({ id }) => id))
				const missing = pages.ids.reduce((n, id) => n + (covered.has(id) ? 0 : 1), 0)
				if (missing > pages.ids.length * MAX_MISSING)
					throw new Error("Trope index does not cover the deployed page directory")
			}
			current = await deps.prepare(index)
			acceptedBuilt = pointer.built
			version = pointer.version
		} catch (error) {
			if (attempted) failed = { version: attempted, at: now() }
			deps.onError(error)
		}
	}

	return {
		get(): Promise<T | null> {
			if (!initialized && !loadingShipped) {
				loadingShipped = deps
					.fallback()
					.then((file) => {
						current = file.value
						acceptedBuilt = file.built
					})
					.catch(deps.onError)
					.finally(() => {
						initialized = true
						loadingShipped = null
					})
			}
			const local = loadingShipped
			if (!checking && now() - checkedAt >= CHECK_EVERY_MS) {
				checking = true
				void setImmediate()
					.then(() => local)
					.then(check)
					.finally(() => {
						checkedAt = now()
						checking = false
					})
			}
			return local ? local.then(() => current) : Promise.resolve(current)
		},
	}
}
