import { LockClosedIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { useAuthHref } from "~/utils/auth-href"

export function CommunitySignIn({
	label = "People you follow",
	panel = false,
}: {
	label?: string
	panel?: boolean
}) {
	const href = useAuthHref()
	return (
		<Link
			to={href("sign-in")}
			className={`flex items-center gap-2 text-sm text-gray-400 ring-1 ring-white/10 hover:text-white hover:ring-white/25 ${panel ? "rounded-2xl bg-white/[0.03] px-4 py-3.5" : "h-9 shrink-0 rounded-full px-3.5 font-semibold"}`}
		>
			<LockClosedIcon className="size-3.5 text-gray-500" aria-hidden />
			{label}
			<span className="font-semibold text-amber-300">Sign in</span>
		</Link>
	)
}
