// The publish prompt for imported reviews (Q96, the "card above the composer" pick): in every discussion area where a
// pending import applies, until the member answers Publish or Keep private. Not now hides it for this visit only;
// ignoring it is never an answer.
import { useState } from "react"
import { REFUSAL_COPY, type Refusal } from "~/domain/talk"
import { ScoreChip } from "./TalkCard"
import type { TalkContext } from "./TalkStream"
import { OPEN_REVIEW_EVENT, OutcomeLine, useGate } from "./Composer"
import { sendTalk, when } from "./talk-api"

const SOURCES: Record<string, string> = {
	letterboxd: "Letterboxd",
	tvtime: "TV Time",
	trakt: "Trakt",
	imdb: "IMDb",
	mal: "MyAnimeList",
}
export const sourceName = (source: string) => SOURCES[source] ?? null

const QUIET =
	"h-9 cursor-pointer rounded-full bg-white/[0.06] px-4 text-sm font-semibold text-gray-200 ring-1 ring-white/10 hover:bg-white/10"

export function ImportPrompt({ ctx }: { ctx: TalkContext }) {
	const [later, setLater] = useState<string[]>([])
	const [busy, setBusy] = useState(false)
	const [refused, setRefused] = useState<Record<string, string>>({})
	const gate = useGate()
	const place = ctx.place
	if ("listId" in place) return null
	const item = ctx.stream?.pending.find((p) => !later.includes(p.target))
	if (!item) return null
	const from = sourceName(item.source)
	// A publish the check refused earlier keeps its words for the member.
	const message =
		refused[item.target] ??
		(item.why && item.why in REFUSAL_COPY ? REFUSAL_COPY[item.why as Refusal]("review") : null)

	const answer = async (choice: "publish" | "private") => {
		setBusy(true)
		const result = await sendTalk({
			action: "imported",
			items: [{ mediaType: place.mediaType, tmdbId: place.tmdbId }],
			answer: choice,
			where: "talk",
		})
		setBusy(false)
		if (gate.check(result)) return
		const first = (result.data as { results?: { ok: boolean; message?: string }[] }).results?.[0]
		if (first && !first.ok)
			setRefused((r) => ({ ...r, [item.target]: first.message ?? "Not published." }))
		await ctx.refresh()
	}

	return (
		<section
			aria-label="Imported review"
			className="rounded-2xl bg-amber-400/[0.06] p-4 ring-1 ring-amber-400/25"
		>
			<p className="text-[15px] leading-snug text-gray-100">
				You have a review of <span className="font-semibold text-white">{ctx.titleName}</span> from
				your {from ? `${from} import` : "import"}. Publish it here?
			</p>
			<div className="mt-3 border-l-2 border-white/15 pl-3">
				{item.score != null && <ScoreChip score={item.score} small />}
				<p className="mt-1 line-clamp-3 text-sm leading-relaxed text-gray-300">{item.text}</p>
				{item.writtenAt && (
					<p className="mt-1 text-xs text-gray-500">
						Written {when(item.writtenAt)}
						{from ? ` on ${from}` : ""}
					</p>
				)}
			</div>
			{message ? (
				<>
					<OutcomeLine outcome={{ tone: "error", text: message }} />
					<div className="mt-3 flex flex-wrap gap-2">
						<button
							type="button"
							onClick={() => window.dispatchEvent(new Event(OPEN_REVIEW_EVENT))}
							className="h-9 cursor-pointer rounded-full bg-amber-400 px-4 text-sm font-bold text-gray-950 hover:bg-amber-300"
						>
							Edit and publish
						</button>
						<button
							type="button"
							disabled={busy}
							onClick={() => void answer("private")}
							className={QUIET}
						>
							Keep private
						</button>
					</div>
				</>
			) : (
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<button
						type="button"
						disabled={busy}
						onClick={() => void answer("publish")}
						className="h-9 cursor-pointer rounded-full bg-amber-400 px-4 text-sm font-bold text-gray-950 hover:bg-amber-300 disabled:opacity-60"
					>
						Publish
					</button>
					<button
						type="button"
						disabled={busy}
						onClick={() => void answer("private")}
						className={QUIET}
					>
						Keep private
					</button>
					<button
						type="button"
						onClick={() => setLater((l) => [...l, item.target])}
						className="h-9 cursor-pointer rounded-full px-3 text-sm font-semibold text-gray-400 hover:text-white"
					>
						Not now
					</button>
				</div>
			)}
			{gate.dialog}
		</section>
	)
}
