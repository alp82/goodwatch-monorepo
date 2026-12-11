// PROTOTYPE - throwaway. The other growth artifacts (brief Q16): the yearly recap, achievement cards, share-list social
// proof on title pages, and invite links with a light thank-you.
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid"
import { type ReactNode, useState } from "react"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import ScoreRing from "~/ui/details/hero/ScoreRing"
import { Caption } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { CardFonts } from "~/ui/share-card/ScaledCard"
import { ShareListTile } from "~/ui/share-lists/ShareListTile"
import {
	Avatar,
	AvatarStack,
	ChatPreview,
	CopyLink,
	Handle,
	MatchRow,
	Panel,
	Placement,
	Poster,
	ShareButtons,
} from "./bits"
import {
	ASK_H,
	ASK_W,
	AchievementSquare,
	AchievementWide,
	AskCard,
	InviteCard,
	Medal,
	RECAP_SLIDES,
	RecapSlide,
	RecapStory,
	SQUARE,
	STORY_H,
	STORY_W,
	Scaled,
	type Twin,
} from "./cards"
import {
	ACHIEVEMENTS,
	type Achievement,
	ME,
	MEMBERS,
	PROOF_TITLE,
	type People,
	RECAP,
	SENDER_LOVES,
	holdersFor,
	inviteLink,
	joinedFor,
	matchLink,
	plural,
	proofGroups,
	proofLists,
	type ProofList,
	summaryOf,
} from "./data"

type Props = { people: People; layout: string }

// ============================================================================================================
// 4. Yearly recap
// ============================================================================================================

const twinFor = (people: People): Twin | null => {
	if (people === 0) return null
	const best = [...MEMBERS.slice(0, people)].sort((a, b) => b.match - a.match)[0]
	return { member: best, percent: best.match }
}

function RecapIntro({ people }: { people: People }) {
	return (
		<div className="max-w-md">
			<Caption>Your profile · from December 1</Caption>
			<PageTitle className="mt-1 text-3xl text-white sm:text-4xl">Your {RECAP.year}</PageTitle>
			<p className="mt-3 text-[15px] leading-relaxed text-gray-300">
				{RECAP.rated} scores, {RECAP.finished} shows finished, one 10 above the rest. It stays on
				your profile at /u/{ME.handle}/{RECAP.year}, and the link previews as this card.
			</p>
			<p className="mt-3 text-sm text-gray-400">
				{people === 0
					? "You don't follow anyone yet, so the last part asks who your Taste twin is, with your match link."
					: "The last part names your closest match among the people you follow."}
			</p>
			<div className="mt-6 flex flex-col gap-3">
				<ShareButtons />
				<CopyLink url={`goodwatch.app/u/${ME.handle}/${RECAP.year}`} primary={false} />
			</div>
		</div>
	)
}

function Slides({ people }: { people: People }) {
	const [i, setI] = useState(0)
	const twin = twinFor(people)
	const last = RECAP_SLIDES.length - 1
	return (
		<div className="mx-auto w-full max-w-[22rem]">
			<div className="mb-2 flex gap-1" aria-hidden>
				{RECAP_SLIDES.map((s, n) => (
					<span key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
						<span
							className="block h-full origin-left bg-white transition-transform duration-300"
							style={{ transform: `scaleX(${n <= i ? 1 : 0})` }}
						/>
					</span>
				))}
			</div>
			<div className="relative overflow-hidden rounded-2xl shadow-2xl shadow-black/60">
				<div key={i} className="cs-in">
					<Scaled w={STORY_W} h={STORY_H}>
						<RecapSlide me={ME} twin={twin} i={i} />
					</Scaled>
				</div>
				<button
					type="button"
					aria-label="Previous"
					onClick={() => setI(Math.max(0, i - 1))}
					className="absolute inset-y-0 left-0 w-1/3 cursor-w-resize"
				/>
				<button
					type="button"
					aria-label="Next"
					onClick={() => setI(Math.min(last, i + 1))}
					className="absolute inset-y-0 right-0 w-2/3 cursor-e-resize"
				/>
			</div>
			<div className="mt-3 flex items-center justify-between text-sm">
				<button
					type="button"
					onClick={() => setI(Math.max(0, i - 1))}
					className={`inline-flex items-center gap-1 font-semibold text-gray-300 hover:text-white ${i === 0 ? "invisible" : ""}`}
				>
					<ChevronLeftIcon className="size-4" aria-hidden /> Back
				</button>
				<span className="text-gray-400">{RECAP_SLIDES[i]}</span>
				<button
					type="button"
					onClick={() => setI(Math.min(last, i + 1))}
					className={`inline-flex items-center gap-1 font-semibold text-gray-300 hover:text-white ${i === last ? "invisible" : ""}`}
				>
					Next <ChevronRightIcon className="size-4" aria-hidden />
				</button>
			</div>
			<p className="mt-2 text-center text-xs text-gray-500">
				Each slide saves as its own story image.
			</p>
		</div>
	)
}

