// PROTOTYPE - throwaway. Variant "Challenges (sketch)": time-boxed goals you join, each with titles that fit it and
// who else joined. A sketch for later (brief Q14), not a full design.
import { useState } from "react"
import { PageTitle } from "~/ui/heading"
import { WRAP } from "~/ui/my-pages/style"
import { type People, followed, t } from "../data"
import { FaceStack, Poster } from "../kit"

const CHALLENGES = [
	{
		key: "before-1970",
		name: "Before 1970",
		asks: "Score 5 titles made before 1970",
		when: "December · 20 days left",
		have: 2,
		of: 5,
		joined: true,
		members: 6,
		fits: ["casablanca", "thirdMan", "rearWindow", "psycho", "blows"],
	},
	{
		key: "six-countries",
		name: "Six countries this winter",
		asks: "Score titles from 6 countries you haven't scored yet",
		when: "Until February 28",
		have: 0,
		of: 6,
		joined: false,
		members: 3,
		fits: ["separation", "pan", "haine", "parasite", "samurai"],
	},
	{
		key: "on-hold",
		name: "Back from the pile",
		asks: "Finish a show you put on hold",
		when: "Any time",
		have: 0,
		of: 1,
		joined: false,
		members: 2,
		fits: ["band", "fleabag", "vinland"],
	},
]

export default function Challenges({ people }: { people: People }) {
	const following = followed(people)
	const [joined, setJoined] = useState<Record<string, boolean>>(
		Object.fromEntries(CHALLENGES.map((c) => [c.key, c.joined])),
	)
	return (
		<div className={`${WRAP} flex flex-col gap-8 pt-6 sm:pt-10`}>
			<div>
				<PageTitle className="text-3xl text-white sm:text-4xl">Challenges</PageTitle>
				<p className="mt-1 max-w-2xl text-sm text-gray-400">
					A goal with an end date. Each one nudges you outside your usual, and finishing one earns a
					badge step. A sketch for later.
				</p>
			</div>
			<ul className="flex flex-col gap-5">
				{CHALLENGES.map((c, i) => {
					const on = joined[c.key]
					const theirs = following.filter((_, j) => (j + i) % 3 === 0).slice(0, 6)
					return (
						<li
							key={c.key}
							className="flex flex-col gap-4 rounded-2xl bg-white/[0.035] p-4 ring-1 ring-white/10 sm:p-5"
						>
							<div className="flex flex-wrap items-start justify-between gap-3">
								<div className="min-w-0">
									<p className="text-lg font-bold text-white">{c.name}</p>
									<p className="text-sm text-gray-300">{c.asks}</p>
									<p className="mt-0.5 text-xs text-gray-400">{c.when}</p>
								</div>
								<button
									type="button"
									aria-pressed={on}
									onClick={() => setJoined({ ...joined, [c.key]: !on })}
									className={`h-9 shrink-0 rounded-full px-4 text-sm font-bold transition-[background-color,transform] duration-150 active:scale-95 ${
										on
											? "bg-white/[0.12] text-white ring-1 ring-white/15"
											: "bg-amber-400 text-gray-950 hover:bg-amber-300"
									}`}
								>
									{on ? "Joined" : "Join"}
								</button>
							</div>
							{on && (
								<div className="flex items-center gap-3">
									<div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
										<div
											className="h-full origin-left rounded-full bg-amber-400"
											style={{ transform: `scaleX(${Math.max(0.02, c.have / c.of)})` }}
										/>
									</div>
									<span className="text-sm text-gray-300 tabular-nums">
										{c.have} of {c.of}
									</span>
								</div>
							)}
							<div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
								{c.fits.map((k) => (
									<Poster key={k} title={t(k)} width={84} />
								))}
							</div>
							<div className="flex items-center gap-3 text-sm text-gray-400">
								{theirs.length > 0 ? (
									<>
										<FaceStack people={theirs} max={4} />
										<span>
											{theirs.length === 1
												? `@${theirs[0].handle} joined`
												: `${theirs.length} people you follow joined`}
										</span>
									</>
								) : (
									<span>
										{c.members} {c.members === 1 ? "member has" : "members have"} joined
									</span>
								)}
							</div>
						</li>
					)
				})}
			</ul>
		</div>
	)
}
