// PROTOTYPE - throwaway. Three layouts of member talk on a show (Severance), its episodes, a share list and activity:
//   apart  - reviews, comments and episode talk as their own title page sections, scoring + review in the rail
//   stream - one conversation: reviews and comments in a single stream, with a scope (show or episode) and a sort
//   quiet  - the page stays as it is; one line says who wrote, and everything opens in a side sheet
import {
	BoltIcon,
	ChatBubbleBottomCenterTextIcon,
	ChatBubbleLeftRightIcon,
	ChevronRightIcon,
	FilmIcon,
	QueueListIcon,
	XMarkIcon,
} from "@heroicons/react/24/outline"
import { type ReactNode, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { SectionHeader } from "~/ui/details/page-ui"
import { SegmentedTabs } from "~/ui/details/SegmentedTabs"
import type { Post } from "./data"
import { Empty, Faces, MemberScore, PostList, TextLink } from "./parts"
import {
	ActivityRows,
	AudienceControl,
	Backdrop,
	EpisodeGate,
	EpisodeRows,
	ListCard,
	PlaceComposer,
	type ProtoData,
	RateAndReview,
	TitleHead,
	peopleLine,
} from "./scenes"
import {
	type Place,
	type Talk,
	commentsFor,
	countOf,
	orderedReviews,
	reviewCount,
	useTalk,
} from "./store"

function Section({
	id,
	icon,
	title,
	subtitle,
	children,
	aside,
}: {
	id: string
	icon: typeof FilmIcon
	title: string
	subtitle?: ReactNode
	children: ReactNode
	aside?: ReactNode
}) {
	return (
		<section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24">
			<SectionHeader anchor={id} icon={icon} title={title} subtitle={subtitle} aside={aside} />
			<div className="mt-5">{children}</div>
		</section>
	)
}

/** A plain caption that marks the scenes from other pages (a share list, the activity feed). */
function ElsewhereLabel({ children }: { children: ReactNode }) {
	return (
		<div className="flex items-center gap-3 pt-4">
			<span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500">
				{children}
			</span>
			<span className="h-px flex-1 bg-white/10" />
		</div>
	)
}

function episodeName(data: ProtoData, n: number) {
	return data.episodes.find((e) => e.number === n)?.name ?? `Episode ${n}`
}

/** One episode's talk: the spoiler gate around composer and comments, or an empty state for the quiet episodes. */
function EpisodeTalk({
	data,
	number,
	first = 3,
}: {
	data: ProtoData
	number: number
	first?: number
}) {
	const talk = useTalk()
	if (number !== data.talkEpisode)
		return (
			<Empty title="No comments on this episode yet">
				Comments live on each episode. This prototype fills only episode {data.talkEpisode}.
			</Empty>
		)
	const posts = commentsFor(talk, "episode")
	return (
		<EpisodeGate data={data}>
			<div className="flex flex-col gap-5">
				<PlaceComposer
					place="episode"
					placeholder={`What did you think of “${episodeName(data, number)}”?`}
				/>
				{posts.length ? (
					<PostList posts={posts} place="episode" total={countOf(talk, "episode")} first={first} />
				) : (
					<Empty title="Nobody has said anything yet">
						You'd be the first to comment on this episode.
					</Empty>
				)}
			</div>
		</EpisodeGate>
	)
}

function ListComments({ first = 3 }: { first?: number }) {
	const talk = useTalk()
	if (talk.audience === "off") return null
	const posts = commentsFor(talk, "list")
	return (
		<div className="flex flex-col gap-5">
			<PlaceComposer place="list" placeholder="Leave a comment on the list" />
			{posts.length ? (
				<PostList posts={posts} place="list" total={countOf(talk, "list")} first={first} />
			) : (
				<p className="text-sm text-gray-400">
					No comments yet. When someone comments, you'll see it here.
				</p>
			)}
		</div>
	)
}

function ActivityBlock({ data }: { data: ProtoData }) {
	const talk = useTalk()
	return (
		<Section
			id="activity"
			icon={BoltIcon}
			title="People you follow"
			subtitle="Reactions on what they do: a small fixed set, no threads."
		>
			{talk.crowd === 0 ? (
				<Empty title="You don't follow anyone yet">
					Reactions show up here once people you follow score, finish shows or make lists.
				</Empty>
			) : (
				<ActivityRows show={data.show.title} />
			)}
		</Section>
	)
}

// ------------------------------------------------------------------------------------------------------------------
// apart: separate sections

export function Apart({ data }: { data: ProtoData }) {
	const talk = useTalk()
	const [open, setOpen] = useState<number | null>(data.talkEpisode)
	const reviews = orderedReviews(talk)
	const comments = commentsFor(talk, "title")
	const focusRating = () =>
		document.getElementById("you")?.scrollIntoView({ behavior: "smooth", block: "center" })
	return (
		<div className="relative isolate">
			<Backdrop path={data.show.backdrop_path} />
			<div className="mx-auto max-w-[88rem] px-4 pb-40 pt-6 lg:px-8">
				<div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_19.5rem] lg:gap-x-16 lg:gap-y-12">
					<div className="lg:col-start-1">
						<TitleHead show={data.show} />
					</div>
					<aside id="you" className="lg:col-start-2 lg:row-span-6 lg:row-start-1">
						<div className="flex flex-col gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 lg:sticky lg:top-24">
							<p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">
								Your score
							</p>
							<RateAndReview show={data.show} tight />
						</div>
					</aside>
					<div className="flex min-w-0 flex-col gap-12 lg:col-start-1">
						<Section
							id="reviews"
							icon={ChatBubbleBottomCenterTextIcon}
							title="Reviews"
							subtitle={
								reviews.length
									? "What members wrote with their score. People you follow first, then the most liked."
									: undefined
							}
						>
							{reviews.length ? (
								<PostList posts={reviews} place="title" total={reviewCount(talk)} first={3} />
							) : (
								<Empty
									title="No reviews yet"
									action={
										<TextLink onClick={focusRating}>Score it and write the first one →</TextLink>
									}
								>
									A review is the few words you add to your score. It shows here and on your
									profile.
								</Empty>
							)}
						</Section>
						<Section
							id="comments"
							icon={ChatBubbleLeftRightIcon}
							title="Comments"
							subtitle="About the whole show. Spoilers stay covered until you've seen it."
						>
							<div className="flex flex-col gap-6">
								<PlaceComposer
									place="title"
									placeholder={`Say something about ${data.show.title}`}
									showCases
								/>
								{comments.length ? (
									<PostList
										posts={comments}
										place="title"
										total={countOf(talk, "title")}
										first={4}
									/>
								) : (
									<p className="text-sm text-gray-400">No comments yet. Start it off.</p>
								)}
							</div>
						</Section>
						<Section
							id="episodes"
							icon={FilmIcon}
							title={`Season ${data.season}`}
							subtitle="Every episode has its own comments."
						>
							<EpisodeRows
								data={data}
								openNumber={open}
								onOpen={(n) => setOpen((o) => (o === n ? null : n))}
							/>
							{open != null && (
								<div className="ct-in mt-6">
									<p className="mb-4 text-sm text-gray-400">
										<span className="font-semibold text-white">
											Episode {open}: {episodeName(data, open)}
										</span>{" "}
										· comments
									</p>
									<EpisodeTalk data={data} number={open} />
								</div>
							)}
						</Section>
						<ElsewhereLabel>On your share list page</ElsewhereLabel>
						<Section
							id="list"
							icon={QueueListIcon}
							title="Comments on your list"
							subtitle="You choose who can comment on your lists and reviews."
						>
							<div className="flex flex-col gap-6">
								<AudienceControl />
								<div className="grid gap-6 md:grid-cols-[15rem_minmax(0,1fr)]">
									<ListCard items={data.list} />
									<ListComments />
								</div>
							</div>
						</Section>
						<ElsewhereLabel>In your Following feed</ElsewhereLabel>
						<ActivityBlock data={data} />
					</div>
				</div>
			</div>
		</div>
	)
}