export function Recap({ people, layout }: Props) {
	return (
		<div>
			<Placement>A page on your profile, opened from a start-page card in December</Placement>
			<div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-16">
				<RecapIntro people={people} />
				{layout === "slides" ? (
					<Slides people={people} />
				) : (
					<div className="mx-auto w-full max-w-[22rem] overflow-hidden rounded-2xl shadow-2xl shadow-black/60">
						<Scaled w={STORY_W} h={STORY_H}>
							<RecapStory me={ME} twin={twinFor(people)} />
						</Scaled>
					</div>
				)}
			</div>
		</div>
	)
}

// ============================================================================================================
// 5. Achievements
// ============================================================================================================

function rarity(people: People) {
	if (people === 0) return "You're the first member to earn it."
	if (people === 1) return "One other member has it."
	return `${people} other members have it.`
}

function AchievementShare({ a, people }: { a: Achievement; people: number }) {
	return (
		<div className="grid items-start gap-8 lg:grid-cols-2">
			<div className="w-full max-w-sm overflow-hidden rounded-2xl shadow-2xl shadow-black/60">
				<Scaled w={SQUARE} h={SQUARE}>
					<AchievementSquare me={ME} a={a} holders={people} />
				</Scaled>
			</div>
			<ChatPreview
				w={ASK_W}
				h={ASK_H}
				card={<AchievementWide me={ME} a={a} holders={people} />}
				title={`@${ME.handle} earned ${a.name} · GoodWatch`}
				description={a.line}
				url={`goodwatch.app/u/${ME.handle}/badges/${a.id}`}
				note="The link in a chat"
			/>
		</div>
	)
}

function Earned({ people }: { people: People }) {
	const a = ACHIEVEMENTS[0]
	const [open, setOpen] = useState(true)
	const holders = holdersFor(people)
	return (
		<div>
			<Placement>Right after the score that earns it, as a sheet over the page</Placement>
			{open ? (
				<Panel className="cs-in mx-auto max-w-4xl">
					<div className="flex flex-col items-center text-center">
						<div className="cs-pop w-28 sm:w-32">
							<Scaled w={260} h={260}>
								<Medal a={a} size={260} />
							</Scaled>
						</div>
						<Caption className="mt-4">New badge</Caption>
						<PageTitle className="mt-1 text-3xl text-white sm:text-4xl">{a.name}</PageTitle>
						<p className="mt-2 max-w-md text-[15px] text-gray-300">
							You scored 5 titles outside your usual taste: anime, a detective show, a monster
							movie. Your recommendations just got wider.
						</p>
						<div className="mt-2 flex items-center gap-2 text-sm text-gray-400">
							{holders.length > 0 && <AvatarStack members={holders} max={4} />}
							<span>{rarity(people)}</span>
						</div>
						<div className="mt-5 flex flex-wrap justify-center gap-2">
							<ShareButtons />
							<button
								type="button"
								onClick={() => setOpen(false)}
								className="h-9 rounded-full px-4 text-sm font-bold text-gray-400 hover:text-white"
							>
								Not now
							</button>
						</div>
					</div>
					<div className="mt-8 border-t border-white/[0.06] pt-6">
						<AchievementShare a={a} people={people} />
					</div>
				</Panel>
			) : (
				<div className="flex flex-col items-center gap-3 py-16 text-center">
					<p className="text-gray-300">Closed. It waits on your profile under Badges.</p>
					<button
						type="button"
						onClick={() => setOpen(true)}
						className="text-sm font-semibold text-amber-300 hover:text-amber-200"
					>
						Show it again
					</button>
				</div>
			)}
		</div>
	)
}

