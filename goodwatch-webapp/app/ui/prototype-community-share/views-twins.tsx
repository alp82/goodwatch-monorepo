// PROTOTYPE - throwaway. The compatibility link (brief Q16): the card a member sends, the page their friend lands on,
// and the reveal after the friend scores five titles or signs up.
import { Link, useSearchParams } from "@remix-run/react"
import { type ReactNode, useState } from "react"
import { matchTier } from "~/domain/profile-taste"
import type { Score } from "~/server/scores.server"
import { PrimaryButton, primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Caption } from "~/ui/eyebrow"
import { PageTitle, SectionHeading } from "~/ui/heading"
import { DISPLAY } from "~/ui/my-pages/style"
import { matchColor } from "~/ui/profile/match"
import { Ring } from "~/ui/profile/taste/twins/kit"
import { CountUp } from "~/ui/profile/taste/twins/parts"
import { ScoreChoices } from "~/ui/scoring/ScoreChoices"
import {
	Avatar,
	AvatarStack,
	ChatPreview,
	CopyLink,
	FollowButton,
	Handle,
	MatchRow,
	Panel,
	Placement,
	Poster,
	ShareButtons,
	TierWord,
} from "./bits"
import { ASK_H, ASK_W, AskCard, PairCard } from "./cards"
import {
	FRIEND,
	ME,
	POPULAR,
	type People,
	RATE_TARGET,
	type ResultKey,
	SENDER,
	SENDER_LOVES,
	type Title,
	comparedWith,
	matchLink,
	ordinal,
	plural,
	revealFor,
	tierCounts,
} from "./data"

type Props = { people: People; layout: string; result: ResultKey }

const TIER_ORDER = [
	"Taste twins",
	"Like-minded",
	"Common ground",
	"Some overlap",
	"Different worlds",
] as const

