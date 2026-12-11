// PROTOTYPE - throwaway. Variant "Year recap as one page": your 2026 in the /stats page's chapter frame (numbered
// kicker, a sentence heading with one amber number), ending on a share card of your year's top 5.
import { useRef } from "react"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Kicker } from "~/ui/eyebrow"
import { PageTitle } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { CardFonts } from "~/ui/share-card/ScaledCard"
import { Amber, B, Block, Chapter, FactTile, StatsStyles, useRise } from "~/ui/stats/parts"
import { BADGES, type People, RECAP, YOU, cardTitle, followed, t } from "../data"
import { BadgeMark, Card, Face, FaceStack, Poster, Quiet } from "../kit"

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
]

export function Months() {
	const max = Math.max(...RECAP.months)
	return (
		<ol
			className="grid h-36 max-w-3xl grid-cols-12 items-end gap-1.5 sm:gap-3"
			aria-label="Titles seen each month"
		>
			{RECAP.months.map((n, i) => (
				<li key={MONTHS[i]} className="flex h-full flex-col items-center justify-end gap-1.5">
					<span className="text-[11px] text-gray-400 tabular-nums">{n}</span>
					<span
						className={`stats-grow w-full origin-bottom rounded-t-md ${n === max ? "bg-amber-400" : "bg-white/20"}`}
						style={{ height: `${(n / max) * 100}%` }}
					/>
					<span className="text-[11px] text-gray-500">{MONTHS[i].charAt(0)}</span>
				</li>
			))}
		</ol>
	)
}

export function WithPeople({ people }: { people: People }) {
	const following = followed(people)
	const shared = t(RECAP.shared)
	if (following.length === 0)
		return (
			<Quiet>
				You didn't follow anyone this year. Follow a few people and next year's recap shows what you
				watched together and whose taste came closest.
			</Quiet>
		)
	if (following.length === 1) {
		const m = following[0]
		return (
			<div className="flex flex-wrap items-center gap-4 rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/10">
				<Face handle={m.handle} color={m.color} />
				<p className="min-w-0 flex-1 text-sm text-gray-200">
					You and <b className="text-white">@{m.handle}</b> both scored <B>38</B> titles this year.
					You agreed most on <b className="text-white">{shared.title}</b> (both a 9) and least on{" "}
					<b className="text-white">FROM</b> (your 4, their 9).
				</p>
				<Poster title={shared} width={64} />
			</div>
		)
	}
	const many = following.length >= 30
	return (
		<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
			<div className="flex items-center gap-4 rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/10">
				<Poster title={shared} width={64} />
				<div className="min-w-0">
					<p className="text-sm text-gray-200">
						<b className="text-white">{shared.title}</b> was the title most of you saw: you and{" "}
						<B>{many ? 17 : following.length}</B>{" "}
						{many
							? "people you follow"
							: following.length === 1
								? "person you follow"
								: "people you follow"}
						.
					</p>
					<div className="mt-2">
						<FaceStack people={following.slice(0, many ? 17 : following.length)} max={5} />
					</div>
				</div>
			</div>
			<div className="flex items-center gap-4 rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/10">
				<Face handle={following[0].handle} color={following[0].color} />
				<p className="min-w-0 text-sm text-gray-200">
					Closest taste this year: <b className="text-white">@{following[0].handle}</b>,{" "}
					<span className="text-amber-300">Taste twins</span> over 41 titles you both scored.
				</p>
			</div>
		</div>
	)
}