function Shelf({ people }: { people: People }) {
	const [pick, setPick] = useState<string | null>(ACHIEVEMENTS[0].id)
	const chosen = ACHIEVEMENTS.find((a) => a.id === pick)
	// Fewer holders for the harder ones, so the shelf isn't four identical counts.
	const holdersOf = (i: number) => Math.max(0, Math.round(people * [1, 0.7, 0.4, 0.2][i]))
	return (
		<div>
			<Placement>Your profile, the Badges tab</Placement>
			<SectionHeading>Badges</SectionHeading>
			<p className="mt-1 text-sm text-gray-400">
				For the things that sharpen your taste: scoring, exploring, finishing.
			</p>
			<ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
				{ACHIEVEMENTS.map((a, i) => {
					const on = a.id === pick
					return (
						<li key={a.id}>
							<button
								type="button"
								aria-pressed={on}
								onClick={() => setPick(on ? null : a.id)}
								className={`flex h-full w-full flex-col items-center gap-2 rounded-2xl p-4 text-center ring-1 transition-colors ${on ? "bg-white/[0.08] ring-amber-400/60" : "bg-white/[0.03] ring-white/10 hover:bg-white/[0.06]"}`}
							>
								<span className="pointer-events-none block w-20">
									<Scaled w={200} h={200}>
										<Medal a={a} size={200} />
									</Scaled>
								</span>
								<span className="font-semibold text-white">{a.name}</span>
								<span className="text-xs text-gray-400">{a.line}</span>
								<span className="mt-auto text-xs text-gray-500">
									{holdersOf(i) === 0
										? "Nobody else yet"
										: `${plural(holdersOf(i), "other member")}`}
								</span>
							</button>
						</li>
					)
				})}
			</ul>
			{chosen && (
				<div key={chosen.id} className="cs-in mt-8">
					<AchievementShare a={chosen} people={holdersOf(ACHIEVEMENTS.indexOf(chosen))} />
				</div>
			)}
		</div>
	)
}

export function Achievements({ people, layout }: Props) {
	return layout === "shelf" ? <Shelf people={people} /> : <Earned people={people} />
}

// ============================================================================================================
// 6. Share-list social proof on title pages
// ============================================================================================================

/** The proof in neutral words: which lists, never "loved" or "best". List titles can be anything ("Worst sequels"). */
function proofWords(people: People) {
	const lists = proofLists(people)
	const groups = proofGroups(people)
	if (people === 0) return null
	if (people === 1)
		return {
			head: `In @${lists[0].member.handle}'s share list`,
			sub: `“${lists[0].title}”, at #${lists[0].rank}`,
		}
	return {
		head: `In ${people} share lists`,
		sub:
			groups.length === 1
				? `All titled “${groups[0].title}”`
				: `Under ${groups.length} different list titles`,
	}
}

/** Where the title sits in a group's lists, in words. */
function placeWords(lists: ProofList[]) {
	if (lists.length === 1) return `at #${lists[0].rank}`
	const firsts = lists.filter((l) => l.rank === 1).length
	if (firsts) return `#1 in ${firsts} of them`
	const ranks = lists.map((l) => l.rank)
	return `at #${Math.min(...ranks)} to #${Math.max(...ranks)}`
}

function TitleHero({ children }: { children?: ReactNode }) {
	const t = PROOF_TITLE
	return (
		<div className="flex flex-col gap-5 sm:flex-row sm:gap-8">
			<Poster title={t} width={200} className="hidden sm:block" />
			<div className="min-w-0 flex-1">
				<div className="flex gap-4">
					<Poster title={t} width={104} className="sm:hidden" />
					<div>
						<PageTitle className="text-3xl text-white sm:text-5xl">{t.title}</PageTitle>
						<p className="mt-1 text-[15px] text-gray-400">
							2026 · Movie · 1 h 41 min · Animation, Family
						</p>
					</div>
				</div>
				<div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-4">
					<ScoreRing media={{ details: { goodwatch_overall_score_normalized_percent: t.gw } }} />
					{children}
				</div>
			</div>
		</div>
	)
}

function ListGrid({ lists }: { lists: ProofList[] }) {
	return (
		<ul className="grid grid-cols-1 gap-6 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
			{lists.map((l, i) => (
				<ShareListTile key={l.member.handle} list={summaryOf(l, i)} handle={l.member.handle} />
			))}
		</ul>
	)
}

const PUT_IN = "Add it to a share list"