/** "4 Taste twins, 9 Like-minded and 17 more": who compared, in words. */
function tierSentence(n: People) {
	const counts = tierCounts(n)
	const parts = TIER_ORDER.filter((t) => counts.get(t)).map((t) => `${counts.get(t)} ${t}`)
	if (parts.length <= 2) return parts.join(" and ")
	return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`
}

// ============================================================================================================
// 1. Sending: the member's own share panel
// ============================================================================================================

export function TwinsSend({ people, layout }: Props) {
	const look = layout === "ring" ? "ring" : "question"
	const rows = comparedWith(people)
	const shown = people === 30 ? rows.slice(0, 5) : rows
	return (
		<div>
			<Placement>Your own profile, under Compare tastes (also on the Taste page)</Placement>
			<div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-14">
				<div className="min-w-0">
					<Caption>Compare tastes</Caption>
					<PageTitle className="mt-1 text-3xl text-white sm:text-4xl">
						Who shares your taste?
					</PageTitle>
					<p className="mt-3 max-w-xl text-[15px] leading-relaxed text-gray-300">
						Send this link to a friend. They score 5 of your favorites and see how close your tastes
						are. You see their match too. No account needed to try it.
					</p>
					<div className="mt-6 flex flex-col gap-3">
						<CopyLink url={matchLink(ME.handle)} />
						<ShareButtons save={false} />
					</div>

					<div className="mt-10">
						<SectionHeading size="group">
							{people === 0
								? "Nobody has compared yet"
								: `${plural(people, "person", "people")} compared`}
						</SectionHeading>
						{people === 0 ? (
							<p className="mt-2 max-w-xl text-sm text-gray-400">
								Send it to the one friend you always argue with about movies. Their match shows up
								here.
							</p>
						) : (
							<>
								{people >= 3 && (
									<p className="mt-1 text-sm text-gray-400">{tierSentence(people)}</p>
								)}
								<ul className="mt-2 max-w-xl divide-y divide-white/[0.06]">
									{shown.map(({ member }) => (
										<MatchRow key={member.handle} member={member} />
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
						)}
					</div>
				</div>
				<div className="lg:pt-8">
					<ChatPreview
						w={ASK_W}
						h={ASK_H}
						card={<AskCard sender={ME} loves={SENDER_LOVES} look={look} />}
						title={
							look === "ring"
								? "Are we Taste twins? · @rosa on GoodWatch"
								: "How close is your taste to @rosa's?"
						}
						description="Score 5 of @rosa's favorites and see your match."
						url={matchLink(ME.handle)}
					/>
				</div>
			</div>
		</div>
	)
}

// ============================================================================================================
// 2. Landing: what the friend sees
// ============================================================================================================

function SenderHead({ people }: { people: People }) {
	const rows = comparedWith(people)
	const twins = rows.filter((r) => r.tier === "Taste twins").length
	return (
		<div className="flex items-start gap-4">
			<Avatar member={SENDER} size="md" />
			<div className="min-w-0">
				<PageTitle className="text-2xl leading-tight text-white sm:text-4xl">
					How close is your taste to <span className="text-amber-300">@{SENDER.handle}</span>'s?
				</PageTitle>
				<div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-300">
					{people === 0 && <span>Be the first to compare with @{SENDER.handle}.</span>}
					{people === 1 && (
						<span>
							<Handle handle={rows[0].member.handle} /> compared:{" "}
							<span style={{ color: matchColor(rows[0].member.match) }} className="font-semibold">
								{rows[0].tier}
							</span>
						</span>
					)}
					{people > 1 && (
						<>
							<AvatarStack members={rows.map((r) => r.member)} max={4} />
							<span>
								{people} people compared
								{twins > 0 && (
									<>
										, {twins} {twins === 1 ? "is a" : "are"}{" "}
										<span className="font-semibold" style={{ color: matchColor(92) }}>
											Taste {twins === 1 ? "twin" : "twins"}
										</span>
									</>
								)}
							</span>
						</>
					)}
				</div>
			</div>
		</div>
	)
}

/** Just the numbers: the site's ten score keys without the word row, for a list of titles to score in a row. */
function ScoreKeys({ value, onPick }: { value: Score | null; onPick: (s: Score) => void }) {
	return (
		<ScoreChoices
			value={value}
			hot={null}
			className="max-w-md"
			renderChoice={(c) =>
				c.kind === "level" ? null : (
					<button
						key={c.id}
						type="button"
						aria-label={c.label}
						aria-pressed={c.selected}
						onClick={() => onPick(c.score)}
						style={c.style}
						className="flex h-9 items-center justify-center rounded-md text-sm font-bold text-white tabular-nums transition-[background-color,transform] active:scale-95"
					>
						{c.children}
					</button>
				)
			}
		/>
	)
}

const senderScore = (t: Title) => (t.key === "dune2" || t.key === "slowHorses" ? 9 : 10)

function RateFive({ onDone }: { onDone: () => void }) {
	const [titles, setTitles] = useState<Title[]>(SENDER_LOVES)
	const [scores, setScores] = useState<Record<string, Score>>({})
	const [swaps, setSwaps] = useState(0)
	const done = Object.keys(scores).length
	const ready = done >= RATE_TARGET
	return (
		<div className="mt-8 grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
			<div className="flex flex-col items-center gap-3 lg:sticky lg:top-24 lg:self-start">
				<Ring
					p={(Math.min(done, RATE_TARGET) / RATE_TARGET) * 100}
					color="#fbbf24"
					size={168}
					stroke={6}
					still
				>
					<span className={`${DISPLAY} text-4xl text-white tabular-nums`}>
						{Math.min(done, RATE_TARGET)}
						<span className="text-xl text-gray-400">/{RATE_TARGET}</span>
					</span>
				</Ring>
				<p className="text-center text-sm text-gray-300">
					{ready
						? "That's enough to compare."
						: `Score ${RATE_TARGET - done} more to see your match`}
				</p>
				<button
					type="button"
					disabled={!ready}
					onClick={onDone}
					className={`${primaryButtonClass("pill")} h-11 w-56 text-base transition-opacity disabled:opacity-40`}
				>
					See our match
				</button>
				<p className="text-center text-xs text-gray-500">
					Your scores stay on this device until you sign up.
				</p>
			</div>
			<ol className="flex flex-col gap-3">
				{titles.map((t, i) => {
					const mine = scores[t.key] ?? null
					return (
						<li
							key={t.key}
							className="cs-in flex gap-4 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10 sm:p-4"
						>
							<Poster title={t} width={56} />
							<div className="min-w-0 flex-1">
								<div className="flex flex-wrap items-baseline justify-between gap-x-3">
									<p className="font-semibold text-white">
										{t.title} <span className="font-normal text-gray-400">{t.year}</span>
									</p>
									{mine != null ? (
										<p className="cs-in text-sm text-gray-300">
											@{SENDER.handle} gave it{" "}
											<span className="font-bold text-white">{senderScore(t)}</span>
										</p>
									) : (
										<button
											type="button"
											onClick={() => {
												const next = POPULAR[swaps % POPULAR.length]
												setSwaps(swaps + 1)
												setTitles(titles.map((x, j) => (j === i ? next : x)))
											}}
											className="text-sm font-semibold text-gray-400 hover:text-white"
										>
											Haven't seen it
										</button>
									)}
								</div>
								<div className="mt-2">
									<ScoreKeys value={mine} onPick={(s) => setScores({ ...scores, [t.key]: s })} />
								</div>
							</div>
						</li>
					)
				})}
			</ol>
		</div>
	)
}

function Mystery({ children }: { children: ReactNode }) {
	return (
		<div className="flex aspect-[2/3] w-20 items-center justify-center rounded-lg text-2xl font-black text-gray-500 ring-1 ring-white/15 ring-inset sm:w-24">
			{children}
		</div>
	)
}

function SignUpFirst() {
	const [, setParams] = useSearchParams()
	return (
		<div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-12">
			<Panel className="flex flex-col items-center gap-5 py-8 text-center">
				<div className="flex items-center gap-3" aria-hidden>
					<Avatar member={SENDER} size="md" />
					<Ring p={0} color="#fbbf24" size={110} stroke={6} still>
						<span className={`${DISPLAY} text-4xl text-amber-300`}>?</span>
					</Ring>
					<span className="flex size-16 items-center justify-center rounded-full text-sm font-bold text-gray-300 border-2 border-dashed border-white/40">
						You
					</span>
				</div>
				<ul className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-sm font-semibold">
					{TIER_ORDER.map((t, i) => (
						<li key={t} style={{ color: matchColor([95, 82, 67, 52, 30][i]) }}>
							{t}
						</li>
					))}
				</ul>
				<div className="flex flex-col items-center gap-2">
					<PrimaryButton
						to="#"
						className="inline-flex h-11 w-64 items-center justify-center text-base"
					>
						Sign up to see our match
					</PrimaryButton>
					<p className="text-sm text-gray-400">
						Have an account?{" "}
						<Link to="#" className="font-semibold text-amber-300 hover:text-amber-200">
							Sign in
						</Link>
					</p>
				</div>
				<button
					type="button"
					onClick={() =>
						setParams(
							(p) => {
								p.set("layout", "rate")
								return p
							},
							{ replace: true, preventScrollReset: true },
						)
					}
					className="text-sm font-semibold text-gray-300 underline decoration-white/30 underline-offset-4 hover:text-white"
				>
					Or score 5 titles as a guest
				</button>
			</Panel>
			<div>
				<SectionHeading size="group">What you'll see</SectionHeading>
				<ul className="mt-4 flex flex-col gap-5">
					<li>
						<p className="font-semibold text-white">Your match with @{SENDER.handle}</p>
						<p className="text-sm text-gray-400">
							From Different worlds to Taste twins, and how many people got closer.
						</p>
					</li>
					<li>
						<p className="font-semibold text-white">The titles you both love</p>
						<div className="mt-2 flex gap-2" aria-hidden>
							<Mystery>?</Mystery>
							<Mystery>?</Mystery>
							<Mystery>?</Mystery>
						</div>
					</li>
					<li>
						<p className="font-semibold text-white">@{SENDER.handle}'s 10s you haven't seen</p>
						<p className="text-sm text-gray-400">Picked for your side of the taste you share.</p>
					</li>
				</ul>
			</div>
		</div>
	)
}

export function TwinsLanding({ people, layout }: Props) {
	const [, setParams] = useSearchParams()
	const toReveal = () =>
		setParams(
			(p) => {
				p.set("v", "twins-reveal")
				p.delete("layout")
				return p
			},
			{ replace: false },
		)
	return (
		<div>
			<Placement>goodwatch.app/u/rosa/match, opened by a friend who isn't signed in</Placement>
			<SenderHead people={people} />
			{layout === "signup" ? <SignUpFirst /> : <RateFive onDone={toReveal} />}
		</div>
	)
}

// ============================================================================================================
// 3. Reveal
// ============================================================================================================

function rankLine(people: People, percent: number) {
	const closer = comparedWith(people).filter((r) => r.member.match > percent).length
	if (people === 0) return `You're the first to compare with @${SENDER.handle}.`
	if (closer === 0)
		return `The closest match @${SENDER.handle} has. ${plural(people, "other")} compared.`
	return `${ordinal(closer + 1)} closest of ${people + 1} people who compared with @${SENDER.handle}.`
}

