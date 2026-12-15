// Preserve bookmarks made before Review more moved under Reviews.
import { redirect, type LoaderFunctionArgs } from "@remix-run/node"
import { tastePath } from "~/domain/member-paths"

export function loader({ params, request }: LoaderFunctionArgs) {
	return redirect(
		tastePath(encodeURIComponent(params.handle ?? ""), "review") + new URL(request.url).search,
	)
}
