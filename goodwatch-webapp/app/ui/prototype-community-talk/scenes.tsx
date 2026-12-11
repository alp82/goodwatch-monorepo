// PROTOTYPE - throwaway. Scenes the community talk layouts arrange: the title header, scoring with an optional
// review, Season 2's episode rows, the episode spoiler gate, a share list card, activity with reactions, and the
// owner's comment control.
import { ChatBubbleLeftIcon, CheckIcon, ChevronRightIcon } from "@heroicons/react/24/outline"
import { useState } from "react"
import type { Score } from "~/server/scores.server"
import type { TitleDisplay } from "~/server/title-cards.server"
import { TmdbImage } from "~/ui/TmdbImage"
import { ScoreTile } from "~/ui/details/episode-grid/ScoreTile"
import ScoreRing from "~/ui/details/hero/ScoreRing"
import { CAPTION, LIST, ROW } from "~/ui/details/page-ui"
import { PageTitle } from "~/ui/heading"
import { Segmented } from "~/ui/selection/Segmented"
import { designByKey } from "~/ui/share-card/designs"
import type { CardTitle } from "~/ui/share-card/model"
import { ScaledCard } from "~/ui/share-card/ScaledCard"
import { ScoreChoices } from "~/ui/scoring/ScoreChoices"
import { scoreLabels } from "~/utils/ratings"
import { LIST_TITLE, type Member, type Post, YOU, activityFor } from "./data"
import { Avatar, Composer, Handle, MemberScore, Notice, Reactions } from "./parts"
import { type Audience, MIN_WORDS, check, countOf, useTalk } from "./store"

export interface EpisodeLite {
	number: number
	name: string
	score: number | null
}
export interface ProtoData {
	show: TitleDisplay
	list: CardTitle[]
	season: number
	episodes: EpisodeLite[]
	/** The episode with the discussion. */
	talkEpisode: number
}

export function Backdrop({ path }: { path: string | null }) {
	if (!path) return null
	return (
		<div
			aria-hidden
			className="pointer-events-none fixed inset-0 -z-10"
			style={{
				backgroundImage: `url(https://image.tmdb.org/t/p/w780${path})`,
				backgroundSize: "cover",
				backgroundPosition: "center",
				filter: "blur(64px) brightness(0.15)",
			}}
		/>
	)
}

/** The title page's head, shortened: poster, name, year and the GoodWatch score ring. */
export function TitleHead({ show, children }: { show: TitleDisplay; children?: React.ReactNode }) {
	return (
		<header className="flex items-end gap-4 sm:gap-6">
			<TmdbImage
				kind="poster"
				path={show.poster_path}
				width={128}
				ratio={1.5}
				alt=""
				className="w-24 shrink-0 rounded-lg shadow-xl shadow-black/50 ring-1 ring-white/10 sm:w-32"
			/>
			<div className="min-w-0 flex-1 pb-1">
				<p className="text-sm text-gray-400">Show · {show.release_year}</p>
				<PageTitle className="mt-0.5 text-[34px] leading-[1.1] text-white sm:text-5xl">
					{show.title}
				</PageTitle>
				<div className="mt-3">
					<ScoreRing media={{ details: show }} size={52} />
				</div>
				{children}
			</div>
		</header>
	)
}

/**
 * Scoring with the review right after it: pick a score (the site's score keys), then an optional few words. The
 * words go through the same check as comments. Saving puts the review on the title page and your profile.
 */