function RevealHero({
	result,
	people,
	big = false,
}: {
	result: ResultKey
	people: People
	big?: boolean
}) {
	const r = revealFor(result)
	const color = matchColor(r.percent)
	return (
		<div className="flex flex-col items-center text-center">
			<div className="flex items-center gap-3 sm:gap-5">
				<span className="rounded-full ring-2 ring-amber-400/70 ring-offset-2 ring-offset-gray-950">
					<Avatar member={SENDER} size="md" />
				</span>
				<Ring
					key={result}
					p={r.percent}
					color={color}
					size={big ? 180 : 140}
					stroke={7}
					still={false}
				>
					<span className={`${DISPLAY} tabular-nums`} style={{ color, fontSize: big ? 56 : 44 }}>
						<CountUp to={r.percent} still={false} />
						<span style={{ fontSize: big ? 28 : 22 }}>%</span>
					</span>
				</Ring>
				<span className="rounded-full ring-2 ring-white/70 ring-offset-2 ring-offset-gray-950">
					<Avatar member={FRIEND} size="md" />
				</span>
			</div>
			<TierWord
				key={`w-${result}`}
				percent={r.percent}
				className="cs-pop mt-5 block text-4xl sm:text-6xl"
			/>
			<p className="mt-3 text-lg text-gray-200">{r.line}</p>
			<p className="mt-1 text-sm text-gray-400">{rankLine(people, r.percent)}</p>
		</div>
	)
}

