// PROTOTYPE - throwaway. Variant "Badge shelf on your profile, no levels": a Badges tab with the next steps first, then
// every badge grouped by what it rewards. Open a badge for the titles that earned it, how it counts, and its card.
import { ChevronDownIcon } from "@heroicons/react/20/solid"
import { useState } from "react"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Caption } from "~/ui/eyebrow"
import { SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { SectionHead } from "~/ui/profile/taste/parts"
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
import { BadgeMark, Card, FaceStack, Poster, ProfileTop, Quiet, TierSteps } from "../kit"

export default function Shelf({ people }: { people: People }) {
	const following = followed(people)
	const earned = BADGES.filter(isEarned)
	const nextUp = BADGES.filter((b) => toNext(b) != null)
		.map((b) => ({ b, left: (tierOf(b).next ?? 0) - b.have, of: tierOf(b).next ?? 1 }))
		.sort((a, z) => a.left / a.of - z.left / z.of)
		.slice(0, 3)
	return (
		<div>
			<CardFonts design="tickets" />
			<ProfileTop />
			<div className={`${WRAP} mt-8 flex flex-col gap-12`}>
				<SectionHead
					id="badges-h"
					lead="You've earned"
					accent={`${earned.length} of ${BADGES.length}`}
					tail="badges"
					sub="Badges reward what teaches GoodWatch your taste: honest scores, titles outside your usual, shows seen through. Never how fast you click."
				/>

				<section aria-labelledby="next-h" className="flex flex-col gap-4">
					<SectionHeading id="next-h" size="group">
						Closest next
					</SectionHeading>
					<ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
						{nextUp.map(({ b }) => (
							<li
								key={b.key}
								className="flex items-center gap-3 rounded-2xl bg-white/[0.035] p-3 ring-1 ring-white/10"
							>
								<BadgeMark badge={b} size={52} />
								<div className="min-w-0">
									<p className="truncate text-sm font-bold text-white">
										{b.name}
										{b.tiers.length > 1 && isEarned(b) && (
											<span className="font-normal text-gray-400">
												{" "}
												· {tierWords(b, tierOf(b).reached)}
											</span>
										)}
									</p>
									<p className="text-sm text-amber-200/90">{toNext(b)}</p>
								</div>
							</li>
						))}
					</ul>
				</section>

				{FAMILIES.map((f) => (
					<section key={f.key} aria-labelledby={`${f.key}-h`} className="flex flex-col gap-3">
						<div>
							<SectionHeading id={`${f.key}-h`} size="group">
								{f.name}
							</SectionHeading>
							<p className="mt-1 text-sm text-gray-400">{f.line}</p>
						</div>
						<ul className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
							{BADGES.filter((b) => b.family === f.key).map((b) => (
								<BadgeRow key={b.key} badge={b} following={following} />
							))}
						</ul>
					</section>
				))}

				<HowItCounts />
			</div>
		</div>
	)
}

function BadgeRow({ badge: b, following }: { badge: Badge; following: Member[] }) {
	const [open, setOpen] = useState(false)
	const earned = isEarned(b)
	const { done } = tierOf(b)
	const theirs = followedWith(b, following)
	return (
		<li className="border-b border-white/10">
			<button
				type="button"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className="group flex w-full items-center gap-4 py-4 text-left"
			>
				<BadgeMark badge={b} size={60} />
				<div className="min-w-0 flex-1">
					<p className={`font-bold ${earned ? "text-white" : "text-gray-300"}`}>{b.name}</p>
					<p className="text-sm text-gray-400">{b.asks}</p>
					<div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
						<TierSteps badge={b} />
						<span className="text-xs text-gray-400">
							{earned ? (done ? `Earned ${b.earned}` : `Next step: ${toNext(b)}`) : toNext(b)}
						</span>
					</div>
				</div>
				<div className="hidden shrink-0 items-center gap-2 sm:flex">
					{theirs.length > 0 ? (
						<FaceStack people={theirs} max={3} />
					) : (
						<span className="text-xs text-gray-500 tabular-nums">{b.members} members</span>
					)}
				</div>
				<ChevronDownIcon
					className={`size-5 shrink-0 text-gray-500 transition-transform duration-200 group-hover:text-gray-300 ${open ? "rotate-180" : ""}`}
				/>
			</button>
			{open && <BadgeDetail badge={b} theirs={theirs} />}
		</li>
	)
}

function BadgeDetail({ badge: b, theirs }: { badge: Badge; theirs: Member[] }) {
	const [card, setCard] = useState(false)
	const earned = isEarned(b)
	return (
		<div className="score-ack-enter flex flex-col gap-4 pb-5 pl-[76px] max-sm:pl-0">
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
			{b.counts && <p className="text-sm text-gray-300">{b.counts}</p>}
			<p className="text-sm text-gray-400">
				{theirs.length > 0 ? (
					<>
						{theirs.length === 1
							? `@${theirs[0].handle} has it`
							: `${theirs.length} people you follow have it`}
						, and {b.members} members in all.
					</>
				) : (
					<>{b.members} members have it.</>
				)}
			</p>
			{earned && b.titles && b.titles.length >= 5 && (
				<div className="flex flex-col gap-3">
					{!card ? (
						<PrimaryButton
							variant="outline"
							className="h-9 w-fit px-4 text-sm"
							onClick={() => setCard(true)}
						>
							Make a card
						</PrimaryButton>
					) : (
						<div className="max-w-sm">
							<Card
								design="tickets"
								theme="ember"
								title={`${b.name}: ${tierWords(b, tierOf(b).reached - 1)}`}
								items={b.titles.slice(0, 5).map((k) => cardTitle(k))}
								maxHeight={480}
							/>
						</div>
					)}
				</div>
			)}
		</div>
	)
}

export function HowItCounts() {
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

export { Quiet }
