import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { type ProfileShell, seesPart } from "~/domain/profile"
import { seesTropes } from "~/server/profile/tropes-model"
import type { TropesPreview } from "~/server/profile/tropes-preview"
import { WRAP } from "~/ui/my-pages/bits"
import { ProfileTabPage } from "~/ui/profile/ProfileFrame"
import { Body, TILE, count } from "~/ui/profile/parts"
import { useUser } from "~/utils/auth"
import { onFirstInteraction } from "~/utils/first-interaction"
import useLocale from "~/utils/locale"
import {
	type ProfileTropeResource,
	mergeProfileTropeResource,
	profileTropeQueryKey,
	profileTropeRequestParams,
} from "~/utils/profile-trope-resource"
import { TropesPage } from "./TropesPage"

export interface TropesTabProps {
	shell: ProfileShell
	preview: TropesPreview | null
	pending: boolean
}

export function TropesTab({ shell, preview, pending }: TropesTabProps) {
	const [canLoad, setCanLoad] = useState(false)
	const needsContent = pending || !preview?.data.tropes.length
	useEffect(() => {
		// If there's nothing to show yet, fetch immediately. A visible preview can paint before
		// the full filter matrix downloads, while still warming filters for the first interaction.
		if (needsContent) {
			setCanLoad(true)
			return
		}
		let active = true
		let idle = 0
		let timer = 0
		const load = () => {
			if (active) setCanLoad(true)
		}
		const afterLoad = () => {
			if (typeof window.requestIdleCallback === "function")
				idle = window.requestIdleCallback(load, { timeout: 1500 })
			else timer = window.setTimeout(load, 150)
		}
		onFirstInteraction(load)
		if (document.readyState === "complete") afterLoad()
		else window.addEventListener("load", afterLoad, { once: true })
		return () => {
			active = false
			window.removeEventListener("load", afterLoad)
			if (idle) window.cancelIdleCallback(idle)
			window.clearTimeout(timer)
		}
	}, [needsContent])
	const client = useQueryClient()
	const { user } = useUser()
	const { locale } = useLocale()
	const key = profileTropeQueryKey(shell, user?.id ?? null, locale.language)
	type FullData = ProfileTropeResource
	const full = useQuery<FullData>({
		queryKey: key,
		enabled: canLoad && seesTropes(shell) && (pending || !!preview?.total),
		queryFn: async ({ signal }) => {
			const previous = client.getQueryData<FullData>(key)
			const params = profileTropeRequestParams(previous)
			// Signed in, yet a guest's view: the owner with ?as=visitor, who gets the tropes a visitor gets.
			if (user && shell.viewer === "guest") params.set("as", "visitor")
			const response = await fetch(
				`/u/${encodeURIComponent(shell.handle)}/tropes/data${params.size ? `?${params}` : ""}`,
				{ signal, priority: "low" },
			)
			if (!response.ok) throw new Error("Loading the trope filters failed.")
			const result: FullData = await response.json()
			return mergeProfileTropeResource(previous, result)
		},
		refetchInterval: (query) => (query.state.data?.pending ? 1500 : false),
	})
	const tropes = seesTropes(shell) ? (full.data?.tropes ?? preview?.data) : null
	const initial = full.data?.tropes ? undefined : (preview ?? undefined)
	const owner = shell.viewer === "owner"
	const carrying = initial?.carrying ?? tropes?.pool.filter((t) => t.r.length > 0).length ?? 0
	const ready = !!tropes?.tropes.length
	return (
		<ProfileTabPage
			shell={shell}
			// The tab shows scores and the titles that carry them: both parts must be visible.
			part={seesPart(shell, "taste") ? "scores" : "taste"}
			title="Tropes"
			line={
				tropes && ready
					? `${count(initial?.total ?? tropes.tropes.length)} tropes across ${count(carrying)} of ${owner ? "your" : "their"} titles`
					: undefined
			}
		>
			{tropes && ready ? (
				<div className={`${WRAP} pt-6 pb-40 text-white`}>
					<TropesPage
						key={shell.handle}
						shell={shell}
						data={tropes}
						preview={initial}
						descriptionSeed={preview ?? undefined}
						loading={!full.isError}
						retry={() => {
							void full.refetch()
						}}
					/>
				</div>
			) : (
				<Body>
					<p className={`${TILE} px-6 py-14 text-center text-gray-400`}>
						{pending && !full.data?.tropes ? (
							<span role="status">
								{full.isError ? (
									<>
										Tropes could not load.{" "}
										<button
											type="button"
											className="underline"
											onClick={() => {
												void full.refetch()
											}}
										>
											Try again
										</button>
									</>
								) : (
									"Preparing tropes…"
								)}
							</span>
						) : owner ? (
							"Your tropes show up here once you've scored more titles."
						) : (
							`@${shell.handle} hasn't scored enough titles for tropes yet.`
						)}
					</p>
				</Body>
			)}
		</ProfileTabPage>
	)
}
