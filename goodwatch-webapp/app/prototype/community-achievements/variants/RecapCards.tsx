// PROTOTYPE - throwaway. Variant "Year recap as tap-through cards": the same year, one fact per card, tapped through
// like a story (tap the right side or Next; the left side goes back). The last card is the share card. Slides move
// with transform and opacity only.
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid"
import { type ReactNode, useState } from "react"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Kicker } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { CardFonts } from "~/ui/share-card/ScaledCard"
import { StatsStyles } from "~/ui/stats/parts"
import { BADGES, type People, RECAP, YOU, cardTitle, t } from "../data"
import { BadgeMark, Card, Face, Poster } from "../kit"
import { Months, WithPeople } from "./RecapPage"

function Big({ lead, accent, tail }: { lead?: string; accent: string; tail?: string }) {
	return (
		<PageTitle as="p" className="text-3xl leading-tight text-white sm:text-4xl">
			{lead && <span className="font-light text-gray-300">{lead} </span>}
			<span className="text-amber-400">{accent}</span>
			{tail && <span className="font-light text-gray-300"> {tail}</span>}
		</PageTitle>
	)
}

function slides(people: People): { key: string; body: ReactNode }[] {
	const surprise = t(RECAP.surprise.key)
	const badges = BADGES.filter((b) => RECAP.badgesThisYear.includes(b.key))
	return [
		{
			key: "hello",
			body: (
				<div className="flex flex-1 flex-col justify-center gap-5">
					<Face handle={YOU.handle} color={YOU.color} size="md" />
					<Kicker>
						@{YOU.handle} · {RECAP.year}
					</Kicker>
					<Big lead="Your year on GoodWatch:" accent={`${RECAP.scored} titles`} />
				</div>
			),
		},
		{
			key: "hours",
			body: (
				<div className="flex flex-1 flex-col justify-center gap-8">
					<Big accent={`${RECAP.hours} hours`} tail="of watching. July was the busiest." />
					<Months />
				</div>
			),
		},
		{
			key: "top",
			body: (
				<div className="flex flex-1 flex-col justify-center gap-6">
					<Big lead="Your" accent="top 5" tail="this year" />
					<div className="grid grid-cols-3 gap-2">
						{RECAP.top5.slice(0, 3).map(({ key }) => (
							<Poster key={key} title={t(key)} width={96} />
						))}
					</div>
					<div className="grid grid-cols-3 gap-2">
						{RECAP.top5.slice(3).map(({ key }) => (
							<Poster key={key} title={t(key)} width={96} />
						))}
					</div>
				</div>
			),
		},
		{
			key: "further",
			body: (
				<div className="flex flex-1 flex-col justify-center gap-6">
					<Big lead="You went further:" accent={RECAP.newDecades.join(" and ")} />
					<p className="text-lg text-gray-200">
						Your first titles from those decades, and from{" "}
						<b className="text-white">{RECAP.newCountries.join(", ")}</b>.
					</p>
					<div className="flex gap-2">
						{["casablanca", "thirdMan", "pan"].map((k) => (
							<Poster key={k} title={t(k)} width={96} />
						))}
					</div>
				</div>
			),
		},
		{
			key: "surprise",
			body: (
				<div className="flex flex-1 flex-col justify-center gap-6">
					<Big
						lead="A"
						accent={`${RECAP.surprise.match}% match`}
						tail={`you gave a ${RECAP.surprise.score}`}
					/>
					<Poster title={surprise} width={170} />
					<p className="text-gray-300">Your happy surprise of the year: {surprise.title}.</p>
				</div>
			),
		},
		{
			key: "shows",
			body: (
				<div className="flex flex-1 flex-col justify-center gap-6">
					<Big accent={`${RECAP.finished} shows`} tail="seen to the last episode" />
					<div className="flex gap-2 overflow-hidden">
						{RECAP.finishedShows.slice(0, 4).map((k) => (
							<Poster key={k} title={t(k)} width={88} />
						))}
					</div>
				</div>
			),
		},
		{
			key: "people",
			body: (
				<div className="flex flex-1 flex-col justify-center gap-6">
					<Big lead="Your year" accent="together" />
					<WithPeople people={people} />
				</div>
			),
		},
		{
			key: "badges",
			body: (
				<div className="flex flex-1 flex-col justify-center gap-6">
					<Big accent={`${badges.length} badge steps`} tail="this year" />
					<ul className="grid grid-cols-3 gap-4">
						{badges.map((b) => (
							<li key={b.key} className="flex flex-col items-center gap-2 text-center">
								<BadgeMark badge={b} size={64} />
								<span className="text-xs font-semibold text-gray-100">{b.name}</span>
							</li>
						))}
					</ul>
				</div>
			),
		},
		{
			key: "card",
			body: (
				<div className="flex flex-1 flex-col items-center justify-center gap-5">
					<div className="w-full max-w-[17rem]">
						<Card
							design="podium"
							theme="royal"
							title={`My top 5 of ${RECAP.year}`}
							items={RECAP.top5.map(({ key, score }) => cardTitle(key, score))}
							maxHeight={380}
						/>
					</div>
					<PrimaryButton className="h-11 px-6 text-sm">Share your year</PrimaryButton>
				</div>
			),
		},
	]
}

