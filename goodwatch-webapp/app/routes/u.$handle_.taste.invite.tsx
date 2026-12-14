import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node"
import { useEffect, useRef } from "react"
import { Link, useLoaderData } from "@remix-run/react"
import { inviteQuestion, inviteMessage, inviteMatch, resultShare } from "~/domain/taste-invite"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { inviteOwner, invitePage } from "~/server/profile/taste-invite.server"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { ScoreKeys } from "~/ui/my-library/scores/ScoreRow"
import { ScoreChip, ShareButton, posterUrl } from "~/ui/profile/parts"
import { ProfileAvatar } from "~/ui/profile/ProfileAvatar"
import { InviteMatch, YourTaste } from "~/ui/profile/taste/InviteMatch"
import { useInvite, type Card } from "~/ui/profile/taste/useInvite"
import { SaveButton, SaveWords } from "~/ui/start/taste/SaveTaste"
import "~/ui/start/taste/taste.css"
import { useAuthHref } from "~/utils/auth-href"
import { buildMeta } from "~/utils/meta"

export { pageHeaders as headers } from "~/utils/headers"
export async function loader({ params, request }: LoaderFunctionArgs) {
	const { owner, viewer, handle, settings } = await inviteOwner(request, params.handle ?? "")
	const [page, avatar] = await Promise.all([
		invitePage(owner, viewer),
		resolveAvatar(owner, handle, settings.avatar, settings.providerPhoto),
	])
	return json(
		{ page, avatar, handle, own: viewer === owner, viewer: viewer ?? null },
		{ headers: { "Cache-Control": "private, no-store" } },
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

type Data = ReturnType<typeof useLoaderData<typeof loader>>
const quiet = "min-h-11 text-sm text-gray-300 hover:text-white hover:underline"
function Poster({ title, small = false }: { title: Card; small?: boolean }) {
	const src = posterUrl(title.poster, small ? "w92" : "w342")
	return (
		<span className="block aspect-[2/3] w-full overflow-hidden rounded-lg bg-gray-800">
			{src ? (
				<img
					loading={small ? "lazy" : "eager"}
					alt={title.title}
					src={src}
					className="size-full object-cover"
				/>
			) : (
				<span className="block break-words p-1 text-xs">{title.title}</span>
			)}
		</span>
	)
}

export default function TasteInvite() {
	const data = useLoaderData<typeof loader>()
	const { page, handle, avatar, own, viewer } = data
	return (
		<div className="min-h-[calc(100dvh-4rem)] bg-[#080808] px-4 pt-4 pb-28 text-white sm:pt-10">
			{own ? (
				<div className="mx-auto max-w-xl space-y-5">
					<div className="flex items-center gap-2">
						<ProfileAvatar handle={handle} avatar={avatar} size="sm" />
						<b>@{handle}</b>
					</div>
					<PageTitle className="text-4xl">{inviteQuestion}</PageTitle>
					<p>
						Send this link to a friend. They’ll get a first look after five scores. Each new score
						helps sharpen the comparison.
					</p>
					<ShareButton handle={handle} path="/taste/invite" label="Copy taste link" />
					<SectionHeading>Your invitation</SectionHeading>
					<div className="grid grid-cols-4 gap-3">
						{page.titles.slice(0, 4).map((t) => (
							<div key={t.key} className="space-y-2">
								<Poster title={t} />
								<ScoreChip size="sm" score={t.score} />
							</div>
						))}
					</div>
				</div>
			) : (
				<Invitation
					key={JSON.stringify([handle, viewer, page.titles.map((t) => [t.key, t.yours, t.score])])}
					{...data}
				/>
			)}
		</div>
	)
}

function Invitation({ handle, page, avatar, viewer }: Data) {
	const auth = useAuthHref()
	const {
		rated,
		deck,
		next,
		active,
		edit,
		setEdit,
		select,
		skip,
		pick,
		more,
		stopped,
		guestCount,
		busy,
		error,
		closed,
	} = useInvite(page, handle, viewer)
	const match = inviteMatch(rated)
	const save = !viewer && (stopped || (!deck.length && !next && guestCount > 0))
	const taste = <YourTaste rated={rated} handle={handle} member={!!viewer} />
	const signup = auth("sign-up")
	const clicked = () =>
		captureProductEvent("taste invite signup clicked", { rating_count: guestCount })
	// Disabling the fieldset during a save drops keyboard focus. Return it to the
	// next choice (or the save link), unless the visitor has moved on.
	const controls = useRef<HTMLDivElement>(null)
	const pendingFocus = useRef<Element | null>(null)
	useEffect(() => {
		if (busy || !pendingFocus.current) return
		const origin = pendingFocus.current
		pendingFocus.current = null
		if (document.activeElement !== document.body && document.activeElement !== origin) return
		const target = edit
			? '[data-give="' + edit.yours + '"]'
			: "[data-choice][aria-pressed=true], [data-start-save], [data-more], [data-edit]"
		controls.current?.querySelector<HTMLElement>(target)?.focus()
	}, [busy, edit, active, save])
	if (closed)
		return (
			<p role="alert" className="text-center">
				This invitation has changed or is no longer available.{" "}
				<a className="underline" href={`/u/${handle}/taste/invite`}>
					Reload invitation
				</a>
			</p>
		)
	return (
		<div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-5 lg:grid-cols-[3fr_2fr] lg:gap-10">
			<div className="min-w-0 space-y-4 lg:sticky lg:top-20 lg:col-start-2 lg:row-start-1">
				<InviteMatch count={rated.length} match={match} handle={handle} avatar={avatar} />
				<div className="hidden lg:block">{taste}</div>
				{match && (
					<div className="hidden lg:block">
						<ShareButton
							handle={handle}
							label="Share result and invite"
							message={resultShare(handle, match.tier, rated.length)}
							className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-bold hover:bg-white/20"
						/>
					</div>
				)}
			</div>
			<div
				ref={controls}
				onClickCapture={(event) => {
					pendingFocus.current = event.detail === 0 ? document.activeElement : null
				}}
				className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1"
			>
				{save && !edit ? (
					<div className="flex flex-col items-center gap-4 rounded-2xl bg-gray-900 p-4 text-center ring-1 ring-white/10 sm:gap-5 sm:p-6">
						{rated.length > 0 && (
							<div className="flex max-w-sm -space-x-2">
								{rated.slice(0, 5).map((t) => (
									<div key={t.key} className="w-1/5 rounded-lg ring-2 ring-gray-900">
										<Poster title={t} />
									</div>
								))}
							</div>
						)}
						<SaveWords />
						<p className="max-w-xs text-gray-300">
							Keep all {guestCount} scores, get suggestions based on your taste and keep comparing.
						</p>
						<SaveButton to={signup} onClick={clicked} />
						<Link className={quiet} to={auth("sign-in")}>
							Already a member? <u>Sign in</u>
						</Link>
					</div>
				) : active ? (
					<div className="space-y-4">
						<SectionHeading>{edit ? "Change your score" : "Pick one you’ve seen"}</SectionHeading>
						{edit ? (
							<div className="mx-auto w-1/4">
								<Poster title={edit} />
							</div>
						) : (
							<div className="grid grid-cols-4 gap-3">
								{deck.slice(0, 4).map((t, i) => (
									<button
										type="button"
										disabled={busy}
										key={t.key}
										data-choice
										aria-pressed={t.key === active.key}
										className="rounded-lg opacity-75 hover:opacity-100 aria-pressed:opacity-100 aria-pressed:ring-2 aria-pressed:ring-amber-400 aria-pressed:ring-offset-2 aria-pressed:ring-offset-black"
										onClick={() => select(i)}
									>
										<Poster title={t} />
									</button>
								))}
							</div>
						)}
						<div className="space-y-2 text-center">
							<SectionHeading as="h3" className="break-words">
								{active.title}{" "}
								<span className="text-base font-normal text-gray-400">{active.year}</span>
							</SectionHeading>
							<ScoreKeys
								plain
								label={`Your score for ${active.title}`}
								score={active.yours}
								gw={null}
								onPick={pick}
								disabled={busy}
							/>
							{edit ? (
								<button
									className={quiet}
									type="button"
									disabled={busy}
									onClick={() => setEdit(null)}
								>
									Cancel
								</button>
							) : deck.length > 4 ? (
								<button className={quiet} type="button" disabled={busy} onClick={skip}>
									Haven’t seen it
								</button>
							) : null}
						</div>
					</div>
				) : !next ? (
					<SectionHeading>You’ve scored every title @{handle} has shared.</SectionHeading>
				) : null}
				{more && !stopped && !edit && (
					<button type="button" disabled={busy} className={quiet} data-more onClick={more}>
						Load more titles
					</button>
				)}
				{error && (
					<p role="alert" className="text-amber-300">
						{error}
					</p>
				)}
				<div className="lg:hidden">
					{taste}
					{match && (
						<ShareButton
							handle={handle}
							label="Share result and invite"
							message={resultShare(handle, match.tier, rated.length)}
						/>
					)}
				</div>
				{match && (
					<div className="text-sm">
						{viewer ? (
							<Link className="underline" to={`/u/${handle}#compare`}>
								Compare full taste profiles
							</Link>
						) : (
							!save && (
								<Link className="text-amber-300 underline" to={signup} onClick={clicked}>
									Sign up to keep your scores
								</Link>
							)
						)}
					</div>
				)}
				{rated.length > 0 && (
					<div className="space-y-3">
						<div className="flex items-center justify-between">
							<SectionHeading>Your scores · {rated.length}</SectionHeading>
							<span className="text-sm text-gray-400">Tap to edit</span>
						</div>
						<div className="grid grid-cols-7 gap-2 sm:grid-cols-10">
							{rated.map((t) => (
								<button
									type="button"
									disabled={busy}
									data-edit
									title={t.title}
									aria-label={`Edit ${t.title}, scored ${t.yours}`}
									aria-pressed={edit?.key === t.key}
									className="relative rounded-lg hover:ring-2 aria-pressed:ring-2 aria-pressed:ring-amber-400"
									key={t.key}
									onClick={() => {
										setEdit(t)
										window.scrollTo({ top: 0, behavior: "instant" })
									}}
								>
									<Poster title={t} small />
									<span className="absolute right-0 bottom-0 origin-bottom-right scale-75">
										<ScoreChip size="sm" score={t.yours} />
									</span>
								</button>
							))}
						</div>
					</div>
				)}
			</div>
		</div>
	)
}
