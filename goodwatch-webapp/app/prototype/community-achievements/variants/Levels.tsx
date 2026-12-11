// PROTOTYPE - throwaway. Variant "Levels and XP": the same badges, plus a level that every taste-useful action feeds.
// The level rides on the profile picture as a ring; the tab shows what earned XP lately and the rules with their caps.
import { Caption } from "~/ui/eyebrow"
import { SectionHeading } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { SectionHead } from "~/ui/profile/taste/parts"
import { BADGES, type People, XP_LATELY, XP_RULES, YOU, followed, isEarned, t } from "../data"
import { BadgeMark, Face, Poster, ProfileTop, Quiet } from "../kit"

function LevelRing({ size = 112 }: { size?: number }) {
	const stroke = size / 18
	const r = (size - stroke) / 2
	const c = 2 * Math.PI * r
	const part = (YOU.xp - YOU.levelFrom) / (YOU.levelTo - YOU.levelFrom)
	return (
		<span
			className="relative inline-flex shrink-0 items-center justify-center"
			style={{ width: size, height: size }}
		>
			<svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
				<circle
					cx={size / 2}
					cy={size / 2}
					r={r}
					fill="none"
					stroke="rgba(255,255,255,.12)"
					strokeWidth={stroke}
				/>
				<circle
					cx={size / 2}
					cy={size / 2}
					r={r}
					fill="none"
					stroke="#fbbf24"
					strokeWidth={stroke}
					strokeLinecap="round"
					strokeDasharray={`${part * c} ${c}`}
				/>
			</svg>
			<Face handle={YOU.handle} color={YOU.color} size="md" />
			<span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-black whitespace-nowrap text-gray-950 ring-2 ring-gray-950 tabular-nums">
				Level {YOU.level}
			</span>
		</span>
	)
}

export default function Levels({ people }: { people: People }) {
	const following = followed(people)
	const left = YOU.levelTo - YOU.xp
	const part = (YOU.xp - YOU.levelFrom) / (YOU.levelTo - YOU.levelFrom)
	const board = [
		...following.map((m) => ({ handle: m.handle, color: m.color, level: m.level, you: false })),
		{ handle: YOU.handle, color: YOU.color, level: YOU.level, you: true },
	]
		.sort((a, z) => z.level - a.level)
		.slice(0, 8)
	return (
		<div>
			<ProfileTop
				avatar={<LevelRing size={96} />}
				line={
					<>
						Level {YOU.level} · {left.toLocaleString("en-US")} XP to level {YOU.level + 1}
						<span className="mx-2 text-gray-600">·</span>
						<b className="font-bold text-gray-100">{YOU.seen}</b> seen
					</>
				}
			/>
			<div
				className={`${WRAP} mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]`}
			>
				<div className="flex flex-col gap-12">
					<section aria-labelledby="level-h" className="flex flex-col gap-4">
						<SectionHead
							id="level-h"
							lead="You're at level"
							accent={String(YOU.level)}
							sub={`${YOU.xp.toLocaleString("en-US")} XP in all. ${left.toLocaleString("en-US")} more for level ${YOU.level + 1}.`}
						/>
						<div className="h-3 overflow-hidden rounded-full bg-white/[0.08]" aria-hidden>
							<div
								className="h-full origin-left rounded-full bg-linear-to-r from-amber-500 to-amber-300"
								style={{ transform: `scaleX(${part})` }}
							/>
						</div>
						<div className="flex justify-between text-xs text-gray-400 tabular-nums">
							<span>Level {YOU.level}</span>
							<span>Level {YOU.level + 1}</span>
						</div>
					</section>

					<section aria-labelledby="lately-h" className="flex flex-col gap-3">
						<SectionHeading id="lately-h" size="group">
							Lately
						</SectionHeading>
						<ul className="divide-y divide-white/10">
							{XP_LATELY.map((x) => (
								<li key={x.what} className="flex items-center gap-3 py-3">
									{x.title ? (
										<Poster title={t(x.title)} width={40} />
									) : (
										<span className="w-10 shrink-0" />
									)}
									<div className="min-w-0 flex-1">
										<p className="text-sm text-white">{x.what}</p>
										<p className="text-xs text-gray-400">{x.when}</p>
									</div>
									<span className="text-sm font-black text-amber-300 tabular-nums">+{x.xp} XP</span>
								</li>
							))}
						</ul>
					</section>

					<section aria-labelledby="lv-badges-h" className="flex flex-col gap-4">
						<div>
							<SectionHeading id="lv-badges-h" size="group">
								Badges
							</SectionHeading>
							<p className="mt-1 text-sm text-gray-400">Each badge step is worth 50 XP.</p>
						</div>
						<ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 lg:grid-cols-7">
							{BADGES.map((b) => (
								<li key={b.key} className="flex flex-col items-center gap-2 text-center">
									<BadgeMark badge={b} size={60} />
									<span
										className={`text-xs font-semibold ${isEarned(b) ? "text-gray-100" : "text-gray-500"}`}
									>
										{b.name}
									</span>
								</li>
							))}
						</ul>
					</section>
				</div>

				<aside className="flex flex-col gap-10">
					<section aria-labelledby="rules-h" className="flex flex-col gap-3">
						<SectionHeading id="rules-h" size="group">
							How XP works
						</SectionHeading>
						<ul className="divide-y divide-white/10 rounded-2xl bg-white/[0.035] px-4 ring-1 ring-white/10">
							{XP_RULES.map((r) => (
								<li key={r.action} className="flex items-start gap-3 py-3">
									<div className="min-w-0 flex-1">
										<p className="text-sm text-gray-100">{r.action}</p>
										{r.cap && <p className="text-xs text-gray-400">{r.cap}</p>}
									</div>
									<span className="shrink-0 text-sm font-black text-amber-300 tabular-nums">
										{r.xp} XP
									</span>
								</li>
							))}
						</ul>
						<p className="text-xs text-gray-400">
							The caps keep levels honest: scoring 300 titles in an evening earns as much as scoring
							20.
						</p>
					</section>

					<section aria-labelledby="levels-people-h" className="flex flex-col gap-3">
						<Caption as="h2" id="levels-people-h">
							Levels of people you follow
						</Caption>
						{following.length === 0 ? (
							<Quiet>Follow people to see their levels next to yours.</Quiet>
						) : (
							<ol className="flex flex-col gap-2">
								{board.map((m) => (
									<li key={m.handle} className="flex items-center gap-3">
										<Face handle={m.handle} color={m.color} size="xs" />
										<span
											className={`min-w-0 flex-1 truncate text-sm ${m.you ? "font-bold text-amber-200" : "text-gray-200"}`}
										>
											{m.you ? "You" : `@${m.handle}`}
										</span>
										<span className="text-sm text-gray-400 tabular-nums">Level {m.level}</span>
									</li>
								))}
							</ol>
						)}
					</section>
				</aside>
			</div>
		</div>
	)
}