export default function RecapPage({ people }: { people: People }) {
	useRise()
	const cardRef = useRef<HTMLElement>(null)
	const busiest = RECAP.months.indexOf(Math.max(...RECAP.months))
	const surprise = t(RECAP.surprise.key)
	const badges = BADGES.filter((b) => RECAP.badgesThisYear.includes(b.key))
	return (
		<div className={`${WRAP} flex flex-col gap-16 pt-8 sm:pt-12`}>
			<StatsStyles />
			<CardFonts design="podium" />
			<header className="flex flex-col gap-4">
				<Kicker>
					Your {RECAP.year} · @{YOU.handle}
				</Kicker>
				<PageTitle className="max-w-4xl text-4xl leading-tight text-white sm:text-6xl">
					<span className="font-light text-gray-300">You saw </span>
					<span className="text-amber-400">{RECAP.scored} titles</span>
					<span className="font-light text-gray-300">
						{" "}
						this year and went further back than ever.
					</span>
				</PageTitle>
				<div className="flex flex-wrap gap-3">
					<PrimaryButton
						className="h-10 px-5 text-sm"
						onClick={() => cardRef.current?.scrollIntoView({ behavior: "smooth" })}
					>
						Share your year
					</PrimaryButton>
				</div>
			</header>

			<Chapter
				id="much"
				n={1}
				name="How much"
				lead="That's"
				accent={`${RECAP.hours} hours`}
				tail="of watching"
			>
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
					<FactTile label="Titles scored" value={String(RECAP.scored)} />
					<FactTile label="Movies" value={String(RECAP.movies)} />
					<FactTile label="Shows" value={String(RECAP.shows)} />
					<FactTile label="Shows finished" value={String(RECAP.finished)} />
				</div>
				<Block title="Month by month" line={`${MONTHS[busiest]} was your busiest month.`}>
					<Months />
				</Block>
			</Chapter>

			<Chapter id="loved" n={2} name="What you loved" lead="Your" accent="top 5" tail="of the year">
				<div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none]">
					{RECAP.top5.map(({ key }) => (
						<Poster key={key} title={t(key)} width={150} />
					))}
				</div>
				<p className="text-sm text-gray-400">{RECAP.scoreWords}</p>
			</Chapter>

			<Chapter
				id="moved"
				n={3}
				name="How your taste moved"
				lead="Your taste grew in"
				accent={`${RECAP.grew.length} genres`}
			>
				<div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-2">
					<Block title="More than last year">
						<ul className="flex flex-col gap-3">
							{RECAP.grew.map((g) => (
								<li
									key={g.genre}
									className="flex items-baseline justify-between gap-4 border-b border-white/5 pb-2 text-sm"
								>
									<span className="font-semibold text-white">{g.genre}</span>
									<span className="text-gray-400 tabular-nums">
										{g.from} → <Amber>{g.to}</Amber> titles
									</span>
								</li>
							))}
						</ul>
						<p className="text-sm text-gray-300">
							First titles from the <B>{RECAP.newDecades.join(" and ")}</B>, and from{" "}
							<B>{RECAP.newCountries.join(", ")}</B>.
						</p>
					</Block>
					<Block title="Your happy surprise">
						<div className="flex items-center gap-4">
							<Poster title={surprise} width={120} />
							<p className="text-sm text-gray-200">
								<b className="text-white">{surprise.title}</b> was only a{" "}
								<B>{RECAP.surprise.match}%</B> match for you. You gave it a{" "}
								<Amber>{RECAP.surprise.score}</Amber>.
							</p>
						</div>
					</Block>
				</div>
			</Chapter>

			<Chapter
				id="shows"
				n={4}
				name="Shows"
				lead="You saw"
				accent={`${RECAP.finished} shows`}
				tail="through to the end"
			>
				<div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none]">
					{RECAP.finishedShows.map((k) => (
						<Poster key={k} title={t(k)} width={120} />
					))}
				</div>
			</Chapter>

			<Chapter id="people" n={5} name="People you follow" lead="Your year" accent="together">
				<WithPeople people={people} />
			</Chapter>

			<Chapter
				id="badges"
				n={6}
				name="Badges"
				lead="You earned"
				accent={`${badges.length} badge steps`}
				tail="this year"
			>
				<ul className="flex flex-wrap gap-x-6 gap-y-4">
					{badges.map((b) => (
						<li key={b.key} className="flex w-24 flex-col items-center gap-2 text-center">
							<BadgeMark badge={b} size={64} />
							<span className="text-xs font-semibold text-gray-100">{b.name}</span>
						</li>
					))}
				</ul>
			</Chapter>

			<section
				ref={cardRef}
				aria-labelledby="year-card-h"
				className="flex scroll-mt-24 flex-col items-start gap-4 border-t border-white/10 pt-10"
			>
				<PageTitle as="h2" id="year-card-h" className="text-2xl text-white sm:text-3xl">
					Your year card
				</PageTitle>
				<p className="text-sm text-gray-400">
					A share list card of your top 5. Anyone who opens it sees your recap and can make their
					own.
				</p>
				<div className="w-full max-w-sm">
					<Card
						design="podium"
						theme="royal"
						title={`My top 5 of ${RECAP.year}`}
						items={RECAP.top5.map(({ key, score }) => cardTitle(key, score))}
					/>
				</div>
				<PrimaryButton className="h-10 px-5 text-sm">Share card</PrimaryButton>
			</section>
		</div>
	)
}
