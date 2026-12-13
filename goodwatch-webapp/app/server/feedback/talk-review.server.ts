// A staff press on a Talk report's thread (community-talk spec, section 6). The router has already checked that the
// presser is staff. The answer is a public line in the thread: what was decided, by whom, and an Undo button, so the
// thread itself is the record and every decision can be taken back from it.
import { STAFF_LABELS, type StaffAction } from "../../domain/talk.ts"
import { message } from "../discord/cards.ts"
import type { Interaction } from "../discord/router.server.ts"
import { parseTalkButton, undoButton } from "./talk-buttons.ts"

export interface TalkDecider {
	decide(
		reportId: string,
		action: StaffAction,
		actor: string,
	): Promise<{ action: StaffAction; seq: number; until: number | null }>
	undo(reportId: string, seq: number, actor: string): Promise<{ action: StaffAction; seq: number }>
}

const stamp = (ms: number, style: "R" | "D") => `<t:${Math.floor(ms / 1000)}:${style}>`
const HIDDEN_NOTE = "Its author sees “Hidden by GoodWatch after a report.”"

const DONE: Record<StaffAction, (until: number | null) => string> = {
	keep: () => "**Kept.** The post stays as it is, and this thread is closed.",
	cover: () => "**Covered.** It shows under a spoiler cover to everyone who hasn't watched.",
	hide: () => `**Hidden** for everyone else. ${HIDDEN_NOTE}`,
	block: (until) =>
		`**Hidden, and posting blocked**${until ? ` until ${stamp(until, "D")}` : ""}. ${HIDDEN_NOTE}`,
	release: () => "**Released.** It's live for everyone.",
}

export async function talkReviewInteraction(
	interaction: Interaction,
	deps: TalkDecider,
	now: () => number = Date.now,
) {
	const line = (content: string) => message([{ type: 10, content }], false)
	const press = parseTalkButton(interaction.data?.custom_id)
	const user = interaction.member?.user ?? interaction.user
	if (!press || !user?.id) return line("This button doesn't work any more.")
	const who = `-# By ${user.global_name || user.username || "staff"} · ${stamp(now(), "R")}`
	try {
		if (press.action === "undo") {
			const undone = await deps.undo(press.reportId, press.seq, user.id)
			return line(`**Undone:** ${STAFF_LABELS[undone.action]}.\n${who}`)
		}
		const decided = await deps.decide(press.reportId, press.action, user.id)
		return message(
			[
				{ type: 10, content: `${DONE[decided.action](decided.until)}\n${who}` },
				undoButton(press.reportId, decided.seq),
			],
			false,
		)
	} catch (error) {
		const said =
			error instanceof Response
				? ((await error.json().catch(() => null)) as { error?: string } | null)?.error
				: null
		return line(said ?? "That didn't go through. Try again.")
	}
}