export default function RecapCards({ people }: { people: People }) {
	const all = slides(people)
	const [at, setAt] = useState(0)
	const go = (step: number) => setAt((i) => Math.min(all.length - 1, Math.max(0, i + step)))
	return (
		<div className="flex justify-center px-4 pt-4 sm:pt-8">
			<CardFonts design="podium" />
			<StatsStyles />
			<div className="relative isolate flex h-[min(calc(100svh-19rem),720px)] min-h-[30rem] lg:h-[min(calc(100svh-12rem),720px)] w-full min-w-0 max-w-[420px] flex-col overflow-hidden rounded-3xl bg-linear-to-b from-gray-900 to-gray-950 ring-1 ring-white/10">
				<ol className="flex gap-1 px-4 pt-4" aria-label={`Card ${at + 1} of ${all.length}`}>
					{all.map((s, i) => (
						<li key={s.key} className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
							<span
								className="block h-full origin-left bg-white transition-transform duration-300"
								style={{ transform: `scaleX(${i <= at ? 1 : 0})` }}
							/>
						</li>
					))}
				</ol>
				<div className="relative flex-1">
					{all.map((s, i) => (
						<div
							key={s.key}
							aria-hidden={i !== at}
							className={`absolute inset-0 flex flex-col px-6 pt-4 pb-20 transition-[opacity,transform] duration-300 ease-out ${
								i === at
									? "translate-x-0 opacity-100"
									: i < at
										? "pointer-events-none -translate-x-6 opacity-0"
										: "pointer-events-none translate-x-6 opacity-0"
							}`}
						>
							{s.body}
						</div>
					))}
					{/* Tap zones: left third back, right two thirds forward (below the content's own buttons). */}
					{at < all.length - 1 && (
						<>
							<button
								type="button"
								aria-label="Previous card"
								onClick={() => go(-1)}
								className="absolute inset-y-0 left-0 z-10 w-1/3"
							/>
							<button
								type="button"
								aria-label="Next card"
								onClick={() => go(1)}
								className="absolute inset-y-0 right-0 z-10 w-2/3"
							/>
						</>
					)}
				</div>
				<div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between px-4 pb-4">
					<button
						type="button"
						onClick={() => go(-1)}
						disabled={at === 0}
						className="flex size-10 items-center justify-center rounded-full bg-white/[0.08] text-white ring-1 ring-white/15 disabled:opacity-30"
						aria-label="Previous card"
					>
						<ChevronLeftIcon className="size-5" />
					</button>
					<span className="text-xs text-gray-400 tabular-nums">
						{at + 1} / {all.length}
					</span>
					<button
						type="button"
						onClick={() => (at === all.length - 1 ? setAt(0) : go(1))}
						className="flex h-10 items-center gap-1 rounded-full bg-white/[0.08] px-4 text-sm font-bold text-white ring-1 ring-white/15"
					>
						{at === all.length - 1 ? "Start over" : "Next"}
						{at < all.length - 1 && <ChevronRightIcon className="size-5" />}
					</button>
				</div>
			</div>
		</div>
	)
}