// ------------------------------------------------------------------------------------------------------------------
// stream: one conversation

type Sort = "best" | "newest" | "following"
const likes = (p: Post) => Object.values(p.reactions).reduce((n, l) => n + (l?.length ?? 0), 0)

function streamPosts(talk: Talk, sort: Sort): Post[] {
	const mine = [...(talk.reviewPost ? [talk.reviewPost] : []), ...talk.mine.title]
	const others = [...talk.base.reviews, ...talk.base.comments]
	if (sort === "following") return [...mine, ...others.filter((p) => p.author.following)]
	if (sort === "newest") {
		const out: Post[] = []
		const r = talk.base.reviews
		const c = talk.base.comments
		for (let i = 0; i < Math.max(r.length, c.length); i++) {
			if (c[i]) out.push(c[i])
			if (r[i]) out.push(r[i])
		}
		return [...mine, ...out]
	}
	return [
		...mine,
		...others.sort(
			(a, b) =>
				Number(!!b.author.following) - Number(!!a.author.following) ||
				likes(b) - likes(a) ||
				Number(b.score != null) - Number(a.score != null),
		),
	]
}

export function Stream({ data }: { data: ProtoData }) {
	const talk = useTalk()
	const [scope, setScope] = useState<"show" | "episodes">("show")
	const [episode, setEpisode] = useState(data.talkEpisode)
	const [mode, setMode] = useState<"comment" | "review">("comment")
	const [sort, setSort] = useState<Sort>("best")
	const posts = streamPosts(talk, sort)
	const total = reviewCount(talk) + countOf(talk, "title")
	const followingCount = posts.filter((p) => p.author.following).length
	return (
		<div className="relative isolate">
			<Backdrop path={data.show.backdrop_path} />
			<div className="mx-auto max-w-3xl px-4 pb-40 pt-6">
				<TitleHead show={data.show} />
				<div className="mt-10 flex flex-col gap-12">
					<Section
						id="talk"
						icon={ChatBubbleLeftRightIcon}
						title="Talk"
						subtitle={
							total
								? `${total === 1 ? "One member has" : `${total} reviews and comments from members`} so far. A review is a comment with a score.`
								: "Reviews and comments, together."
						}
					>
						<SegmentedTabs
							label="What to talk about"
							value={scope}
							onChange={(k) => setScope(k as "show" | "episodes")}
							tabs={[
								{ key: "show", label: "The show" },
								{
									key: "episodes",
									label: `Season ${data.season} episodes`,
									count: countOf(talk, "episode") || undefined,
								},
							]}
						/>
						{scope === "show" ? (
							<div className="mt-5 flex flex-col gap-5">
								<div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
									<div className="mb-3 flex items-center gap-1 text-sm">
										{(["comment", "review"] as const).map((m) => (
											<button
												key={m}
												type="button"
												onClick={() => setMode(m)}
												className={`h-8 cursor-pointer rounded-lg px-3 font-semibold transition-colors ${mode === m ? "bg-white/[0.12] text-white" : "text-gray-400 hover:text-white"}`}
											>
												{m === "comment"
													? "Comment"
													: talk.myReview
														? "Your review"
														: "Review with your score"}
											</button>
										))}
									</div>
									{mode === "comment" ? (
										<PlaceComposer
											place="title"
											placeholder={`Say something about ${data.show.title}`}
											showCases
										/>
									) : (
										<RateAndReview show={data.show} tight onDone={() => setSort("newest")} />
									)}
								</div>
								{posts.length > 0 && (
									<div className="flex items-center justify-between gap-3">
										<span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-500">
											Sorted by
										</span>
										<SegmentedTabs
											label="Sort"
											value={sort}
											onChange={(k) => setSort(k as Sort)}
											tabs={[
												{ key: "best", label: "Best" },
												{ key: "newest", label: "Newest" },
												{
													key: "following",
													label: "Following",
													count: followingCount || undefined,
												},
											]}
										/>
									</div>
								)}
								{posts.length ? (
									<PostList
										key={sort}
										posts={posts}
										place="title"
										total={sort === "following" ? posts.length : total}
										first={5}
										gap="gap-7"
									/>
								) : sort === "following" ? (
									<Empty title="Nobody you follow has talked about it yet" />
								) : (
									<Empty title={`Nobody has talked about ${data.show.title} yet`}>
										Leave the first comment, or score it and say why. Reviews show on your profile
										too.
									</Empty>
								)}
							</div>
						) : (
							<div className="mt-5 flex flex-col gap-5">
								<div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none]">
									<div className="flex w-max gap-1.5">
										{data.episodes.map((ep) => {
											const has = ep.number === data.talkEpisode && countOf(talk, "episode") > 0
											return (
												<button
													key={ep.number}
													type="button"
													onClick={() => setEpisode(ep.number)}
													title={ep.name}
													className={`relative h-10 w-10 cursor-pointer rounded-lg text-sm font-bold tabular-nums ring-1 transition-colors ${episode === ep.number ? "bg-white text-gray-950 ring-white" : "bg-white/[0.05] text-gray-300 ring-white/10 hover:bg-white/10"}`}
												>
													{ep.number}
													{has && (
														<span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400" />
													)}
												</button>
											)
										})}
									</div>
								</div>
								<p className="text-sm text-gray-400">
									<span className="font-semibold text-white">
										Episode {episode}: {episodeName(data, episode)}
									</span>
								</p>
								<EpisodeTalk data={data} number={episode} first={5} />
							</div>
						)}
					</Section>
					<ElsewhereLabel>On your share list page</ElsewhereLabel>
					<Section id="list" icon={QueueListIcon} title="Comments on your list" aside={undefined}>
						<div className="flex flex-col gap-6">
							<div className="grid gap-4 sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-start">
								<ListCard items={data.list} />
								<AudienceControl />
							</div>
							<ListComments first={4} />
						</div>
					</Section>
					<ElsewhereLabel>In your Following feed</ElsewhereLabel>
					<ActivityBlock data={data} />
				</div>
			</div>
		</div>
	)
}

