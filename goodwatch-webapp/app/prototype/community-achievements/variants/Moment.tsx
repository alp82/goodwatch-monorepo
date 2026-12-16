// PROTOTYPE - throwaway. Variant "The moment you earn one": a short scoring list (the Quick list's rows and score
// keys) three titles away from a badge step. Score them: the taste bar lights amber the way a milestone does, a toast
// names the badge, and its card is one press away. Below, how the people who follow you would see it.
import { FingerPrintIcon } from "@heroicons/react/20/solid"
import { useCallback, useState } from "react"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Caption } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import type { Score } from "~/server/scores.server"
import { ScoreStrip } from "~/ui/scoring/ScoreStrip"
import { WRAP } from "~/ui/my-pages/style"
import { CardFonts } from "~/ui/share-card/ScaledCard"
import { Segmented } from "~/ui/selection/Segmented"
import { BADGES, type People, YOU, cardTitle, followed, t } from "../data"
import { BadgeMark, Card, EarnedToast, Face, FaceStack, Poster, Quiet } from "../kit"

const ROWS = [
	{ key: "conan", match: 56 },
	{ key: "midsomer", match: 54 },
	{ key: "blows", match: 58 },
]
const START = 22
const STEP = 25
type Kind = "toast" | "bar"

export default function Moment({ people }: { people: People }) {
	const base = BADGES.find((b) => b.key === "chances")
	if (!base) throw new Error("badge")
	const [scores, setScores] = useState<Record<string, number>>({})
	const [toast, setToast] = useState(false)
	const [card, setCard] = useState(false)
	const [kind, setKind] = useState<Kind>("toast")
	const have = START + Object.keys(scores).length
	const landed = have >= STEP
	const badge = { ...base, have }
	const close = useCallback(() => setToast(false), [])
	const followers = followed(people)

	const pick = (key: string, n: number) => {
		const next = { ...scores, [key]: n }
		setScores(next)
		if (START + Object.keys(next).length === STEP && !landed && kind === "toast") setToast(true)
	}
	const reset = () => {
		setScores({})
		setToast(false)
		setCard(false)
	}

	return (
		<div className={`${WRAP} flex flex-col gap-10 pt-6 sm:pt-10`}>
			<CardFonts design="tickets" />
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<PageTitle className="text-3xl text-white sm:text-4xl">Outside your usual</PageTitle>
					<p className="mt-1 text-sm text-gray-400">
						Titles GoodWatch matched to you at 50–59%. Score the ones you've seen.
					</p>
				</div>
				<Segmented<Kind>
					label="How the moment shows"
					value={kind}
					onChange={(k) => {
						setKind(k)
						reset()
					}}
					options={[
						{ key: "toast", label: "Toast and bar" },
						{ key: "bar", label: "Bar only" },
					]}
				/>
			</div>

			{/* The taste bar, as the Quick list's TasteStrip: amber when a step lands. */}
			<div className="relative isolate flex h-14 min-w-0 items-center gap-3 overflow-hidden rounded-full bg-white/[0.03] pr-4 pl-2 ring-1 ring-white/10">
				<span
					aria-hidden
					className={`absolute inset-0 -z-10 bg-linear-to-r from-amber-400/25 via-amber-400/10 to-amber-400/[0.04] ring-1 ring-amber-400/50 ring-inset transition-opacity duration-500 ${landed ? "opacity-100" : "opacity-0"}`}
				/>
				{landed ? (
					<BadgeMark badge={badge} size={40} ring={false} tone="new" />
				) : (
					<span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-gray-400">
						<FingerPrintIcon className="size-5" aria-hidden />
					</span>
				)}
				<span
					key={landed ? "lit" : "calm"}
					className={`flex min-w-0 flex-1 flex-col leading-tight ${landed ? "score-ack-enter" : ""}`}
				>
					<span
						className={`truncate text-sm font-extrabold ${landed ? "text-amber-100" : "text-gray-100"}`}
					>
						{landed ? `Took a chance: ${STEP} titles` : `${STEP - have} more for Took a chance`}
					</span>
					<span className={`truncate text-xs ${landed ? "text-amber-200/80" : "text-gray-400"}`}>
						{landed
							? "New badge step. Low scores count too."
							: `${have} of ${STEP} titles outside your usual scored`}
					</span>
				</span>
				{landed && !card && (
					<button
						type="button"
						onClick={() => setCard(true)}
						className="shrink-0 text-sm font-bold text-amber-300 hover:text-amber-200 max-sm:hidden"
					>
						Make a card
					</button>
				)}
			</div>

			<ul className="flex flex-col divide-y divide-white/10">
				{ROWS.map((r) => {
					const x = t(r.key)
					return (
						<li
							key={r.key}
							className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:gap-5"
						>
							<div className="flex min-w-0 flex-1 items-center gap-3">
								<Poster title={x} width={56} />
								<div className="min-w-0">
									<p className="truncate font-semibold text-white">{x.title}</p>
									<p className="text-sm text-gray-400">
										{x.year} · {x.genre} · {r.match}% match
									</p>
								</div>
							</div>
							<div className="w-full sm:w-80">
								<ScoreStrip
									size="compact"
									value={(scores[r.key] ?? null) as Score | null}
									gw={x.gw ? Math.round(x.gw / 10) : null}
									onPick={(n) => pick(r.key, n)}
									label={`Your score for ${x.title}`}
								/>
							</div>
						</li>
					)
				})}
			</ul>
			{Object.keys(scores).length > 0 && (
				<button
					type="button"
					onClick={reset}
					className="-mt-6 w-fit text-sm text-gray-400 underline-offset-2 hover:text-white hover:underline"
				>
					Start over
				</button>
			)}

			{card && (
				<section aria-labelledby="card-h" className="score-ack-enter flex flex-col gap-3">
					<SectionHeading id="card-h" size="group">
						Your badge card
					</SectionHeading>
					<p className="text-sm text-gray-400">
						The share list card, filled with the last five titles that earned it. Anyone who opens
						it lands on your profile.
					</p>
					<div className="w-full max-w-sm">
						<Card
							design="tickets"
							theme="emerald"
							title={`Took a chance: ${STEP} titles outside my usual`}
							items={["blows", "midsomer", "conan", "separation", "from"].map((k) => cardTitle(k))}
						/>
					</div>
					<PrimaryButton className="h-10 w-fit px-5 text-sm">Share card</PrimaryButton>
				</section>
			)}

			<section aria-labelledby="seen-by-h" className="flex flex-col gap-3">
				<Caption as="h2" id="seen-by-h">
					What people who follow you see
				</Caption>
				{followers.length === 0 ? (
					<Quiet>
						Nobody follows you yet, so only you see this moment. It stays on your Badges tab.
					</Quiet>
				) : (
					<div className="flex items-start gap-3 rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/10">
						<Face handle={YOU.handle} color={YOU.color} />
						<div className="min-w-0 flex-1">
							<p className="text-sm text-gray-200">
								<b className="text-white">@{YOU.handle}</b> reached{" "}
								<b className="text-white">Took a chance, {STEP} titles</b>
								{landed ? " just now" : " (after the third score)"}
							</p>
							<p className="mt-0.5 text-xs text-gray-400">
								In the activity of{" "}
								{followers.length === 1
									? `@${followers[0].handle}`
									: `${followers.length} people who follow you`}
								. One line, no notification.
							</p>
							<div className="mt-3 flex gap-2">
								{["separation", "conan", "midsomer"].map((k) => (
									<Poster key={k} title={t(k)} width={56} />
								))}
							</div>
						</div>
						<span className="hidden sm:block">
							<FaceStack people={followers} max={4} />
						</span>
					</div>
				)}
			</section>

			<EarnedToast
				badge={badge}
				words={`${STEP} titles outside your usual. Next step at 100.`}
				open={toast}
				onClose={close}
			>
				<div className="mt-1.5 flex gap-3 text-xs font-bold">
					<button
						type="button"
						className="text-amber-300 hover:text-amber-200"
						onClick={() => {
							setCard(true)
							setToast(false)
						}}
					>
						Make a card
					</button>
					<span className="text-amber-100/70">See your badges</span>
				</div>
			</EarnedToast>
		</div>
	)
}
