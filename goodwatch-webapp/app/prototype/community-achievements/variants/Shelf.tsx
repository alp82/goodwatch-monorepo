// PROTOTYPE - throwaway. Two calmer Badges tabs (round 2: badges only, no levels; amber only where it matters).
// Earned badges are quiet light discs, badges not earned yet are dim, and the one badge step reached this week is the
// only amber on the page until you've seen it.
//   Shelf:       every badge as a mark, grouped by what it rewards; press one for its detail.
//   ShelfTitles: earned badges as rows with the titles that earned them; badges not earned yet folded away.
import { ChevronDownIcon } from "@heroicons/react/20/solid"
import { useState } from "react"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Caption } from "~/ui/eyebrow"
import { SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { CardFonts } from "~/ui/share-card/ScaledCard"
import {
	BADGES,
	type Badge,
	FAMILIES,
	type Member,
	type People,
	cardTitle,
	followed,
	followedWith,
	isEarned,
	t,
	tierOf,
	tierWords,
	toNext,
} from "../data"
import { BadgeMark, Card, FaceStack, Poster, ProfileTop, TierSteps } from "../kit"

const earnedCount = BADGES.filter(isEarned).length

/** "6 decades" for the step reached, or the way to the first one. */
const stepWords = (b: Badge) => {
	const { reached } = tierOf(b)
	return reached > 0 ? tierWords(b, reached - 1) : toNext(b)
}

function Intro() {
	return (
		<div>
			<SectionHeading>Badges</SectionHeading>
			<p className="mt-1 max-w-2xl text-sm text-gray-400">
				{earnedCount} of {BADGES.length} earned. Badges reward what teaches GoodWatch your taste:
				honest scores, titles outside your usual, shows seen through. Never how fast you click.
			</p>
		</div>
	)
}

/**
 * The one amber thing on the page: a badge step reached this week, as the rating flow's lit strip. "Got it" makes it
 * a quiet badge like the others.
 */
function JustEarned({
	seen,
	onSeen,
	onCard,
}: {
	seen: boolean
	onSeen: () => void
	onCard: () => void
}) {
	const b = BADGES.find((x) => x.fresh)
	if (!b || seen) return null
	return (
		<div className="score-ack-enter relative isolate flex flex-wrap items-center gap-x-4 gap-y-3 overflow-hidden rounded-2xl p-3 pr-4 ring-1 ring-amber-400/50">
			<span
				aria-hidden
				className="absolute inset-0 -z-10 bg-linear-to-r from-amber-400/25 via-amber-400/10 to-amber-400/[0.04]"
			/>
			<BadgeMark badge={b} size={56} tone="new" />
			<div className="min-w-0 flex-1 basis-48">
				<p className="font-extrabold text-amber-100">
					{b.name}: {stepWords(b)}
				</p>
				<p className="text-sm text-amber-200/80">
					Reached {b.earned}. Your first titles from the 1940s.
				</p>
			</div>
			<div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:pl-[72px]">
				<PrimaryButton variant="outline" className="h-9 px-4 text-sm" onClick={onCard}>
					Make a card
				</PrimaryButton>
				<button
					type="button"
					onClick={onSeen}
					className="h-9 rounded-full px-3 text-sm font-bold text-amber-100/80 hover:bg-white/10 hover:text-white"
				>
					Got it
				</button>
			</div>
		</div>
	)
}

/** Everything about one badge: the titles that earned it, how it counts, who else has it, and its card. */
function Detail({
	badge: b,
	following,
	card,
}: {
	badge: Badge
	following: Member[]
	card?: boolean
}) {
	const [showCard, setShowCard] = useState(card ?? false)
	const earned = isEarned(b)
	const theirs = followedWith(b, following)
	return (
		<div className="score-ack-enter flex flex-col gap-4">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
				<TierSteps badge={b} />
				{toNext(b) && <span className="text-xs text-gray-400">Next step: {toNext(b)}</span>}
			</div>
			{b.titles && earned && (
				<div className="flex flex-col gap-2">
					<Caption>Earned with</Caption>
					<div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
						{b.titles.map((k) => (
							<Poster key={k} title={t(k)} width={84} />
						))}
					</div>
				</div>
			)}
			{b.counts && <p className="max-w-2xl text-sm text-gray-300">{b.counts}</p>}
			<div className="flex items-center gap-3 text-sm text-gray-400">
				{theirs.length > 0 && <FaceStack people={theirs} max={4} />}
				<span>
					{theirs.length === 0
						? `${b.members} members have it.`
						: theirs.length === 1
							? `@${theirs[0].handle} has it, and ${b.members} members in all.`
							: `${theirs.length} people you follow have it, and ${b.members} members in all.`}
				</span>
			</div>
			{earned && b.titles && b.titles.length >= 5 && (
				<div className="flex flex-col gap-3">
					{showCard ? (
						<div className="w-full max-w-xs">
							<CardFonts design="tickets" />
							<Card
								design="tickets"
								theme="ember"
								title={`${b.name}: ${stepWords(b)}`}
								items={b.titles.slice(0, 5).map((k) => cardTitle(k))}
								maxHeight={460}
							/>
						</div>
					) : (
						<PrimaryButton
							variant="outline"
							className="h-9 w-fit px-4 text-sm"
							onClick={() => setShowCard(true)}
						>
							Make a card
						</PrimaryButton>
					)}
				</div>
			)}
		</div>
	)
}

// ---------------------------------------------------------------- A: marks

export default function Shelf({ people }: { people: People }) {
	const following = followed(people)
	const fresh = BADGES.find((b) => b.fresh)
	const [seen, setSeen] = useState(false)
	const [open, setOpen] = useState<string | null>(null)
	const [cardFor, setCardFor] = useState<string | null>(null)
	const toneFor = (b: Badge) => (b.fresh && !seen ? "new" : isEarned(b) ? "earned" : "locked")
	return (
		<div>
			<ProfileTop />
			<div className={`${WRAP} mt-8 flex flex-col gap-10`}>
				<Intro />
				<JustEarned
					seen={seen}
					onSeen={() => setSeen(true)}
					onCard={() => {
						setSeen(true)
						setOpen(fresh?.key ?? null)
						setCardFor(fresh?.key ?? null)
					}}
				/>
				{FAMILIES.map((f) => {
					const list = BADGES.filter((b) => b.family === f.key)
					const opened = list.find((b) => b.key === open)
					return (
						<section key={f.key} aria-labelledby={`${f.key}-h`} className="flex flex-col gap-4">
							<div>
								<SectionHeading id={`${f.key}-h`} size="group">
									{f.name}
								</SectionHeading>
								<p className="mt-1 text-sm text-gray-400">{f.line}</p>
							</div>
							<ul className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-5 lg:grid-cols-7">
								{list.map((b) => {
									const on = open === b.key
									const tone = toneFor(b)
									return (
										<li key={b.key}>
											<button
												type="button"
												aria-expanded={on}
												onClick={() => setOpen(on ? null : b.key)}
												className={`group flex w-full flex-col items-center gap-2 rounded-2xl p-2 text-center transition-colors ${on ? "bg-white/[0.06] ring-1 ring-white/15" : "hover:bg-white/[0.03]"}`}
											>
												<span className="transition-transform duration-200 group-hover:-translate-y-0.5">
													<BadgeMark badge={b} size={68} tone={tone} />
												</span>
												<span
													className={`text-sm font-semibold ${tone === "locked" ? "text-gray-500" : "text-gray-100"}`}
												>
													{b.name}
												</span>
												<span className="-mt-1.5 text-xs text-gray-500">{stepWords(b)}</span>
											</button>
										</li>
									)
								})}
							</ul>
							{opened && (
								<div className="rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/10 sm:p-5">
									<p className="mb-3 font-bold text-white">
										{opened.name}
										<span className="font-normal text-gray-400"> · {opened.asks}</span>
									</p>
									<Detail
										key={opened.key}
										badge={opened}
										following={following}
										card={cardFor === opened.key}
									/>
								</div>
							)}
						</section>
					)
				})}
				<HowItCounts />
			</div>
		</div>
	)
}

// ---------------------------------------------------------------- B: earned with titles

export function ShelfTitles({ people }: { people: People }) {
	const following = followed(people)
	const [seen, setSeen] = useState(false)
	const [open, setOpen] = useState<string | null>(null)
	const earned = BADGES.filter(isEarned).sort((a, z) => Number(!!z.fresh) - Number(!!a.fresh))
	const notYet = BADGES.filter((b) => !isEarned(b))
	return (
		<div>
			<ProfileTop />
			<div className={`${WRAP} mt-8 flex flex-col gap-10`}>
				<Intro />
				<JustEarned
					seen={seen}
					onSeen={() => setSeen(true)}
					onCard={() => {
						setSeen(true)
						setOpen(BADGES.find((b) => b.fresh)?.key ?? null)
					}}
				/>
				<ul className="flex flex-col">
					{earned.map((b) => {
						const on = open === b.key
						return (
							<li key={b.key} className="border-b border-white/10">
								<button
									type="button"
									aria-expanded={on}
									onClick={() => setOpen(on ? null : b.key)}
									className="group flex w-full flex-wrap items-center gap-x-4 gap-y-3 py-4 text-left"
								>
									<BadgeMark badge={b} size={52} tone={b.fresh && !seen ? "new" : "earned"} />
									<div className="min-w-0 flex-1 basis-48">
										<p className="font-bold text-white">{b.name}</p>
										<p className="text-sm text-gray-400">
											{stepWords(b)}
											{toNext(b) ? ` · next: ${toNext(b)}` : ""}
										</p>
									</div>
									{b.titles && (
										<span className="flex gap-1.5 max-sm:w-full max-sm:pl-[68px]">
											{b.titles.slice(0, 5).map((k) => (
												<Poster key={k} title={t(k)} width={44} />
											))}
										</span>
									)}
									<ChevronDownIcon
										className={`size-5 shrink-0 text-gray-500 transition-transform duration-200 group-hover:text-gray-300 max-sm:hidden ${on ? "rotate-180" : ""}`}
									/>
								</button>
								{on && (
									<div className="pb-5 sm:pl-[68px]">
										<Detail badge={b} following={following} card={!!b.fresh} />
									</div>
								)}
							</li>
						)
					})}
				</ul>
				<details className="group">
					<summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-gray-300 hover:text-white">
						Not earned yet: {notYet.length} badges
						<ChevronDownIcon className="size-5 text-gray-500 transition-transform group-open:rotate-180" />
					</summary>
					<ul className="mt-3 flex flex-col">
						{notYet.map((b) => (
							<li key={b.key} className="flex items-center gap-4 border-b border-white/5 py-3">
								<BadgeMark badge={b} size={44} />
								<div className="min-w-0">
									<p className="font-semibold text-gray-300">{b.name}</p>
									<p className="text-sm text-gray-500">{b.asks}</p>
								</div>
							</li>
						))}
					</ul>
				</details>
				<HowItCounts />
			</div>
		</div>
	)
}

function HowItCounts() {
	return (
		<details className="group rounded-2xl bg-white/[0.035] ring-1 ring-white/10">
			<summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-semibold text-white">
				How badges count
				<ChevronDownIcon className="size-5 text-gray-400 transition-transform group-open:rotate-180" />
			</summary>
			<ul className="list-disc space-y-1.5 px-4 pb-4 pl-8 text-sm text-gray-300">
				<li>
					Nothing rewards speed: there's no badge for scores in a day, and the Scores steps stop at
					1,000.
				</li>
				<li>
					Each title counts once. Changing a score, or marking and unmarking, doesn't count again.
				</li>
				<li>No badge asks for a particular score. A 3 counts as much as a 10.</li>
				<li>Imported scores count toward steps, but don't bring a moment or move a leaderboard.</li>
				<li>Exploring badges only count titles you've seen and scored, not your Wishlist.</li>
			</ul>
		</details>
	)
}
