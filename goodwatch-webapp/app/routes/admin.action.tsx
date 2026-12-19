// The admin controls' one endpoint: posts from the admin pages only, the owner only.
import { type ActionFunctionArgs, json } from "@remix-run/node"
import { Refused } from "~/server/admin/controls"
import { control } from "~/server/admin/controls.server"
import { adminHeaders as headers, requireOwner } from "~/server/admin/owner.server"

export interface ActionAnswer {
	message: string
	undo?: string
	failed?: boolean
}

export async function loader({ request }: ActionFunctionArgs) {
	await requireOwner(request)
	throw new Response("Not found", { status: 404, headers })
}

export async function action({ request }: ActionFunctionArgs) {
	const owner = await requireOwner(request)
	const answer = (body: ActionAnswer) => json(body, { headers })
	try {
		return answer(await control(owner, await request.formData()))
	} catch (error) {
		if (error instanceof Refused) return answer({ message: error.message, failed: true })
		// Talk's refusals are responses with their reason.
		if (error instanceof Response) {
			const said = (await error.json().catch(() => null)) as { error?: string } | null
			return answer({ message: said?.error ?? "That didn't work.", failed: true })
		}
		console.error("Admin: an action failed:", error instanceof Error ? error.message : error)
		return answer({ message: "That didn't work. Try again.", failed: true })
	}
}