// ------------------------------------------------------------------------------------------------------------------
// quiet: one line on the page, talk in a sheet

type SheetPlace = Place
function Sheet({ data }: { data: ProtoData }) {
	const talk = useTalk()
	const s = talk.sheet
	const [episode, setEpisode] = useState(data.talkEpisode)
	const [last, setLast] = useState(s)
	useEffect(() => {
		if (s) setLast(s)
		if (s?.episode) setEpisode(s.episode)
	}, [s])
	useEffect(() => {
		if (!s) return
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && talk.setSheet(null)
		window.addEventListener("keydown", onKey)
		document.documentElement.style.overflow = "hidden"
		return () => {
			window.removeEventListener("keydown", onKey)
			document.documentElement.style.overflow = ""
		}
	}, [s, talk])
	const shown = s ?? last
	const place: SheetPlace = shown?.place ?? "title"
	const reviews = orderedReviews(talk)
	const comments = commentsFor(talk, "title")
	const title =
		place === "title"
			? data.show.title
			: place === "episode"
				? `Episode ${episode}: ${episodeName(data, episode)}`
				: "Comments on your list"
	// Portalled to <body>: the page's own stacking contexts would keep it under the site header and the phone dock.
	const [host, setHost] = useState<HTMLElement | null>(null)
	useEffect(() => setHost(document.body), [])
	if (!host) return null
	return createPortal(
		<div
			className={`fixed inset-0 z-[1100] transition-[visibility] duration-300 ${s ? "visible" : "pointer-events-none invisible"}`}
			aria-hidden={!s}
		>
			<button
				type="button"
				aria-label="Close"
				tabIndex={-1}
				onClick={() => talk.setSheet(null)}
				className={`absolute inset-0 bg-black/60 transition-opacity duration-300 ${s ? "opacity-100" : "opacity-0"}`}
			/>
			<dialog
				open
				aria-label={title}
				className={`absolute inset-x-0 top-auto bottom-0 m-0 flex h-auto max-h-[88dvh] w-full max-w-none flex-col text-white sm:top-0 sm:h-full rounded-t-3xl bg-gray-950 shadow-[0_-12px_48px_rgb(0_0_0/0.6)] ring-1 ring-white/10 transition-[translate,visibility] duration-300 ease-out will-change-transform sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[30rem] sm:rounded-none sm:rounded-l-2xl ${s ? "visible translate-x-0 translate-y-0" : "invisible translate-y-full sm:translate-x-full sm:translate-y-0"}`}
			>
				<div className="mx-auto mt-2 h-1 w-10 rounded-full bg-white/20 sm:hidden" />
				<div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-3">
					<p className="min-w-0 flex-1 truncate font-display text-lg font-semibold text-white">
						{title}
					</p>
					<button
						type="button"
						onClick={() => talk.setSheet(null)}
						aria-label="Close"
						className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white"
					>
						<XMarkIcon className="h-5 w-5" />
					</button>
				</div>
				<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-10 pt-4">
					{place === "title" && (
						<div className="flex flex-col gap-5">
							<SegmentedTabs
								label="Reviews or comments"
								value={shown?.tab ?? "reviews"}
								onChange={(k) =>
									talk.setSheet({ place: "title", tab: k as "reviews" | "comments" })
								}
								tabs={[
									{ key: "reviews", label: "Reviews", count: reviewCount(talk) || undefined },
									{
										key: "comments",
										label: "Comments",
										count: countOf(talk, "title") || undefined,
									},
								]}
							/>
							{shown?.tab === "comments" ? (
								<>
									<PlaceComposer
										place="title"
										placeholder={`Say something about ${data.show.title}`}
										showCases
									/>
									{comments.length ? (
										<PostList
											posts={comments}
											place="title"
											total={countOf(talk, "title")}
											first={6}
										/>
									) : (
										<p className="text-sm text-gray-400">No comments yet. Start it off.</p>
									)}
								</>
							) : (
								<>
									<div className="rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
										<p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">
											{talk.myReview ? "Your score and review" : "Your score"}
										</p>
										<RateAndReview show={data.show} tight />
									</div>
									{reviews.length ? (
										<PostList posts={reviews} place="title" total={reviewCount(talk)} first={6} />
									) : (
										<Empty title="No reviews yet">
											Score it above and add a sentence. It shows here and on your profile.
										</Empty>
									)}
								</>
							)}
						</div>
					)}
					{place === "episode" && (
						<div className="flex flex-col gap-4">
							<div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
								{data.episodes.map((ep) => (
									<button
										key={ep.number}
										type="button"
										onClick={() => setEpisode(ep.number)}
										title={ep.name}
										className={`h-9 w-9 shrink-0 cursor-pointer rounded-lg text-sm font-bold tabular-nums ring-1 transition-colors ${episode === ep.number ? "bg-white text-gray-950 ring-white" : "bg-white/[0.05] text-gray-300 ring-white/10 hover:bg-white/10"}`}
									>
										{ep.number}
									</button>
								))}
							</div>
							<EpisodeTalk data={data} number={episode} first={6} />
						</div>
					)}
					{place === "list" && (
						<div className="flex flex-col gap-5">
							<AudienceControl />
							<ListComments first={6} />
						</div>
					)}
				</div>
			</dialog>
		</div>,
		host,
	)
}

