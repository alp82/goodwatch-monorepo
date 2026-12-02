// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant c, "Pull a thread".
// Where a thread leads on: the other sparks of the pool that share one of its parts (the same mood, trope, era…).
// The pool's list is small (ids, labels and lines) and read once, the first time a thread is followed.
import { useEffect, useState } from "react"
import type { Spark, SparkKind, SparkPart, SparkPartKind } from "~/prototype/start/kit"

export type PoolSpark = { id: string; kind: SparkKind; label: string; line: string | null }

let pool: Promise<PoolSpark[]> | null = null

function readPool(): Promise<PoolSpark[]> {
	if (!pool) {
		const request = fetch("/prototype/start-sparks?pool=1")
			.then((response) => {
				if (!response.ok) throw new Error(`pool ${response.status}`)
				return response.json() as Promise<{ sparks?: PoolSpark[] }>
			})
			.then((data) => data.sparks ?? [])
		pool = request
		// A failed read is forgotten, so the next thread asks again.
		request.catch(() => {
			if (pool === request) pool = null
		})
	}
	return pool
}

/** The pool's sparks once `wanted`; null until they are read (or when they can't be). */
export function usePool(wanted: boolean): PoolSpark[] | null {
	const [sparks, setSparks] = useState<PoolSpark[] | null>(null)
	useEffect(() => {
		if (!wanted || sparks) return
		let live = true
		readPool().then(
			(list) => {
				if (live) setSparks(list)
			},
			(error) => console.error("Start prototype c: the pool couldn't be read", error),
		)
		return () => {
			live = false
		}
	}, [wanted, sparks])
	return sparks
}

/** A part's place in a spark's id: "mood-cozy", "decade-1960s", "country-japan". */
const FAMILY: Record<SparkPartKind, string> = {
	mood: "mood",
	theme: "theme",
	style: "style",
	trope: "trope",
	genre: "genre",
	era: "decade",
	place: "country",
}

const KIND_OF_FAMILY: Record<string, SparkPartKind> = {
	mood: "mood",
	theme: "theme",
	style: "style",
	trope: "trope",
	genre: "genre",
	decade: "era",
	country: "place",
}

const segmentsOf = (id: string) => id.split(".").slice(1)

/** The kinds of a spark's parts, read from its id (for a pool spark, which carries no parts). */
export function kindsOfId(id: string): SparkPartKind[] {
	return segmentsOf(id).flatMap((segment) => {
		const kind = KIND_OF_FAMILY[segment.slice(0, segment.indexOf("-"))]
		return kind ? [kind] : []
	})
}

export type Onward = {
	part: SparkPart
	sparks: PoolSpark[]
	/** Nothing else is built on this part: these are its neighbors instead ("Other tropes", "Other decades"). */
	kin: string | null
}

const KIN: Record<SparkPartKind, string> = {
	mood: "Other moods",
	theme: "Other themes",
	style: "Other styles",
	trope: "Other tropes",
	genre: "Other genres",
	era: "Other decades",
	place: "Other places",
}

const yearOf = (segment: string) => Number.parseInt(segment.replace(/^\D+/, ""), 10) || 0

/**
 * For each part of `spark`: up to `count` other sparks built on it, the same kind of title first, nothing twice.
 * A part nothing else is built on leads to its neighbors: the other tropes, decades (the nearest first), places.
 */
export function onwardOf(spark: Spark, sparks: readonly PoolSpark[], count = 4): Onward[] {
	const own = segmentsOf(spark.id)
	const media = spark.id.split(".")[0]
	const shown = new Set<string>([spark.id])
	const near = (other: PoolSpark) => (other.id.startsWith(`${media}.`) ? 0 : 1)
	return spark.parts.map((part, index) => {
		const family = FAMILY[part.kind]
		const segment = own.length === spark.parts.length ? own[index] : `${family}-${part.key}`
		const sharing = sparks
			.filter((other) => !shown.has(other.id) && segmentsOf(other.id).includes(segment))
			.sort((a, b) => near(a) - near(b) || segmentsOf(a.id).length - segmentsOf(b.id).length)
			.slice(0, count)
		for (const other of sharing) shown.add(other.id)
		if (sharing.length) return { part, sparks: sharing, kin: null }
		// The single sparks of the same family, starting after this one in the pool's order.
		const single = sparks.filter(
			(other) => segmentsOf(other.id).length === 1 && segmentsOf(other.id)[0].startsWith(`${family}-`),
		)
		const at = single.findIndex((other) => segmentsOf(other.id)[0] === segment)
		const turned = [...single.slice(at + 1), ...single.slice(0, Math.max(0, at))].filter(
			(other) => !shown.has(other.id),
		)
		const kin =
			part.kind === "era"
				? [...turned].sort(
						(a, b) =>
							Math.abs(yearOf(segmentsOf(a.id)[0]) - yearOf(segment)) -
								Math.abs(yearOf(segmentsOf(b.id)[0]) - yearOf(segment)) || near(a) - near(b),
					)
				: [...turned].sort((a, b) => near(a) - near(b))
		const picked = kin.slice(0, count)
		for (const other of picked) shown.add(other.id)
		return { part, sparks: picked, kin: picked.length ? KIN[part.kind] : null }
	})
}
