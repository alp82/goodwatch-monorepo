import { json, redirect, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node"
import { Link, useLoaderData } from "@remix-run/react"
import { useState } from "react"
import { inviteQuestion, inviteMessage, resultShare, swapTitle } from "~/domain/taste-invite"
import { MIN_LIKED, LIKED_FROM } from "~/domain/taste-rules"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { inviteCards, inviteOwner, inviteTitles } from "~/server/profile/taste-invite.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { ScoreKeys } from "~/ui/my-library/scores/ScoreRow"
import { ScoreChip, ShareButton, posterUrl } from "~/ui/profile/parts"
import { useAuthHref } from "~/utils/auth-href"
import { clearInviteScores, keepInviteScores } from "~/utils/invite-progress"
import { buildMeta } from "~/utils/meta"

export { pageHeaders as headers } from "~/utils/headers"
const privateHeaders = { "Cache-Control": "private, no-store" }
export async function loader({ params, request }: LoaderFunctionArgs) {
	const { owner, viewer, handle, settings } = await inviteOwner(request, params.handle ?? "")
	if (viewer && viewer !== owner)
		return redirect(`/u/${handle}#compare`, { headers: privateHeaders })
	const [titles, avatar] = await Promise.all([
		inviteTitles(owner),
		resolveAvatar(owner, handle, settings.avatar, settings.providerPhoto),
	])
	return json(
		{
			handle,
			titles: inviteCards(titles, viewer === owner),
			avatar: avatar.url,
			own: viewer === owner,
		},
		{ headers: privateHeaders },
	)
}

export const meta: MetaFunction<typeof loader> = ({ data }) => {
	if (!data) return [{ name: "robots", content: "noindex, nofollow" }]
	const url = `https://goodwatch.app/u/${data.handle}/taste/invite`
	const title = inviteQuestion
	return buildMeta({
		robots: "noindex, follow",
		pageMeta: {
			title,
			description: inviteMessage(data.handle),
			url,
			image: "",
			alt: title,
		},
	}) as ReturnType<MetaFunction>
}

export default function TasteInvite() {
	const data = useLoaderData<typeof loader>()
	return <Invitation key={data.handle + data.titles.map((t) => t.key).join()} {...data} />
}

function Invitation({
	titles,
	handle,
	avatar,
	own,
}: ReturnType<typeof useLoaderData<typeof loader>>) {
	const auth = useAuthHref()
	const compare = `/u/${handle}#compare`
	const [order, setOrder] = useState(titles.map((_, i) => i))
	const deck = order.map((i) => titles[i])
	const [scores, setScores] = useState<Record<string, number>>({})
	const [preview, setPreview] = useState<{ tier: string; close: number; theirs: number[] } | null>(
		null,
	)
	const [busy, setBusy] = useState(false)
	const [failed, setFailed] = useState(false)
	const [saved, setSaved] = useState(false)
	const [notice, setNotice] = useState("")
	const five = deck.slice(0, 5)
	const count = Object.keys(scores).length
	const reveal = async () => {
		setBusy(true)
		setFailed(false)
		try {
			const response = await fetch("/api/taste-invite/" + handle, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(five.map((t) => ({ key: t.key, score: scores[t.key] }))),
			})
			if (!response.ok) throw new Error()
			const result = await response.json()
			setSaved(
				keepInviteScores(
					compare,
					result.token,
					five.map((t) => ({ mediaType: t.mediaType, id: t.id, score: scores[t.key] })),
				),
			)
			setPreview(result)
			captureProductEvent("taste invite revealed")
			window.scrollTo(0, 0)
		} catch {
			setFailed(true)
		} finally {
			setBusy(false)
		}
	}
	return (
		<div className="min-h-[calc(100dvh-4rem)] bg-[#080808] pb-20 sm:pb-8">
			<div className="mx-auto grid max-w-5xl items-start gap-6 px-4 py-6 text-white sm:py-10 md:grid-cols-[2fr_3fr] md:gap-10">
				<div>
					<div className="rounded-2xl bg-gray-900 p-5 ring-1 ring-white/10 sm:p-7">
						<div className="flex items-center gap-3">
							{avatar ? (
								<img className="size-10 rounded-full object-cover" alt="" src={avatar} />
							) : (
								<span className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-400 font-bold text-gray-950">
									{handle[0].toUpperCase()}
								</span>
							)}
							<b className="break-all">@{handle}</b>
						</div>
						{preview && (
							<p className="mt-4 text-sm font-bold text-green-400">First look · Five titles</p>
						)}
						<PageTitle className="my-4 text-balance text-3xl leading-tight sm:text-4xl">
							{preview ? (
								<>
									{preview.tier === "Taste twins" ? "We’re " : ""}
									<span className="text-green-400">{preview.tier}</span>
								</>
							) : (
								inviteQuestion
							)}
						</PageTitle>
						<div className="flex -space-x-2">
							{five.map((t) => (
								<div
									key={t.key}
									className="aspect-[2/3] w-[21%] overflow-hidden rounded-lg bg-gray-800 ring-2 ring-gray-900"
								>
									{t.poster ? (
										<img
											alt={t.title}
											className="size-full object-cover"
											src={posterUrl(t.poster, "w185") ?? undefined}
										/>
									) : (
										<span className="text-xs">{t.title}</span>
									)}
								</div>
							))}
						</div>
						<p className="mt-4 font-bold text-amber-300">
							{preview
								? `Within one point on ${preview.close} of 5`
								: "Score five titles to find out"}
						</p>
						<p className="mt-1 text-sm text-gray-300">
							{preview
								? "This first look compares just these five scores."
								: own
									? "Send this link to a friend to compare scores."
									: "No account needed for a first look."}
						</p>
					</div>
					{own ? (
						<div className="mt-4">
							<ShareButton handle={handle} path="/taste/invite" label="Copy taste link" />
						</div>
					) : preview ? (
						<div className="mt-5">
							<ShareButton
								handle={handle}
								label="Share result and invite"
								message={resultShare(handle, preview.tier)}
								className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-bold hover:bg-white/20"
							/>
							<Link
								to={auth("sign-up", compare)}
								onClick={() => captureProductEvent("taste invite signup clicked")}
								className="block rounded-xl bg-amber-400 px-3 py-3 text-center font-bold text-gray-950 hover:bg-amber-300"
							>
								{saved ? "Sign up to keep your scores" : "Sign up to compare tastes"}
							</Link>
							<p className="mt-2 text-sm text-gray-300">
								{!saved && `These scores couldn’t be saved for signup. `}See your full match once
								you’ve each scored {MIN_LIKED} titles {LIKED_FROM} or higher.
							</p>
							<Link className="mt-2 inline-block text-sm underline" to={auth("sign-in", compare)}>
								Already a member? Sign in
							</Link>
						</div>
					) : null}
				</div>
				<div>
					<SectionHeading>
						{preview ? "How you compared" : own ? "Your invitation" : "Your scores"}
					</SectionHeading>
					{preview && (
						<p className="mt-1 text-sm text-gray-300">Your five scores next to @{handle}’s.</p>
					)}
					{!own && !preview && (
						<p aria-live="polite" className="mt-1 text-sm text-gray-300">
							{count} of 5 ·{" "}
							{count === 5 ? "Ready to compare." : "Score all five to reveal your first look."}{" "}
							{deck.length === 5 && " There are no other scored titles to swap in yet."}
							<span className="sr-only">{notice}</span>
						</p>
					)}
					{five.map((t, index) => {
						const score = scores[t.key]
						const swap = () => {
							const next = swapTitle(order, index)
							setOrder(next)
							const remaining = { ...scores }
							delete remaining[t.key]
							setScores(remaining)
							setNotice(`${t.title} replaced by ${titles[next[index]].title}.`)
						}
						return (
							<div
								key={t.key}
								className="flex items-center gap-3 border-b border-white/10 py-3 last:border-0"
							>
								{t.poster && (
									<img
										src={posterUrl(t.poster, "w92") ?? undefined}
										alt=""
										className="hidden w-12 rounded-md sm:block"
									/>
								)}
								<div className="min-w-0 flex-1 space-y-2 break-words">
									<div className="flex items-center justify-between gap-2">
										<b>
											{t.title} <span className="font-normal text-gray-400">{t.year}</span>
										</b>
										{(preview || own) && (
											<span className="flex min-w-0 max-w-[48%] shrink-0 items-center gap-2 text-sm">
												<span className="truncate">@{handle}</span>
												<ScoreChip size="sm" score={preview?.theirs[index] ?? t.score!} />
											</span>
										)}
										{!own && !preview && deck.length > 5 && (
											<button
												type="button"
												className="shrink-0 py-1 text-sm text-gray-300 hover:underline"
												disabled={busy}
												onClick={swap}
											>
												{score ? "Swap title" : "Haven’t seen it"}
											</button>
										)}
									</div>
									{preview ? (
										<div className="flex items-center gap-2 text-sm">
											You <ScoreChip size="sm" score={score} />
										</div>
									) : (
										!own && (
											<ScoreKeys
												plain
												disabled={busy}
												label={`Your score for ${t.title}`}
												score={score ?? null}
												gw={null}
												onPick={(n) => setScores({ ...scores, [t.key]: n })}
											/>
										)
									)}
								</div>
							</div>
						)
					})}
					{preview && (
						<button
							className="mt-4 min-h-11 rounded-full bg-white/10 px-4 text-sm font-bold hover:bg-white/20"
							type="button"
							onClick={() => {
								clearInviteScores()
								setPreview(null)
								setScores({})
								setSaved(false)
								setNotice("")
								setOrder(titles.map((_, i) => i))
								window.scrollTo(0, 0)
							}}
						>
							Try again
						</button>
					)}
					{failed && (
						<p role="alert">
							Couldn’t compare these scores. Try again or reload for the latest titles.
						</p>
					)}
					{!preview && !own && count === 5 && (
						<button
							className="mt-4 w-full rounded-xl bg-amber-400 py-3 font-bold text-gray-950 hover:bg-amber-300"
							type="button"
							disabled={busy}
							onClick={reveal}
						>
							Reveal our match
						</button>
					)}
				</div>
			</div>
		</div>
	)
}
