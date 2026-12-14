import { useMutation } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { advanceInvite, inviteFull, refillInvite } from "~/domain/taste-invite"
import { GUEST_RATING_LIMIT } from "~/domain/taste-rules"
import { useScoreMutation } from "~/hooks/useUserDataMutations"
import type { invitePage } from "~/server/profile/taste-invite.server"
import type { Score } from "~/server/scores.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { useUser } from "~/utils/auth"
import { readGuestInteractions, useGuestInteractions } from "~/utils/guest-progress"

type Page = Awaited<ReturnType<typeof invitePage>>
export type Card = Page["titles"][number]
export type Rated = Card & { score: number; yours: number }
const paired = (t: Card): t is Rated => t.yours !== null && t.score !== null
const guestScores = () => readGuestInteractions().filter((i) => i.type === "score")

function deal(page: Page) {
	return {
		deck: page.titles.filter((t) => !paired(t)),
		rated: page.titles.filter(paired),
		next: page.next,
	}
}

async function compare<T>(
	url: string,
	viewer: string | null,
	keys: string[],
	restore?: true,
): Promise<T> {
	const response = await fetch(url, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ viewer, keys, restore }),
	})
	if (!response.ok) throw response
	return response.json()
}

// Onboarding holds guest scores across visits. Re-pair only titles still in the public selection.
async function restore(page: Page, url: string) {
	const stored = new Map(guestScores().map((i) => [i.media_type + "-" + i.tmdb_id, i.score]))
	if (!stored.size) return deal(page)
	const shared = await compare<Omit<Rated, "yours">[]>(url, null, [...stored.keys()], true)
	const rated = shared.map((t) => ({ ...t, yours: stored.get(t.key)! }))
	return { deck: page.titles.filter((t) => !stored.has(t.key)), rated, next: page.next }
}

export function useInvite(page: Page, handle: string, viewer: string | null) {
	const { user } = useUser()
	const member = !!viewer
	const url = "/api/taste-invite/" + encodeURIComponent(handle)
	const mutation = useScoreMutation()
	const { mutateAsync: lookup } = useMutation({
		mutationFn: (keys: string[]) => compare<Record<string, number>>(url, viewer, keys),
	})
	const guest = useGuestInteractions()
	const guestCount = guest.filter((i) => i.type === "score").length
	const stopped = inviteFull(member, guestCount)
	const [session, setSession] = useState(() => deal(page))
	const { rated, deck, next } = session
	const [skipped, setSkipped] = useState(0)
	const [ready, setReady] = useState(member)
	const [saving, setSaving] = useState(false)
	const [error, setError] = useState("")
	const [closed, setClosed] = useState(false)
	const [slot, select] = useState(0)
	const [edit, setEdit] = useState<Rated | null>(null)
	const active = edit ?? deck[slot] ?? deck[0]

	useEffect(() => {
		if (member) return
		let live = true
		restore(page, url)
			.then((initial) => {
				if (live) {
					setSession(initial)
					setReady(true)
				}
			})
			.catch(() => {
				if (live) setClosed(true)
			})
		return () => {
			live = false
		}
	}, [page, url, member])

	function fail(reason: unknown) {
		if (reason instanceof Response && [400, 403, 404].includes(reason.status)) setClosed(true)
		else setError("Couldn’t update your scores. Please try again.")
	}

	const { mutate: loadPage, isPending: loading } = useMutation({
		mutationFn: async (cursor: string) => {
			const response = await fetch(url + "?after=" + encodeURIComponent(cursor), {
				cache: "no-store",
			})
			if (!response.ok) throw response
			const incoming: Page & { viewer: string | null } = await response.json()
			if (incoming.viewer !== viewer) throw new Response(null, { status: 403 })
			return deal(incoming)
		},
		onSuccess: (added, cursor) => {
			setSession((current) => {
				const known = new Set(current.rated.map((t) => t.key))
				return current.next !== cursor
					? current
					: {
							deck: refillInvite(
								current.deck,
								skipped,
								added.deck.filter((t) => !known.has(t.key)),
							),
							rated: [...current.rated, ...added.rated],
							next: added.next,
						}
			})
			setError("")
		},
		onError: fail,
	})
	const busy = saving || loading || !ready
	// Request at most one more batch per turn, even for members who scored an entire page already.
	const [refill, setRefill] = useState(true)
	const low = deck.length - skipped <= 4
	useEffect(() => {
		if (!refill || !low || busy || stopped || !next || closed) return
		setRefill(false)
		loadPage(next)
	}, [refill, low, busy, stopped, next, closed, loadPage])

	async function pick(score: number) {
		if (!active || busy || (!edit && stopped)) return
		if ((user?.id ?? null) !== viewer) {
			setClosed(true)
			return
		}
		setSaving(true)
		setError("")
		try {
			// Check visibility and current membership before submitting the normal rating mutation.
			const scores = await lookup([active.key])
			await mutation.mutateAsync({
				accountId: viewer ?? undefined,
				mediaType: active.mediaType,
				tmdbId: active.id,
				score: score as Score,
				byHand: false,
				celebrate: true,
			})
			const updated = { ...active, yours: score, score: scores[active.key] }
			const pairs = [updated, ...rated.filter((t) => t.key !== active.key)]
			const remaining = edit ? deck : advanceInvite(deck, deck.indexOf(active), false)
			setSession({ deck: remaining, rated: pairs, next })
			if (!edit) setRefill(true)
			select(Math.min(slot, Math.max(0, remaining.length - 1)))
			setEdit(null)
			const properties = { rating_count: pairs.length, action: edit ? "edit" : "score" }
			captureProductEvent("taste invite scored", properties, viewer)
			if (!edit && pairs.length === 5)
				captureProductEvent("taste invite revealed", properties, viewer)
			if (!member && !edit && guestScores().length === GUEST_RATING_LIMIT) {
				captureProductEvent("taste invite limit reached", properties)
				window.scrollTo({ top: 0, behavior: "instant" })
			}
		} catch (e) {
			fail(e)
		} finally {
			setSaving(false)
		}
	}
	function skip() {
		if (busy || deck.length <= 4) return
		setSkipped(Math.min(skipped + 1, deck.length - 4))
		setRefill(true)
		setSession({ ...session, deck: advanceInvite(deck, slot, true) })
	}
	return {
		rated,
		deck,
		next,
		active,
		edit,
		setEdit,
		select,
		skip,
		pick,
		more: low && next ? () => loadPage(next) : null,
		stopped,
		guestCount,
		busy,
		error,
		closed,
	}
}