function TalkLine({ onOpen }: { onOpen: (tab: "reviews" | "comments") => void }) {
	const talk = useTalk()
	const reviews = orderedReviews(talk)
	const r = reviewCount(talk)
	const c = countOf(talk, "title")
	if (!r && !c)
		return (
			<p className="mt-4 text-sm text-gray-400">
				Nobody has written about it yet.{" "}
				<button
					type="button"
					onClick={() => onOpen("reviews")}
					className="cursor-pointer font-semibold text-amber-300 hover:text-amber-200"
				>
					Be the first
				</button>
			</p>
		)
	const people = [
		...reviews.map((p) => p.author),
		...commentsFor(talk, "title").map((p) => p.author),
	].filter((m, i, all) => all.findIndex((x) => x.handle === m.handle) === i)
	return (
		<button
			type="button"
			onClick={() => onOpen(r ? "reviews" : "comments")}
			className="group mt-4 flex max-w-full cursor-pointer items-center gap-2.5 rounded-2xl bg-white/[0.05] py-1.5 pl-1.5 pr-3 text-left text-sm ring-1 ring-white/10 transition-colors hover:bg-white/10 sm:rounded-full"
		>
			<Faces members={people} />
			<span className="min-w-0 text-gray-300 sm:truncate">
				<span className="font-semibold text-white">{peopleLine(people, talk.crowd) || "You"}</span>
				<br className="sm:hidden" />
				<span className="max-sm:hidden"> · </span>
				{[
					r ? `${r} ${r === 1 ? "review" : "reviews"}` : null,
					c ? `${c} ${c === 1 ? "comment" : "comments"}` : null,
				]
					.filter(Boolean)
					.join(", ")}
			</span>
			<ChevronRightIcon className="h-4 w-4 shrink-0 text-gray-500 transition-transform group-hover:translate-x-0.5" />
		</button>
	)
}