function BothLove({ result }: { result: ResultKey }) {
	const r = revealFor(result)
	return (
		<div>
			<SectionHeading size="group">You both love</SectionHeading>
			<div className="mt-3 flex flex-wrap gap-2">
				{r.both.map((t) => (
					<Poster key={t.key} title={t} width={88} />
				))}
			</div>
		</div>
	)
}

function Split({ result }: { result: ResultKey }) {
	const { split } = revealFor(result)
	return (
		<div>
			<SectionHeading size="group">Your biggest split</SectionHeading>
			<div className="mt-3 flex items-center gap-4">
				<Poster title={split.title} width={104} />
				<div className="text-[15px] text-gray-200">
					<p className="font-semibold text-white">{split.title.title}</p>
					<p className="mt-1">
						@{SENDER.handle} gave it <b>{split.theirs}</b>, you gave it <b>{split.yours}</b>.
					</p>
					<p className="mt-1 text-sm text-gray-400">Something to talk about.</p>
				</div>
			</div>
		</div>
	)
}

function ForYou({ result }: { result: ResultKey }) {
	const r = revealFor(result)
	return (
		<div>
			<SectionHeading size="group">@{SENDER.handle}'s 10s you haven't seen</SectionHeading>
			<div className="mt-3 flex flex-wrap gap-3">
				{r.forYou.map((t) => (
					<Poster key={t.key} title={t} width={104} />
				))}
			</div>
		</div>
	)
}

