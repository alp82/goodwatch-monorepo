// New badge steps from the member's own score, for the banner at the top of the page they scored on.
//   GET /api/badges/moment?since=<the score's badges_at>  ->  { steps: Moment[], pending }
// The score's answer says when to ask (badges_check_in): just after its minute closes, when bulk runs are known.
// `pending` asks the page to try once more shortly. Each step is answered once. Members only.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { webMoment } from "~/server/badges/moment.server"
import { getUserIdFromRequest } from "~/utils/auth"

const headers = { "Cache-Control": "private, no-store" }
const DAY = 24 * 60 * 60 * 1000

export async function loader({ request }: LoaderFunctionArgs) {
	const userId = await getUserIdFromRequest({ request })
	if (!userId) return json({ steps: [], pending: false }, { status: 401, headers })
	const since = Number(new URL(request.url).searchParams.get("since"))
	if (!Number.isSafeInteger(since) || since < Date.now() - DAY || since > Date.now())
		return json({ error: "Send since: the score's badges_at" }, { status: 400, headers })
	try {
		return json(await webMoment(userId, since), { headers })
	} catch {
		// A badge failure never shows on the page: the step stays New on the Badges tab.
		return json({ steps: [], pending: false }, { headers })
	}
}
