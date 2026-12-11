// PROTOTYPE - throwaway. Variant "Badges" (round 3: calm marks picked). Every badge as a mark in its own colour pair,
// grouped by what it rewards. Earned badges are muted duotone; a badge step nobody has opened yet is at full colour
// with a soft pulse and a New label, the one loud state on the page; opening it acknowledges it and it settles into
// its muted colours. Badges not earned yet are empty outlined discs with their progress in the badge's colour.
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
import { BadgeMark, type BadgeTone, Card, FaceStack, Poster, ProfileTop, TierSteps } from "../kit"

const earnedCount = BADGES.filter(isEarned).length

/** "6 decades" for the step reached, or the way to the first one. */
const stepWords = (b: Badge) => {
	const { reached } = tierOf(b)
	return reached > 0 ? tierWords(b, reached - 1) : toNext(b)
}

/** Everything about one badge: the titles that earned it, how it counts, who else has it, and its card. */
function Detail({ badge: b, following }: { badge: Badge; following: Member[] }) {
	const [showCard, setShowCard] = useState(false)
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

export default function Shelf({ people }: { people: People }) {
	const following = followed(people)
	const [acked, setAcked] = useState<Record<string, boolean>>({})
	const [open, setOpen] = useState<string | null>(null)
	const toneFor = (b: Badge): BadgeTone =>
		b.fresh && !acked[b.key] ? "new" : isEarned(b) ? "earned" : "locked"
	const unseen = BADGES.filter((b) => b.fresh && !acked[b.key])
	const press = (b: Badge) => {
		setOpen(open === b.key ? null : b.key)
		if (b.fresh) setAcked({ ...acked, [b.key]: true })
	}
	return (
		<div>
			<ProfileTop />
			<div className={`${WRAP} mt-8 flex flex-col gap-10`}>
				<div>
					<SectionHeading>Badges</SectionHeading>
					<p className="mt-1 max-w-2xl text-sm text-gray-400">
						{earnedCount} of {BADGES.length} earned. Badges reward what teaches GoodWatch your
						taste: honest scores, titles outside your usual, shows seen through. Never how fast you
						click.
					</p>
					{unseen.length > 0 && (
						<p className="mt-2 text-sm text-gray-200">
							{unseen.length === 1 ? "1 new badge step" : `${unseen.length} new badge steps`} since
							your last visit: {unseen.map((b) => b.name).join(" and ")}. Open{" "}
							{unseen.length === 1 ? "it" : "one"} to see what it took.
						</p>
					)}
				</div>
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
												onClick={() => press(b)}
												className={`group flex w-full flex-col items-center gap-2 rounded-2xl p-2 text-center transition-colors ${on ? "bg-white/[0.06] ring-1 ring-white/15" : "hover:bg-white/[0.03]"}`}
											>
												<span className="transition-transform duration-200 group-hover:-translate-y-0.5">
													<BadgeMark badge={b} size={68} tone={tone} />
												</span>
												<span
													className={`text-sm font-semibold ${tone === "locked" ? "text-gray-300" : "text-white"}`}
												>
													{b.name}
												</span>
												{tone === "new" && (
													<span
														className="-mt-1 rounded-full px-2 py-0.5 text-[11px] font-black tracking-wide whitespace-nowrap uppercase"
														style={{ background: b.hue[0], color: "#0b0f19" }}
													>
														New
													</span>
												)}
												<span
													className={`text-xs text-gray-500 ${tone === "new" ? "" : "-mt-1.5"}`}
												>
													{tone === "locked" ? toNext(b) : stepWords(b)}
												</span>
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
									<Detail key={opened.key} badge={opened} following={following} />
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
