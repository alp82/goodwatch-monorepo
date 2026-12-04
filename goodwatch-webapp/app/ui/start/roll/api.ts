// The start page's reads of rolls (routes api.start.rolls.ts, api.start.roll.ts). All GET, read-only and free. Each
// names the visitor's display language, so titles come as the page shows them (a read's answer is the same for
// everyone of a language, and caches keep it per address).
import type { Roll, RollIndexResponse, RollResponse, RollsResponse } from "~/domain/start-roll/roll"
import { mediaLanguageUrl } from "~/utils/media-presentation"
import { type RollIndex, indexRolls } from "./roll-model"

/** A roll with its first titles; null for an id that names no roll (any more). */
export async function fetchRoll(
	id: string,
	language: string,
	signal?: AbortSignal,
): Promise<Roll | null> {
	return (await fetchRollPage(id, 1, language, signal)).roll
}

/** One page of a roll's whole list. A 404 answers `roll: null`. */
export async function fetchRollPage(
	id: string,
	page: number,
	language: string,
	signal?: AbortSignal,
): Promise<RollResponse> {
	const response = await fetch(
		mediaLanguageUrl(`/api/start/roll?id=${encodeURIComponent(id)}&page=${page}`, language),
		{ signal },
	)
	if (!response.ok && response.status !== 404) throw new Error(`roll ${response.status}`)
	return (await response.json()) as RollResponse
}

/** A new deal that leaves out what was seen and what is waiting. The rolls come without their titles. */
export async function fetchDeal(
	options: { seed: string; count: number; exclude: readonly string[]; language: string },
	signal?: AbortSignal,
): Promise<Roll[]> {
	const params = new URLSearchParams({
		seed: options.seed,
		count: String(options.count),
		// The latest: the address stays well under a server's limit.
		exclude: options.exclude.slice(-150).join(","),
	})
	const response = await fetch(mediaLanguageUrl(`/api/start/rolls?${params}`, options.language), {
		signal,
	})
	if (!response.ok) throw new Error(`rolls ${response.status}`)
	return ((await response.json()) as RollsResponse).rolls
}

/** Which rolls of the pool share a tag. */
export async function fetchRollIndex(signal?: AbortSignal): Promise<RollIndex> {
	const response = await fetch("/api/start/rolls?index=1", { signal })
	if (!response.ok) throw new Error(`roll index ${response.status}`)
	return indexRolls(((await response.json()) as RollIndexResponse).rolls)
}

/** A fresh seed for a new deal. */
export const newSeed = () => Math.random().toString(36).slice(2, 10)