function ProofLine({ people }: { people: People }) {
	const [open, setOpen] = useState(false)
	const words = proofWords(people)
	const lists = proofLists(people)
	return (
		<div>
			<Placement>Title page, beside the GoodWatch score</Placement>
			<TitleHero>
				{words && (
					<button
						type="button"
						aria-expanded={open}
						onClick={() => setOpen(!open)}
						className="group flex items-center gap-3 rounded-xl py-1 pr-2 text-left transition-colors hover:bg-white/[0.04]"
					>
						<AvatarStack members={lists.map((l) => l.member)} max={4} />
						<span className="flex flex-col leading-tight">
							<span className="text-base font-semibold text-white">{words.head}</span>
							<span className="text-xs text-gray-300 group-hover:text-white">{words.sub}</span>
						</span>
					</button>
				)}
			</TitleHero>
			{!words && (
				<p className="mt-5 text-sm text-gray-400 sm:pl-[232px]">
					Not in any share list yet.{" "}
					<a href="#top5" className="font-semibold text-amber-300 hover:text-amber-200">
						{PUT_IN}
					</a>
				</p>
			)}
			<div
				className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${open && words ? "mt-8 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
			>
				<div className="overflow-hidden">
					<CardFonts />
					<ListGrid lists={lists.slice(0, 4)} />
					<div className="mt-4 flex flex-wrap items-center gap-4">
						{people > 4 && (
							<button
								type="button"
								className="text-sm font-semibold text-amber-300 hover:text-amber-200"
							>
								See all {people} lists
							</button>
						)}
						<PrimaryButton
							to="#"
							variant="outline"
							className="inline-flex h-9 items-center px-4 text-sm"
						>
							{PUT_IN}
						</PrimaryButton>
					</div>
				</div>
			</div>
		</div>
	)
}

function ProofSection({ people }: { people: People }) {
	const groups = proofGroups(people)
	const [pick, setPick] = useState<string | null>(null)
	const picked = groups.find((g) => g.title === pick)
	const cards = picked ? picked.lists.slice(0, 4) : groups.slice(0, 4).map((g) => g.lists[0])
	const t = PROOF_TITLE.title
	// One avatar column as wide as the widest stack (xs avatars are 32 px, each next one adds 24 px).
	const most = Math.max(0, ...groups.map((g) => g.lists.length))
	const stackW = 32 + (Math.min(most, 3) + (most > 3 ? 1 : 0) - 1) * 24
	const single = people === 1
	return (
		<div>
			<Placement>Title page, a section below Where to watch</Placement>
			<TitleHero />
			<section className="mt-12">
				<SectionHeading>In members' share lists</SectionHeading>
				{groups.length ? (
					<>
						<p className="mt-1 max-w-2xl text-sm text-gray-400">
							{single
								? `In @${groups[0].lists[0].member.handle}'s share list “${groups[0].title}”, at #${groups[0].lists[0].rank}.`
								: groups.length === 1
									? `${t} is in ${people} share lists, all titled “${groups[0].title}”.`
									: `${t} is in ${people} share lists, under ${groups.length} different titles.`}
						</p>
						{!single && (
							<ul className="mt-4 max-w-2xl divide-y divide-white/[0.06]">
								{groups.map((g) => {
									const on = g.title === pick
									return (
										<li key={g.title}>
											<button
												type="button"
												aria-pressed={on}
												onClick={() => setPick(on ? null : g.title)}
												className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors ${on ? "bg-white/[0.07]" : "hover:bg-white/[0.04]"}`}
											>
												<span className="flex shrink-0" style={{ width: stackW }}>
													<AvatarStack members={g.lists.map((l) => l.member)} max={3} />
												</span>
												<span className="min-w-0 flex-1">
													<span className="line-clamp-2 block font-semibold text-white">
														“{g.title}”
													</span>
													<span className="block text-sm text-gray-400">
														{g.lists.length === 1
															? `@${g.lists[0].member.handle}'s list, ${placeWords(g.lists)}`
															: `${plural(g.lists.length, "list")}, ${placeWords(g.lists)}`}
													</span>
												</span>
												{g.lists.length > 1 && (
													<span className="shrink-0 text-sm font-semibold text-amber-300">
														{on ? "Showing" : "Show"}
													</span>
												)}
											</button>
										</li>
									)
								})}
							</ul>
						)}
						<p className="mt-6 mb-3 text-sm text-gray-400">
							{picked
								? `Lists titled “${picked.title}”`
								: groups.length > 1
									? "One list of each title"
									: "The list"}
						</p>
						<div key={pick ?? "all"} className="cs-in">
							<CardFonts />
							<ListGrid lists={cards} />
						</div>
						<div className="mt-4 flex flex-wrap items-center gap-4">
							{people > 4 && (
								<button
									type="button"
									className="text-sm font-semibold text-amber-300 hover:text-amber-200"
								>
									See all {people} lists
								</button>
							)}
							<PrimaryButton
								to="#"
								variant="outline"
								className="inline-flex h-9 items-center px-4 text-sm"
							>
								{PUT_IN}
							</PrimaryButton>
						</div>
					</>
				) : (
					<div className="mt-3 flex flex-wrap items-center gap-4">
						<p className="text-sm text-gray-400">{t} isn't in any share list yet.</p>
						<PrimaryButton
							to="#"
							variant="outline"
							className="inline-flex h-9 items-center px-4 text-sm"
						>
							Make the first
						</PrimaryButton>
					</div>
				)}
			</section>
		</div>
	)
}

