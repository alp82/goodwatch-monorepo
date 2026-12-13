// The owner's old Weekly email test address: the page moved to the admin page (/admin/weekly-email). The owner is
// sent there; everyone else gets a 404, POSTs too, so nobody else learns either page exists.
import { type ActionFunctionArgs, type LoaderFunctionArgs, redirect } from "@remix-run/node"
import { adminHeaders as headers, requireOwner } from "~/server/admin/owner.server"

async function toAdminPage(request: Request) {
	await requireOwner(request)
	return redirect("/admin/weekly-email", { status: 303, headers })
}

export const loader = ({ request }: LoaderFunctionArgs) => toAdminPage(request)
export const action = ({ request }: ActionFunctionArgs) => toAdminPage(request)
