// What the owner can do from the admin pages. Every action writes its line to doc.admin_action first and only then
// runs, so nothing happens without a record; the line then says whether it worked. A feedback status and a decision on
// a reported post can be undone. I/O comes in through `deps`, so the rules are tested without a database or mail.
import type { StaffAction } from "../../domain/talk.ts"
import { FEEDBACK_STATUSES, type FeedbackStatus } from "../feedback/schema.ts"

export type LogState = "started" | "done" | "failed"
export interface LogRow {
	id: string
	actor: string
	action: string
	/** A report, member or title id; never a name or an address. */
	target: string
	/** What Undo needs. */
	detail: Record<string, unknown>
	state: LogState
	created_at: number
	undone_at: number | null
}
export interface ControlDeps {
	now: () => number
	newId: () => string
	log: {
		add(row: LogRow): Promise<void>
		get(id: string): Promise<LogRow | null>
		finish(id: string, state: LogState, detail: Record<string, unknown>): Promise<void>
		/** False when it was already undone. */
		undone(id: string, at: number): Promise<boolean>
	}
	report(
		id: string,
	): Promise<{ status: FeedbackStatus; kind: string; message: string; to: string | null } | null>
	setStatus(id: string, status: FeedbackStatus, actor: string): Promise<void>
	mail(to: string, subject: string, text: string): Promise<void>
	talk: {
		decide(id: string, action: StaffAction, actor: string): Promise<{ seq: number }>
		undo(id: string, seq: number, actor: string): Promise<unknown>
	}
	deletePhoto(member: string): Promise<boolean>
	/** The member's own account email: "confirmed" when there is nothing to confirm, null without an account. */
	sendAccountMail(
		member: string,
		kind: "confirmation" | "password",
	): Promise<"sent" | "confirmed" | null>
	refreshTitle(type: "movie" | "show", id: number): Promise<void>
}
export interface Outcome {
	message: string
	/** The log line to undo, when it can be. */
	undo?: string
}

/** An answer for the owner; anything else that goes wrong is logged and reads as "didn't work". */
export class Refused extends Error {}

const TALK: Record<StaffAction, string> = {
	keep: "Kept.",
	cover: "Covered as a spoiler.",
	hide: "Hidden.",
	block: "Hidden, and posting blocked for 7 days.",
	release: "Released.",
}
const STATUS: Record<FeedbackStatus, string> = {
	new: "Open again.",
	in_progress: "In progress.",
	done: "Done.",
	wont_fix: "Closed without a fix.",
	duplicate: "Closed as a duplicate.",
}
const REPLY_MAX = 5000
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key)
const isStatus = (value: string): value is FeedbackStatus =>
	(FEEDBACK_STATUSES as readonly string[]).includes(value)
const isTalk = (value: string): value is StaffAction => has(TALK, value)

/** A title's type and id from its address, such as https://goodwatch.app/movie/550-fight-club. */
export function titleOf(text: string): { type: "movie" | "show"; id: number } | null {
	const found = /(?:^|\/)(movie|show)\/(\d{1,9})(?![\d])/.exec(text.trim())
	const id = Number(found?.[2])
	return found && id > 0 ? { type: found[1] as "movie" | "show", id } : null
}

