import { Link } from "@remix-run/react"
import { tastePath } from "~/domain/member-paths"
import type { ProfileShell } from "~/domain/profile"

export function FollowCounts({ shell, followers }: { shell: ProfileShell; followers?: number }) {
	if (!shell.followCounts) return null
	const total = followers ?? shell.followCounts.followers
	function stat(key: "followers" | "following", value: number) {
		const text = (
			<>
				<strong className="text-gray-100">{value}</strong>{" "}
				{key === "followers" && value === 1 ? "follower" : key}
			</>
		)
		return shell.viewer === "owner" ? (
			<Link
				className="hover:text-white hover:underline"
				to={tastePath(shell.handle, "follows", { tab: key })}
			>
				{text}
			</Link>
		) : (
			<span>{text}</span>
		)
	}
	return (
		<p className="mt-0.5 text-xs leading-4 text-gray-300 sm:text-sm">
			{stat("followers", total)} · {stat("following", shell.followCounts.following)}
		</p>
	)
}
