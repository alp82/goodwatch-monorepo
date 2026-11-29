// A trope outside the hand-written catalog: how each best-known title uses it leads (poster card beside its write-up,
// held back by default), GoodWatch's one-liner heads the page when written, a sidebar says what the trope is in TV Tropes' words and what it travels with, and a rail
// holds the titles without a write-up. Same parts as the curated trope page (TropePage.tsx).
import { Link } from "@remix-run/react"
import { useState } from "react"
import { type Address, familyPage, kindNoun } from "~/domain/browse/address"
import {
	type Example,
	type UncataloguedTropePageData,
	many,
	twistWords,
} from "~/domain/tropes/pages"
import { WRAP } from "~/ui/browse/base"
import { FOCUS, QUICK_T } from "~/ui/browse/motion"
import { PosterRail, TitleGrid } from "~/ui/browse/Posters"
import { NamePlate, TvTropesCredit, TwistTag } from "~/ui/browse/tropes/parts"
import { SpoilerScope, SpoilerSwitch, TextWithName, WriteUp } from "~/ui/browse/tropes/Spoiler"
import { LinkList } from "~/ui/browse/tropes/TropePage"
import { CAPTION } from "~/ui/eyebrow"
import { TitlePosterCard } from "~/ui/title-card/TitlePosterCard"

type To = (a: Address, extra?: Record<string, string | undefined>) => string

/** The accent of a trope without a group. */
const TINT = "#94a3b8"
const STEP = 8

function UseRow({ e, tint }: { e: Example; tint: string }) {
	const c = e.title.card
	return (
		<article className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-4 py-5 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-5">
			<div className="min-w-0">
				<TitlePosterCard card={c} posterPriority="lazy" />
			</div>
			<div className="min-w-0">
				<div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
					<Link
						to={e.title.to}
						prefetch="intent"
						className={`rounded-sm font-display text-lg font-bold text-white ${QUICK_T} hover:text-amber-300 ${FOCUS}`}
					>
						{c.title}
					</Link>
					{c.release_year && (
						<span className="text-sm text-gray-500 tabular-nums">{c.release_year}</span>
					)}
				</div>
				<TwistTag example={e} className="mt-1.5" />
				<WriteUp e={e} tint={tint} className="mt-2 text-[15px] leading-relaxed text-gray-200" />
			</div>
		</article>
	)
}

function WhatItIs({ data, noun }: { data: UncataloguedTropePageData; noun: string }) {
	const t = data.trope
	return (
		<section>
			<h2 className={CAPTION}>What it is</h2>
			<p className="mt-2 text-[15px] leading-relaxed text-gray-300">
				{t.opening ? (
					<TextWithName text={t.opening} label={t.label} crude={t.crude} />
				) : t.crude ? (
					"A storytelling device from TV Tropes."
				) : (
					`A storytelling device TV Tropes calls ${t.label}.`
				)}{" "}
				<a
					href={t.url}
					target="_blank"
					rel="noreferrer"
					className={`rounded-sm font-semibold whitespace-nowrap text-gray-300 underline decoration-white/20 underline-offset-2 hover:text-white ${FOCUS}`}
				>
					More on TV Tropes<span className="sr-only"> (opens in a new tab)</span>
				</a>
			</p>
			<p className="mt-3 text-sm text-gray-400">
				{t.n > 0 ? `${many(t.n)} well-known ${noun}` : `${many(t.count)} ${noun}`} ·{" "}
				{twistWords[data.twist]}
			</p>
		</section>
	)
}

export function UncataloguedTropePage({
	data,
	address,
	to,
}: {
	data: UncataloguedTropePageData
	address: Address
	to: To
}) {
	const t = data.trope
	const tint = t.color ?? TINT
	const noun = kindNoun(address.kind)
	const cases = data.examples
	const [count, setCount] = useState(STEP)
	const withWriteUps = new Set(cases.map((e) => e.title.card.key))
	const rest = data.titles.filter((x) => !withWriteUps.has(x.card.key))
	const seenWith = (
		<LinkList title="Often seen with" items={data.travels} kind={address.kind} to={to} />
	)
	return (
		<SpoilerScope>
			<div className="pb-28">
				<header className={`${WRAP} pt-6 pb-8 sm:pt-8`}>
					<Link
						to={to(familyPage(address.kind, "trope"))}
						className={`inline-flex rounded-sm text-xs font-bold tracking-[0.16em] text-gray-400 uppercase hover:text-white ${FOCUS}`}
					>
						Tropes
					</Link>
					<h1 className="mt-3">
						<NamePlate label={t.label} color={tint} crude={t.crude} size="lg" />
					</h1>
					{t.line && (
						<p className="mt-4 max-w-xl text-xl leading-snug text-gray-100 sm:text-2xl">{t.line}</p>
					)}
				</header>
				<div className={`${WRAP} grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-12`}>
					{/* On phones what the trope is comes first; on wide screens it sits beside the write-ups. */}
					<aside className="min-w-0 space-y-7 lg:sticky lg:top-40 lg:col-start-2 lg:row-start-1 lg:self-start">
						<WhatItIs data={data} noun={noun} />
						<div className="hidden lg:block">{seenWith}</div>
					</aside>
					<section
						aria-label="How each one uses it"
						className="min-w-0 lg:col-start-1 lg:row-start-1"
					>
						{cases.length ? (
							<>
								<div className="flex flex-wrap items-end justify-between gap-3">
									<div className="min-w-0">
										<h2 className="font-display text-2xl font-bold text-white">
											How each one uses it
										</h2>
										<p className="mt-1 text-[15px] text-gray-400">
											Write-ups can give away endings, so each stays hidden until you tap it.
										</p>
									</div>
									<SpoilerSwitch tint={tint} />
								</div>
								<ol className="mt-3 divide-y divide-white/[0.07] border-y border-white/[0.07]">
									{cases.slice(0, count).map((e) => (
										<li key={e.title.card.key}>
											<UseRow e={e} tint={tint} />
										</li>
									))}
								</ol>
								{count < cases.length && (
									<button
										type="button"
										onClick={() => setCount((n) => n + STEP)}
										className={`mt-4 rounded-full bg-white/[0.05] px-4 py-2 text-sm font-semibold text-gray-200 ring-1 ring-white/10 ${QUICK_T} hover:bg-white/10 hover:text-white ${FOCUS}`}
									>
										Show more
									</button>
								)}
							</>
						) : (
							<TitleGrid titles={data.titles.slice(0, 18)} />
						)}
					</section>
					<div className="lg:hidden">{seenWith}</div>
				</div>
				{cases.length > 0 && rest.length > 0 && (
					<div className={`${WRAP} mt-14`}>
						<PosterRail id="more" title={`More ${noun} with it`} titles={rest.slice(0, 30)} />
					</div>
				)}
				<div className={`${WRAP} mt-14`}>
					<TvTropesCredit
						href={t.url}
						ownLines={t.line !== null}
						className="border-t border-white/[0.07] pt-6"
					/>
				</div>
			</div>
		</SpoilerScope>
	)
}