function ProofAction({ people }: { people: People }) {
	const [open, setOpen] = useState(false)
	const lists = proofLists(people)
	const byRank = [1, 2, 3, 4, 5].map((r) => lists.filter((l) => l.rank === r).length)
	const top = Math.max(1, ...byRank)
	const words = proofWords(people)
	const action =
		"inline-flex h-10 items-center gap-2 rounded-full bg-white/[0.06] px-4 text-sm font-bold text-gray-100 ring-1 ring-white/10 transition-colors hover:bg-white/[0.12]"
	return (
		<div>
			<Placement>Title page, next to Want to See and Score</Placement>
			<TitleHero />
			<div className="mt-6 flex flex-wrap items-start gap-2 sm:pl-[232px]">
				<button type="button" className={action}>
					Want to See
				</button>
				<button type="button" className={action}>
					Score it
				</button>
				<div className="relative">
					<button
						type="button"
						aria-expanded={open}
						onClick={() => setOpen(!open)}
						className={action}
					>
						Top 5
						{people > 0 && (
							<span className="font-semibold text-gray-400 tabular-nums">· in {people}</span>
						)}
					</button>
					<div
						className={`absolute top-12 right-0 z-20 w-[min(20rem,calc(100vw-2rem))] origin-top-right sm:right-auto sm:left-0 sm:origin-top-left rounded-2xl bg-gray-900 p-4 shadow-2xl ring-1 ring-white/15 transition-[opacity,transform] duration-200 ${open ? "scale-100 opacity-100" : "pointer-events-none scale-95 opacity-0"}`}
					>
						{words ? (
							<>
								<p className="font-semibold text-white">{words.head}</p>
								<ul className="mt-3 flex flex-col gap-1.5">
									{byRank
										.map((n, i) => ({ rank: i + 1, n }))
										.map(({ rank, n }) => (
											<li key={rank} className="flex items-center gap-2 text-sm">
												<span className="w-7 text-gray-400">#{rank}</span>
												<span className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
													<span
														className="block h-full origin-left rounded-full bg-amber-400"
														style={{ transform: `scaleX(${n / top})` }}
													/>
												</span>
												<span className="w-16 text-right text-gray-300 tabular-nums">
													{plural(n, "list")}
												</span>
											</li>
										))}
								</ul>
								<p className="mt-3 text-xs text-gray-400">
									{lists
										.slice(0, 3)
										.map((l) => `@${l.member.handle}`)
										.join(", ")}
									{people > 3 ? ` and ${people - 3} more` : ""}
								</p>
							</>
						) : (
							<p className="text-sm text-gray-300">Not in any share list yet.</p>
						)}
						<PrimaryButton
							to="#"
							className="mt-4 inline-flex h-9 w-full items-center justify-center text-sm"
						>
							{PUT_IN}
						</PrimaryButton>
					</div>
				</div>
			</div>
		</div>
	)
}

export function Proof({ people, layout }: Props) {
	if (layout === "section") return <ProofSection people={people} />
	if (layout === "action") return <ProofAction people={people} />
	return <ProofLine people={people} />
}

// ============================================================================================================
// 7. Invite links
// ============================================================================================================

const HOST_AT = 3

