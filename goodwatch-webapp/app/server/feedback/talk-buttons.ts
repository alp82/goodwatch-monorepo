// The staff buttons on a Talk report's thread (community-talk spec, section 6), routed like the correction buttons:
// every custom ID starts with "feedback:" so the Discord router's staff check covers them.
import {
	HELD_ACTIONS,
	REPORTED_ACTIONS,
	STAFF_LABELS,
	type StaffAction,
} from "../../domain/talk.ts"

const BUTTON = /^feedback:talk:(keep|cover|hide|block|release|undo):([a-f0-9]{64})(?::(\d{1,4}))?$/

export type TalkPress =
	| { action: StaffAction; reportId: string }
	| { action: "undo"; reportId: string; seq: number }

export const isTalkButton = (customId: string | undefined) =>
	Boolean(customId?.startsWith("feedback:talk:"))

export function parseTalkButton(customId: string | undefined): TalkPress | null {
	const match = BUTTON.exec(customId ?? "")
	if (!match) return null
	if (match[1] === "undo")
		return match[3] ? { action: "undo", reportId: match[2], seq: Number(match[3]) } : null
	return match[3] ? null : { action: match[1] as StaffAction, reportId: match[2] }
}

const STYLE: Record<StaffAction, number> = { keep: 3, release: 3, cover: 2, hide: 4, block: 4 }

/** Keep, Cover, Hide and Block on a reported post; Release and Hide on one the check held as spam. */
export function talkButtons(reportId: string, held: boolean) {
	return {
		type: 1,
		components: (held ? HELD_ACTIONS : REPORTED_ACTIONS).map((action) => ({
			type: 2,
			style: STYLE[action],
			label: STAFF_LABELS[action],
			custom_id: `feedback:talk:${action}:${reportId}`,
		})),
	}
}

/** Undo for one decision: the sequence number makes a stale button refuse instead of undoing a later decision. */
export function undoButton(reportId: string, seq: number) {
	return {
		type: 1,
		components: [
			{ type: 2, style: 2, label: "Undo", custom_id: `feedback:talk:undo:${reportId}:${seq}` },
		],
	}
}