export function createControls(deps: ControlDeps) {
	async function logged(
		actor: string,
		action: string,
		target: string,
		detail: Record<string, unknown>,
		run: () => Promise<{ message: string; detail?: Record<string, unknown>; canUndo?: boolean }>,
	): Promise<Outcome> {
		const id = deps.newId()
		await deps.log.add({
			id,
			actor,
			action,
			target,
			detail,
			state: "started",
			created_at: deps.now(),
			undone_at: null,
		})
		const result = await run().catch(async (error: unknown) => {
			await deps.log.finish(id, "failed", detail).catch(() => {})
			throw error
		})
		await deps.log.finish(id, "done", { ...detail, ...result.detail })
		return { message: result.message, ...(result.canUndo ? { undo: id } : {}) }
	}
	async function openReport(id: string) {
		const report = await deps.report(id)
		if (!report) throw new Refused("This report is gone.")
		return report
	}

	const controls: Record<
		string,
		(actor: string, field: (name: string) => string) => Promise<Outcome>
	> = {
		async status(actor, field) {
			const id = field("id")
			const status = field("status")
			if (!isStatus(status)) throw new Refused("Unknown status.")
			const report = await openReport(id)
			// A reported post needs a decision on the post, not a closed report over a live one.
			if (report.kind === "talk") throw new Refused("Decide on the post instead.")
			return logged(actor, `status:${status}`, id, { before: report.status }, async () => {
				await deps.setStatus(id, status, actor)
				return { message: STATUS[status], canUndo: true }
			})
		},
		async reply(actor, field) {
			const id = field("id")
			const text = field("text").trim()
			if (!text) throw new Refused("Write a reply first.")
			if (text.length > REPLY_MAX) throw new Refused(`Keep it under ${REPLY_MAX} characters.`)
			const report = await openReport(id)
			const { to } = report
			if (!to) throw new Refused("There is no address to reply to.")
			return logged(actor, "reply", id, {}, async () => {
				const quoted = report.message.replace(/^/gm, "> ")
				await deps.mail(to, "Re: your message to GoodWatch", `${text}\n\n${quoted}\n`)
				await deps.setStatus(id, "done", actor)
				return { message: "Reply sent." }
			})
		},
		async talk(actor, field) {
			const id = field("id")
			const action = field("action")
			if (!isTalk(action)) throw new Refused("Unknown decision.")
			return logged(actor, `talk:${action}`, id, {}, async () => {
				const { seq } = await deps.talk.decide(id, action, `admin:${actor}`)
				return { message: TALK[action], detail: { seq }, canUndo: true }
			})
		},
		async photo(actor, field) {
			const member = field("member")
			return logged(actor, "photo", member, {}, async () => ({
				message: (await deps.deletePhoto(member)) ? "Photo removed." : "There was no photo.",
			}))
		},
		async mail(actor, field) {
			const member = field("member")
			const kind = field("kind")
			if (kind !== "confirmation" && kind !== "password") throw new Refused("Unknown email.")
			return logged(actor, `mail:${kind}`, member, {}, async () => {
				const sent = await deps.sendAccountMail(member, kind)
				if (!sent) throw new Refused("This member has no account.")
				return {
					message: sent === "confirmed" ? "The address is already confirmed." : "Email sent.",
				}
			})
		},
		async refresh(actor, field) {
			const title = titleOf(field("title"))
			if (!title) throw new Refused("Paste a title's address, like /movie/550.")
			return logged(actor, "refresh", `${title.type}:${title.id}`, {}, async () => {
				await deps.refreshTitle(title.type, title.id)
				return { message: "Queued for a refresh." }
			})
		},
		async undo(actor, field) {
			const line = await deps.log.get(field("line"))
			if (!line || line.state !== "done" || line.undone_at)
				throw new Refused("This can't be undone.")
			const [action] = line.action.split(":")
			const before = String(line.detail.before ?? "")
			if (action === "status" && isStatus(before)) await deps.setStatus(line.target, before, actor)
			else if (action === "talk" && Number.isInteger(line.detail.seq))
				await deps.talk.undo(line.target, Number(line.detail.seq), `admin:${actor}`)
			else throw new Refused("This can't be undone.")
			await deps.log.undone(line.id, deps.now())
			return { message: "Undone." }
		},
	}

	return async (actor: string, form: FormData): Promise<Outcome> => {
		const field = (name: string) => {
			const value = form.get(name)
			return typeof value === "string" ? value : ""
		}
		const intent = field("intent")
		if (!has(controls, intent)) throw new Refused("Unknown action.")
		return controls[intent](actor, field)
	}
}

/** Whether a line can still be undone, for the log's button. */
export const canUndo = (line: Pick<LogRow, "action" | "state" | "undone_at">) =>
	line.state === "done" && !line.undone_at && /^(status|talk):/.test(line.action)