function Joined({ people, match }: { people: People; match: boolean }) {
	const joined = joinedFor(people)
	if (people === 0)
		return <p className="mt-2 text-sm text-gray-400">Nobody has joined through your link yet.</p>
	const shown = people === 30 ? joined.slice(0, 5) : joined
	return (
		<>
			<ul className="mt-2 max-w-xl divide-y divide-white/[0.06]">
				{match
					? shown.map((m) => <MatchRow key={m.handle} member={m} follow={false} />)
					: shown.map((m, i) => (
							<li key={m.handle} className="flex items-center gap-3 py-2.5">
								<Avatar member={m} />
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm">
										<Handle handle={m.handle} />
									</p>
									<p className="truncate text-sm text-gray-400">
										Joined {["Dec 9", "Dec 3", "Nov 28", "Nov 20", "Nov 11"][i % 5]} ·{" "}
										{12 + ((i * 17) % 90)} titles scored
									</p>
								</div>
							</li>
						))}
			</ul>
			{people === 30 && (
				<button
					type="button"
					className="mt-2 text-sm font-semibold text-amber-300 hover:text-amber-200"
				>
					Show all 30
				</button>
			)}
		</>
	)
}

function HostProgress({ people }: { people: People }) {
	const n = Math.min(people, HOST_AT)
	const done = people >= HOST_AT
	return (
		<div className="flex items-center gap-4 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
			<span className="w-14 shrink-0">
				<Scaled w={200} h={200}>
					<Medal a={{ ...ACHIEVEMENTS[2], icon: "check", name: "Host" }} size={200} />
				</Scaled>
			</span>
			<div className="min-w-0 flex-1">
				<p className="font-semibold text-white">
					{done ? "You earned the Host badge" : "Host badge"}
				</p>
				<p className="text-sm text-gray-400">
					{done
						? `${plural(people, "friend")} joined through your link.`
						: `A badge when ${HOST_AT} friends join. ${n} of ${HOST_AT} so far.`}
				</p>
				<div className="mt-2 flex gap-1" aria-hidden>
					{Array.from({ length: HOST_AT }, (_, i) => i + 1).map((step) => (
						<span
							key={step}
							className={`h-1.5 w-8 rounded-full ${step <= n ? "bg-amber-400" : "bg-white/10"}`}
						/>
					))}
				</div>
			</div>
		</div>
	)
}

export function Invite({ people, layout }: Props) {
	const match = layout !== "plain"
	return (
		<div>
			<Placement>
				{match
					? "Your profile and the user menu: Invite friends"
					: "Its own page, /invite, linked from the user menu"}
			</Placement>
			<div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-14">
				<div className="min-w-0">
					<Caption>Invite friends</Caption>
					<PageTitle className="mt-1 text-3xl text-white sm:text-4xl">
						{match ? "Bring someone whose taste you trust" : "Invite a friend to GoodWatch"}
					</PageTitle>
					<p className="mt-3 max-w-xl text-[15px] leading-relaxed text-gray-300">
						{match
							? "Your invite is your match link. A friend scores 5 of your favorites, sees how close you are, and can join from there. When they join, you follow each other."
							: "Send your link. When a friend joins, they start with your top 5 as their first suggestions, and you follow each other."}
					</p>
					<div className="mt-6 flex flex-col gap-3">
						<CopyLink url={match ? matchLink(ME.handle) : inviteLink(ME.handle)} />
						<ShareButtons save={false} />
					</div>
					<div className="mt-8 max-w-xl">
						<HostProgress people={people} />
						<p className="mt-2 text-xs text-gray-500">
							The only thank-you. Nothing is locked behind invites, and we never ask for your
							contacts.
						</p>
					</div>
					<div className="mt-10">
						<SectionHeading size="group">
							{people === 0 ? "Who joined" : `${plural(people, "friend")} joined`}
						</SectionHeading>
						<Joined people={people} match={match} />
					</div>
				</div>
				<div className="lg:pt-8">
					<ChatPreview
						w={ASK_W}
						h={ASK_H}
						card={
							match ? (
								<AskCard sender={ME} loves={SENDER_LOVES} look="question" />
							) : (
								<InviteCard me={ME} loves={SENDER_LOVES} />
							)
						}
						title={match ? "How close is your taste to @rosa's?" : "@rosa invited you to GoodWatch"}
						description={
							match
								? "Score 5 of @rosa's favorites and see your match."
								: "Score what you've seen, find what to watch next on your services."
						}
						url={match ? matchLink(ME.handle) : inviteLink(ME.handle)}
					/>
				</div>
			</div>
		</div>
	)
}