function ShareBack({ result }: { result: ResultKey }) {
	const r = revealFor(result)
	return (
		<div className="grid gap-8 lg:grid-cols-2">
			<div>
				<SectionHeading size="group">Send it back</SectionHeading>
				<p className="mt-1 text-sm text-gray-400">
					The card for the two of you, and your own link, so your friends can compare with you.
				</p>
				<div className="mt-4 flex flex-col gap-3">
					<ShareButtons share="Share our card" />
					<CopyLink url={matchLink(FRIEND.handle)} primary={false} />
				</div>
				<div className="mt-5 flex items-center gap-3">
					<FollowButton handle={SENDER.handle} />
					<p className="text-sm text-gray-400">
						Follow each other and you're friends on GoodWatch.
					</p>
				</div>
			</div>
			<ChatPreview
				w={ASK_W}
				h={ASK_H}
				card={<PairCard a={SENDER} b={FRIEND} reveal={r} />}
				title={`@${SENDER.handle} and @${FRIEND.handle}: ${matchTier(r.percent)}`}
				description={`${r.percent}% taste match on GoodWatch. ${r.line}`}
				url={matchLink(SENDER.handle)}
				note="Our card in a chat"
			/>
		</div>
	)
}

const STEPS = ["Our match", "Both love", "The split", "Share"] as const

function RevealSteps({ result, people }: { result: ResultKey; people: People }) {
	const [step, setStep] = useState(0)
	return (
		<div className="mx-auto max-w-2xl">
			<div className="mb-6 flex gap-1.5" aria-hidden>
				{STEPS.map((s, i) => (
					<span key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
						<span
							className="block h-full origin-left bg-amber-400 transition-transform duration-300"
							style={{ transform: `scaleX(${i <= step ? 1 : 0})` }}
						/>
					</span>
				))}
			</div>
			<div key={step} className="cs-in min-h-[26rem]">
				{step === 0 && <RevealHero result={result} people={people} big />}
				{step === 1 && (
					<div className="flex flex-col items-center gap-6 text-center">
						<BothLove result={result} />
						<ForYou result={result} />
					</div>
				)}
				{step === 2 && (
					<div className="flex justify-center">
						<Split result={result} />
					</div>
				)}
				{step === 3 && <ShareBack result={result} />}
			</div>
			<div className="mt-8 flex items-center justify-between">
				<button
					type="button"
					onClick={() => setStep(Math.max(0, step - 1))}
					className={`h-10 rounded-full px-4 text-sm font-bold text-gray-300 hover:text-white ${step === 0 ? "invisible" : ""}`}
				>
					Back
				</button>
				<span className="text-sm text-gray-500">{STEPS[step]}</span>
				<button
					type="button"
					onClick={() => setStep(Math.min(STEPS.length - 1, step + 1))}
					className={`${primaryButtonClass("pill")} h-10 w-28 text-sm ${step === STEPS.length - 1 ? "invisible" : ""}`}
				>
					Next
				</button>
			</div>
		</div>
	)
}

export function TwinsReveal({ people, layout, result }: Props) {
	return (
		<div>
			<Placement>
				Right after the friend scores 5 titles or signs up (here as @{FRIEND.handle})
			</Placement>
			{layout === "steps" ? (
				<RevealSteps key={result} result={result} people={people} />
			) : (
				<div className="flex flex-col gap-12">
					<RevealHero result={result} people={people} />
					<div className="grid gap-10 md:grid-cols-3">
						<BothLove result={result} />
						<Split result={result} />
						<ForYou result={result} />
					</div>
					<ShareBack result={result} />
				</div>
			)}
		</div>
	)
}
