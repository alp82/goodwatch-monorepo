// The admin controls wired to the live site, and the log they write.
import { randomUUID } from "node:crypto"
import { smtpTransport } from "~/server/auth/mail.server"
import { feedbackStatusSchema } from "~/server/feedback/schema"
import { deleteAvatar } from "~/server/profile/avatar.server"
import { talk } from "~/server/talk/index.server"
import { increasePriority } from "~/server/utils/priority"
import { execute, query } from "~/utils/crate"
import { type LogRow, createControls } from "./controls"

type Cell = string | number | null
// The shared helper types only scalar bindings; node-crate also takes null.
const run = execute as unknown as (sql: string, params: Cell[]) => Promise<{ rowcount: number }>

type StoredLine = Omit<LogRow, "detail"> & { detail: string | null }
const LINE =
	"id, actor, action, target, detail, state, created_at::bigint AS created_at, undone_at::bigint AS undone_at"
const lineOf = (row: StoredLine): LogRow => ({
	...row,
	detail: JSON.parse(row.detail ?? "{}"),
	created_at: Number(row.created_at),
	undone_at: row.undone_at === null ? null : Number(row.undone_at),
})

/** What the owner did, newest first. */
export async function adminLog(limit = 50): Promise<LogRow[]> {
	const rows = await query<StoredLine>(
		`SELECT ${LINE} FROM doc.admin_action ORDER BY created_at DESC LIMIT ${limit}`,
	)
	return rows.map(lineOf)
}

/** A member's account, with their address, which never leaves the server. */
async function account(id: string) {
	const { getBetterAuth } = await import("~/server/auth/runtime.server")
	const auth = await getBetterAuth()
	return { auth, user: await (await auth.$context).internalAdapter.findUserById(id) }
}

export const control = createControls({
	now: Date.now,
	newId: randomUUID,
	log: {
		async add(row) {
			await run(
				"INSERT INTO doc.admin_action (id, actor, action, target, detail, state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
				[
					row.id,
					row.actor,
					row.action,
					row.target,
					JSON.stringify(row.detail),
					row.state,
					row.created_at,
				],
			)
		},
		async get(id) {
			const [row] = await query<StoredLine>(`SELECT ${LINE} FROM doc.admin_action WHERE id = ?`, [
				id,
			])
			return row ? lineOf(row) : null
		},
		async finish(id, state, detail) {
			await run("UPDATE doc.admin_action SET state = ?, detail = ? WHERE id = ?", [
				state,
				JSON.stringify(detail),
				id,
			])
			await run("REFRESH TABLE doc.admin_action", [])
		},
		async undone(id, at) {
			const result = await run(
				"UPDATE doc.admin_action SET undone_at = ? WHERE id = ? AND undone_at IS NULL",
				[at, id],
			)
			await run("REFRESH TABLE doc.admin_action", [])
			return result.rowcount === 1
		},
	},
	async report(id) {
		const [row] = await query<{
			status: string
			kind: string
			message: string
			sender_email: string | null
			member_id: string | null
		}>(
			"SELECT status, kind, message, sender_email, member_id FROM doc.feedback_report WHERE id = ?",
			[id],
		)
		if (!row) return null
		const to =
			row.sender_email ??
			(row.member_id ? ((await account(row.member_id)).user?.email ?? null) : null)
		return {
			status: feedbackStatusSchema.parse(row.status),
			kind: row.kind,
			message: row.message,
			to,
		}
	},
	async setStatus(id, status, actor) {
		await run(
			"UPDATE doc.feedback_report SET status = ?, handled_by = ?, updated_at = ? WHERE id = ?",
			[status, actor, Date.now(), id],
		)
		await run("REFRESH TABLE doc.feedback_report", [])
	},
	async mail(to, subject, text) {
		const transport = smtpTransport({
			user: process.env.AUTH_SMTP_USER,
			password: process.env.AUTH_SMTP_PASSWORD,
		})
		try {
			await transport.sendMail({ from: "GoodWatch <hello@goodwatch.app>", to, subject, text })
		} finally {
			transport.close()
		}
	},
	talk,
	deletePhoto: deleteAvatar,
	async sendAccountMail(member, kind) {
		const { auth, user } = await account(member)
		if (!user) return null
		if (kind === "password") {
			await auth.api.requestPasswordReset({
				body: { email: user.email, redirectTo: "/reset-password" },
			})
			return "sent"
		}
		if (user.emailVerified) return "confirmed"
		await auth.api.sendVerificationEmail({ body: { email: user.email, callbackURL: "/" } })
		return "sent"
	},
	refreshTitle: (type, id) =>
		increasePriority([{ media_type: type, tmdb_id: id, source_kind: "opened" }]),
})
