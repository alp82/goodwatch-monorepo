// The publish prompt for imported reviews and comments (Q96, the "card above the composer" pick): in every discussion
// area where a pending import applies (a title for its review and title comments, an episode for its comments), until
// the member answers Publish or Keep private. Not now hides it for this visit only; ignoring it is never an answer.
import { useState } from "react"
import { MAX_CHARS, REFUSAL_COPY, type Refusal, TOO_LONG_COPY } from "~/domain/talk"
import type { PendingImport } from "~/domain/talk-stream"
import { ScoreChip } from "./TalkCard"
import type { TalkContext } from "./TalkStream"
import { ReviewField, OutcomeLine, answerOutcome, useGate } from "./Composer"
import { sendTalk, when } from "./talk-api"

const SOURCES: Record<string, string> = {
	letterboxd: "Letterboxd",
	tvtime: "TV Time",
	trakt: "Trakt",
	imdb: "IMDb",
	mal: "MyAnimeList",
	watcharr: "Watcharr",
	csv: "CSV",
}
export const sourceName = (source: string) => SOURCES[source] ?? null

const QUIET =
	"h-9 cursor-pointer rounded-full bg-white/[0.06] px-4 text-sm font-semibold text-gray-200 ring-1 ring-white/10 hover:bg-white/10"
const LOUD =
	"h-9 cursor-pointer rounded-full bg-amber-400 px-4 text-sm font-bold text-gray-950 hover:bg-amber-300 disabled:opacity-60"

/** What the item is answered by: its score for a review, its post id for a comment. */
function answerItem(item: PendingImport, place: { mediaType: "movie" | "show"; tmdbId: number }) {
	return item.kind === "review"
		? { mediaType: place.mediaType, tmdbId: place.tmdbId }
		: { post: item.target.slice("post:".length) }
}

export function ImportPrompt({ ctx }: { ctx: TalkContext }) {
	const [later, setLater] = useState<string[]>([])
	const [busy, setBusy] = useState(false)
	const [refused, setRefused] = useState<Record<string, string>>({})
	const [editing, setEditing] = useState<string | null>(null)
	const gate = useGate()
	const place = ctx.place
	if ("listId" in place) return null
	const item = ctx.stream?.pending.find((p) => !later.includes(p.target))
	if (!item) return null
	const from = sourceName(item.source)
	// Over Talk's limit says so before any Publish; a publish the check refused earlier keeps its words.
	const message =
		refused[item.target] ??
		(item.tooLong
			? TOO_LONG_COPY(item.kind)
			: item.why && item.why in REFUSAL_COPY
				? REFUSAL_COPY[item.why as Refusal](item.kind)
				: null)
	const where =
		item.kind === "review" ? (
			<>
				a review of <span className="font-semibold text-white">{ctx.titleName}</span>
			</>
		) : item.episode ? (
			<>
				a comment on{" "}
				<span className="font-semibold text-white">
					S{item.episode.season} E{item.episode.number}
				</span>
			</>
		) : (
			<>
				a comment on <span className="font-semibold text-white">{ctx.titleName}</span>
			</>
		)

	const answer = async (choice: "publish" | "private") => {
		setBusy(true)
		const result = await sendTalk({
			action: "imported",
			items: [answerItem(item, place)],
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

	const edit = () => setEditing(item.target)

	return (
		<section
			aria-label={item.kind === "review" ? "Imported review" : "Imported comment"}
			className="rounded-2xl bg-amber-400/[0.06] p-4 ring-1 ring-amber-400/25"
		>
			<p className="text-[15px] leading-snug text-gray-100">
				You have {where} from your {from ? `${from} import` : "import"}. Publish it here?
			</p>
			{editing === item.target && item.kind === "review" ? (
				<ReviewField
					ctx={ctx}
					mediaType={place.mediaType}
					tmdbId={place.tmdbId}
					close={() => setEditing(null)}
				/>
			) : editing === item.target ? (
				<CommentEditor
					key={item.target}
					item={item}
					onDone={async () => {
						setEditing(null)
						setRefused(({ [item.target]: _published, ...rest }) => rest)
						await ctx.refresh()
					}}
					onCancel={() => setEditing(null)}
					gate={gate.check}
				/>
			) : (
				<>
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
								<button type="button" onClick={edit} className={LOUD}>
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
								className={LOUD}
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
				</>
			)}
			{gate.dialog}
		</section>
	)
}

/** Shorten or change an imported comment, then publish it: saving is the member's Publish, checked like any post. */
function CommentEditor({
	item,
	onDone,
	onCancel,
	gate,
}: {
	item: PendingImport
	/** Called once it went out; the check's refusals stay in the editor. */
	onDone: () => Promise<void>
	onCancel: () => void
	gate: ReturnType<typeof useGate>["check"]
}) {
	const [text, setText] = useState(item.text)
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const length = [...text.trim()].length
	const over = Math.max(0, length - MAX_CHARS.comment)
	const save = async () => {
		setBusy(true)
		const result = await sendTalk({
			action: "edit",
			id: item.target.slice("post:".length),
			text,
		})
		setBusy(false)
		if (gate(result)) return
		const outcome = answerOutcome(result, "comment")
		if (outcome?.tone === "error") {
			setError(outcome.text)
			return
		}
		await onDone()
	}
	return (
		<form
			className="mt-3"
			onSubmit={(e) => {
				e.preventDefault()
				void save()
			}}
		>
			<label className="sr-only" htmlFor={`edit-${item.target}`}>
				Your comment
			</label>
			<textarea
				id={`edit-${item.target}`}
				value={text}
				onChange={(e) => {
					setText(e.target.value)
					setError(null)
				}}
				rows={5}
				className="w-full rounded-xl bg-gray-950/60 p-3 text-[15px] leading-relaxed text-white ring-1 ring-white/15 outline-none focus:ring-amber-400/60"
			/>
			<p
				className={`mt-1 text-xs tabular-nums ${over ? "font-semibold text-amber-200" : "text-gray-500"}`}
			>
				{over
					? `${over.toLocaleString("en-US")} ${over === 1 ? "character" : "characters"} over ${MAX_CHARS.comment.toLocaleString("en-US")}`
					: `${length.toLocaleString("en-US")} / ${MAX_CHARS.comment.toLocaleString("en-US")}`}
			</p>
			{error && <OutcomeLine outcome={{ tone: "error", text: error }} />}
			<div className="mt-3 flex flex-wrap gap-2">
				<button type="submit" disabled={busy || over > 0 || !text.trim()} className={LOUD}>
					{busy ? "Publishing…" : "Publish"}
				</button>
				<button type="button" onClick={onCancel} className={QUIET}>
					Cancel
				</button>
			</div>
		</form>
	)
}