export function RateAndReview({
	show,
	tight = false,
	onDone,
}: {
	show: TitleDisplay
	tight?: boolean
	onDone?: () => void
}) {
	const talk = useTalk()
	const [score, setScore] = useState<Score | null>((talk.myReview?.score as Score) ?? null)
	const [hot, setHot] = useState<number | null>(null)
	const [text, setText] = useState(talk.myReview?.text ?? "")
	const [spoiler, setSpoiler] = useState(talk.myReview?.spoiler ?? false)
	const [note, setNote] = useState<"refused-link" | "refused-abuse" | "covered" | "saved" | null>(
		null,
	)
	const words = text.trim().split(/\s+/).filter(Boolean).length
	const save = () => {
		if (!score) return
		if (!text.trim()) {
			talk.setMyReview({ score, text: "", spoiler: false })
			setNote("saved")
			onDone?.()
			return
		}
		const v = check(text)
		if (v.kind === "link") return setNote("refused-link")
		if (v.kind === "abuse") return setNote("refused-abuse")
		talk.setMyReview({ score, text: text.trim(), spoiler: spoiler || v.kind === "spoiler" })
		setNote(v.kind === "spoiler" && !spoiler ? "covered" : "saved")
		onDone?.()
	}
	return (
		<div className="flex flex-col gap-3">
			<div className="@container">
				<ScoreChoices
					value={score}
					hot={hot}
					renderChoice={(choice) => (
						<button
							key={choice.id}
							type="button"
							aria-label={choice.label}
							aria-pressed={choice.selected}
							onClick={() => {
								setScore(choice.score)
								setNote(null)
							}}
							onMouseEnter={() => setHot(choice.level)}
							onMouseLeave={() => setHot(null)}
							style={choice.style}
							className={`${choice.selected ? "" : "hover:bg-(--score-hover)!"} flex min-w-0 cursor-pointer items-center justify-center gap-1.5 font-extrabold text-white transition-[background-color,opacity] duration-150 ${choice.kind === "level" ? `${tight ? "h-11 text-[10px] tracking-tight" : "h-14 text-[11px] @lg:h-16 @lg:text-sm"} rounded-xl` : `${tight ? "h-9 text-xs" : "h-11 text-xs @lg:h-12 @lg:text-sm"} rounded-md tabular-nums`}`}
						>
							{choice.children}
						</button>
					)}
				/>
			</div>
			<div
				className={`grid transition-[grid-template-rows,opacity] duration-300 ${score ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
			>
				<div className="min-h-0 overflow-hidden">
					<div className="flex flex-col gap-2 pt-1">
						<p className="text-sm text-gray-300">
							{score ? (
								<>
									<span className="font-semibold text-white">{scoreLabels[score]}.</span> Want to
									say why?{" "}
									<span className="text-gray-500">
										Optional. It shows on {show.title} and your profile.
									</span>
								</>
							) : (
								" "
							)}
						</p>
						<div className="rounded-xl bg-gray-900/70 ring-1 ring-white/15 transition-shadow focus-within:ring-2 focus-within:ring-amber-400">
							<textarea
								value={text}
								onChange={(e) => {
									setText(e.target.value)
									setNote(null)
								}}
								rows={tight ? 2 : 3}
								placeholder="A sentence or two about it"
								className="block w-full resize-none bg-transparent px-3 pt-2.5 text-[15px] text-white placeholder:text-gray-500 focus:outline-none"
							/>
							<div className="flex items-center justify-between gap-2 px-2 pb-2">
								<label className="flex cursor-pointer items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-gray-400 hover:bg-white/5 hover:text-gray-200">
									<input
										type="checkbox"
										className="accent-amber-400"
										checked={spoiler}
										onChange={(e) => setSpoiler(e.target.checked)}
									/>
									Spoiler
								</label>
								<span className="flex items-center gap-2">
									{words > 0 && words < MIN_WORDS && (
										<span className="text-xs text-gray-500">{MIN_WORDS - words} more words</span>
									)}
									<button
										type="button"
										onClick={save}
										disabled={!score || (words > 0 && words < MIN_WORDS)}
										className="h-9 cursor-pointer rounded-full bg-amber-400 px-4 text-sm font-bold text-gray-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
									>
										{text.trim() ? "Save score and review" : "Save score"}
									</button>
								</span>
							</div>
						</div>
					</div>
				</div>
			</div>
			{note === "refused-link" && (
				<Notice tone="red">
					Not saved: links can't go in a review. Take the link out and save again.
				</Notice>
			)}
			{note === "refused-abuse" && (
				<Notice tone="red">
					Not saved: this reads like a dig at a person. Say what you think of the show instead.
				</Notice>
			)}
			{note === "covered" && (
				<Notice tone="sky">
					Saved. Your review sits under a spoiler cover for people who haven't seen it, because it
					seems to tell what happens.
				</Notice>
			)}
			{note === "saved" && (
				<Notice tone="emerald">
					<span className="inline-flex items-center gap-1.5">
						<CheckIcon className="h-4 w-4" />
						{talk.myReview?.text
							? `Saved. Your review is on ${show.title} and on your profile.`
							: "Score saved."}
					</span>
				</Notice>
			)}
		</div>
	)
}

/** Season 2's episodes as rows, each with its comment count; the talk episode opens. */
export function EpisodeRows({
	data,
	onOpen,
	openNumber,
}: {
	data: ProtoData
	onOpen: (n: number) => void
	openNumber?: number | null
}) {
	const talk = useTalk()
	const talkCount = countOf(talk, "episode")
	const countFor = (n: number) =>
		n === data.talkEpisode
			? talkCount
			: talk.crowd >= 30
				? ([6, 9, 4, 0, 11, 3, 2, 7, 5, 14][n - 1] ?? 0)
				: talk.crowd >= 3 && n === data.talkEpisode - 1
					? 1
					: 0
	return (
		<ul className={LIST}>
			{data.episodes.map((ep) => {
				const n = countFor(ep.number)
				const open = openNumber === ep.number
				return (
					<li key={ep.number}>
						<button
							type="button"
							onClick={() => onOpen(ep.number)}
							className={`${ROW} h-12 ${open ? "bg-white/[0.07]" : ""}`}
						>
							<span className="w-7 shrink-0 text-right text-sm font-semibold tabular-nums text-gray-500">
								{ep.number}
							</span>
							<span className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-100">
								{ep.name}
							</span>
							{n > 0 && (
								<span
									className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums text-gray-400"
									title={`${n} comments`}
								>
									<ChatBubbleLeftIcon className="h-4 w-4" />
									{n}
								</span>
							)}
							<ScoreTile score={ep.score} />
							<ChevronRightIcon
								className={`h-4 w-4 shrink-0 text-gray-500 transition-transform duration-200 ${open ? "rotate-90" : "group-hover:translate-x-0.5"}`}
							/>
						</button>
					</li>
				)
			})}
		</ul>
	)
}

/** Episode talk stays behind this gate until you've marked the episode watched (or you open it anyway). */
export function EpisodeGate({ data, children }: { data: ProtoData; children: React.ReactNode }) {
	const talk = useTalk()
	const [peek, setPeek] = useState(false)
	const ep = data.episodes.find((e) => e.number === data.talkEpisode)
	const n = countOf(talk, "episode")
	if (talk.episodeWatched || peek || n === 0) return <>{children}</>
	return (
		<div className="ct-in relative overflow-hidden rounded-2xl ring-1 ring-white/10">
			<div aria-hidden className="pointer-events-none select-none p-4 opacity-60 blur-[7px]">
				{children}
			</div>
			<div className="absolute inset-0 flex items-center justify-center bg-gray-950/40 p-4">
				<div className="max-w-sm rounded-2xl bg-gray-950/90 p-5 text-center shadow-[0_25px_50px_-12px_rgb(0_0_0/0.6)] ring-1 ring-white/10 backdrop-blur">
					<p className="font-display text-lg font-semibold text-white">Seen “{ep?.name}”?</p>
					<p className="mt-1 text-sm text-gray-400">
						{n === 1 ? "One member talks" : `${n} members talk`} about what happens in it. It stays
						covered until you mark it watched.
					</p>
					<div className="mt-4 flex flex-wrap justify-center gap-2">
						<button
							type="button"
							onClick={() => talk.setEpisodeWatched(true)}
							className="h-10 cursor-pointer rounded-full bg-amber-400 px-5 text-sm font-bold text-gray-950 hover:bg-amber-300"
						>
							I've watched it
						</button>
						<button
							type="button"
							onClick={() => setPeek(true)}
							className="h-10 cursor-pointer rounded-full bg-white/10 px-4 text-sm font-bold text-gray-100 hover:bg-white/20"
						>
							Show anyway
						</button>
					</div>
				</div>
			</div>
		</div>
	)
}

export function ListCard({ items }: { items: CardTitle[] }) {
	const design = designByKey(undefined)
	return (
		<div className="h-72 rounded-2xl bg-gray-900/60 p-3 ring-1 ring-white/5 sm:h-80">
			<div className="pointer-events-none h-full">
				<span className="sr-only">The share list card: {LIST_TITLE}</span>
				<ScaledCard
					design={design}
					card={{ title: LIST_TITLE, items, name: "by you", theme: "ember", date: "Dec 2026" }}
					fill
					className="rounded-lg shadow-xl shadow-black/50"
				/>
			</div>
		</div>
	)
}

const AUDIENCE_LINE: Record<Audience, string> = {
	everyone: "Any signed-in member can comment.",
	following: "Only people you follow can comment. Everyone else can still react.",
	off: "Comments are off. Existing ones are hidden, not deleted, and come back if you turn them on.",
}

/** Who may comment on your share lists and reviews: off, people you follow, everyone. */
export function AudienceControl({ dense = false }: { dense?: boolean }) {
	const talk = useTalk()
	return (
		<div className={dense ? "" : "rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10"}>
			<p className={CAPTION}>Comments on your lists and reviews</p>
			<Segmented
				label="Who can comment"
				size="sm"
				className="mt-2 w-fit"
				value={talk.audience}
				onChange={talk.setAudience}
				options={[
					{ key: "everyone", label: "Everyone" },
					{ key: "following", label: "People I follow" },
					{ key: "off", label: "Off" },
				]}
			/>
			<p className="mt-2 text-sm text-gray-400">{AUDIENCE_LINE[talk.audience]}</p>
		</div>
	)
}

/** Composer for a place, or the line that says why there isn't one. */
export function PlaceComposer({
	place,
	placeholder,
	showCases = false,
}: {
	place: "title" | "episode" | "list"
	placeholder: string
	showCases?: boolean
}) {
	const talk = useTalk()
	if (place === "list" && talk.audience === "off") return null
	return (
		<Composer
			placeholder={placeholder}
			showCases={showCases}
			onPost={(text, spoiler, held) => talk.add(place, text, spoiler, held)}
		/>
	)
}

function activityLine(item: ReturnType<typeof activityFor>[number], show: string) {
	if (item.kind === "rated")
		return (
			<>
				scored <span className="font-semibold text-white">{show}</span>{" "}
				<MemberScore score={item.score ?? 9} small />
			</>
		)
	if (item.kind === "finished")
		return (
			<>
				finished <span className="font-semibold text-white">The Leftovers</span>
			</>
		)
	return (
		<>
			made a share list, <span className="font-semibold text-white">Slow-burn mysteries</span>
		</>
	)
}

/** Activity from people you follow, each with the same fixed reactions as reviews. */
export function ActivityRows({ show }: { show: string }) {
	const talk = useTalk()
	const items = activityFor(talk.crowd)
	if (!items.length) return null
	return (
		<ul className={LIST}>
			{items.map((item) => {
				const post: Post = {
					id: item.id,
					author: item.author,
					text: "",
					when: "",
					reactions: item.reactions,
				}
				return (
					<li key={item.id} className="flex gap-3 px-3 py-3">
						<Avatar member={item.author} size={32} />
						<div className="min-w-0 flex-1">
							<p className="text-sm leading-6 text-gray-300">
								<Handle member={item.author} /> {activityLine(item, show)}
								<span className="text-gray-500">
									{" "}
									· {["2 h", "yesterday", "3 days"][Number(item.id.slice(2))]}
								</span>
							</p>
							<Reactions post={post} />
						</div>
					</li>
				)
			})}
		</ul>
	)
}

/** "mara_reels and 2 others" for a set of members. */
export function peopleLine(members: Member[], total = 0) {
	const named = members.filter((m) => m.handle !== YOU.handle)
	if (!named.length) return ""
	const count = Math.max(named.length, total)
	if (count === 1) return named[0].handle
	if (count === 2) return `${named[0].handle} and ${named[1].handle}`
	return `${named[0].handle} and ${count - 1} others`
}
