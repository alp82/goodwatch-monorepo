// The owner's old Weekly email test address: the page moved to the admin page (/admin/weekly-email). The owner is
// sent there; everyone else gets a 404, POSTs too, so nobody else learns either page exists.
import { type ActionFunctionArgs, type LoaderFunctionArgs, redirect } from "@remix-run/node"
import { adminRefusal } from "~/server/admin/access"
import { getUserIdFromRequest } from "~/utils/auth"

const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" }

async function toAdminPage(request: Request) {
	const userId = await getUserIdFromRequest({ request, fresh: true })
	if (adminRefusal(userId, process.env)) throw new Response("Not found", { status: 404, headers })
	return redirect("/admin/weekly-email", { status: 303, headers })
}

export const loader = ({ request }: LoaderFunctionArgs) => toAdminPage(request)
export const action = ({ request }: ActionFunctionArgs) => toAdminPage(request)