export function Quiet({ data }: { data: ProtoData }) {
	const talk = useTalk()
	const reviews = orderedReviews(talk)
	const top = reviews.find((p) => p.author.handle !== "you" && !p.spoiler) ?? reviews[0]
	const openTitle = (tab: "reviews" | "comments") => talk.setSheet({ place: "title", tab })
	const listCount = countOf(talk, "list")
	return (
		<div className="relative isolate">
			<Backdrop path={data.show.backdrop_path} />
			<div className="mx-auto max-w-[88rem] px-4 pb-40 pt-6 lg:px-8">
				<div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_19.5rem] lg:gap-x-16 lg:gap-y-12">
					<div className="lg:col-start-1">
						<TitleHead show={data.show}>
							<TalkLine onOpen={openTitle} />
						</TitleHead>
					</div>
					<aside className="lg:col-start-2 lg:row-span-5 lg:row-start-1">
						<div className="flex flex-col gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10 lg:sticky lg:top-24">
							<p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400">
								Your score
							</p>
							<RateAndReview show={data.show} tight />
						</div>
					</aside>
					<div className="flex min-w-0 flex-col gap-12 lg:col-start-1">
						{top && (
							<figure className="ct-in">
								<blockquote className="font-display text-xl font-semibold leading-snug text-gray-100 sm:text-2xl">
									“{top.text}”
								</blockquote>
								<figcaption className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-400">
									<span>
										<span className="font-semibold text-white">
											{top.author.handle === "you" ? "You" : top.author.handle}
										</span>
										{reviews.length > 1 ? ", most liked review" : ""}
									</span>
									{top.score != null && <MemberScore score={top.score} small />}
									{reviews.length > 1 && (
										<TextLink onClick={() => openTitle("reviews")}>
											All {reviewCount(talk)} reviews →
										</TextLink>
									)}
								</figcaption>
							</figure>
						)}
						<Section
							id="episodes"
							icon={FilmIcon}
							title={`Season ${data.season}`}
							subtitle="Open an episode to read its comments."
						>
							<EpisodeRows
								data={data}
								onOpen={(n) => talk.setSheet({ place: "episode", tab: "comments", episode: n })}
							/>
						</Section>
						<ElsewhereLabel>On your share list page</ElsewhereLabel>
						<Section id="list" icon={QueueListIcon} title="Your share list">
							<div className="grid gap-6 sm:grid-cols-[17rem_minmax(0,1fr)] sm:items-start">
								<ListCard items={data.list} />
								<div className="flex flex-col items-start gap-4">
									{talk.audience !== "off" && commentsFor(talk, "list")[0] && (
										<figure className="ct-in max-w-md">
											<blockquote className="text-[15px] leading-relaxed text-gray-200">
												“{commentsFor(talk, "list")[0].text}”
											</blockquote>
											<figcaption className="mt-1 text-sm text-gray-400">
												<span className="font-semibold text-white">
													{commentsFor(talk, "list")[0].author.handle === "you"
														? "You"
														: commentsFor(talk, "list")[0].author.handle}
												</span>{" "}
												· newest comment
											</figcaption>
										</figure>
									)}
									{talk.audience === "off" ? (
										<p className="text-sm text-gray-400">Comments are off for your lists.</p>
									) : listCount ? (
										<button
											type="button"
											onClick={() => talk.setSheet({ place: "list", tab: "comments" })}
											className="group flex cursor-pointer items-center gap-2.5 rounded-full bg-white/[0.05] py-1.5 pl-1.5 pr-3 text-sm ring-1 ring-white/10 hover:bg-white/10"
										>
											<Faces members={commentsFor(talk, "list").map((p) => p.author)} />
											<span className="text-gray-300">
												<span className="font-semibold text-white">{listCount}</span>{" "}
												{listCount === 1 ? "comment" : "comments"}
											</span>
											<ChevronRightIcon className="h-4 w-4 text-gray-500 transition-transform group-hover:translate-x-0.5" />
										</button>
									) : (
										<p className="text-sm text-gray-400">No comments yet.</p>
									)}
									<TextLink onClick={() => talk.setSheet({ place: "list", tab: "comments" })}>
										Who can comment →
									</TextLink>
								</div>
							</div>
						</Section>
						<ElsewhereLabel>In your Following feed</ElsewhereLabel>
						<ActivityBlock data={data} />
					</div>
				</div>
			</div>
			<Sheet data={data} />
		</div>
	)
}
