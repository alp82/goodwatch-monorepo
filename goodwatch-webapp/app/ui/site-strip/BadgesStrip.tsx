import { Link, useFetcher } from "@remix-run/react"
import { CONFIRM_VISIBILITY_PATH } from "~/domain/profile"
import { profileTabPath } from "~/ui/profile/paths"
import { NewPill, SiteStrip, STRIP_BUTTON, STRIP_QUIET } from "./SiteStrip"

/** The badge notice on the owner's profile. Nobody else sees their badges until they confirm it (#810). */
export function BadgesNoticeStrip() {
	const save = useFetcher<{ ok: boolean }>()
	if (save.data?.ok) return null
	return (
		<SiteStrip
			label="Badges"
			title={
				<>
					<NewPill />
					Badges are here.
				</>
			}
			actions={
				<>
					<Link className={STRIP_QUIET} to={CONFIRM_VISIBILITY_PATH}>
						Choose who sees Badges
					</Link>
					<button
						type="button"
						className={STRIP_BUTTON}
						disabled={save.state !== "idle"}
						onClick={() =>
							save.submit(
								{ badgeNotice: "seen" },
								{ method: "post", action: "/api/profile/settings", encType: "application/json" },
							)
						}
					>
						Confirm settings
					</button>
				</>
			}
		>
			You earn them as you score titles and explore Shows. Once you confirm, they follow your Public
			profile settings: everyone by default. Scores and Seen decide which titles show, and your
			progress stays private.
			{save.data?.ok === false && (
				<span role="alert" className="block text-amber-200">
					Couldn’t save. Try again.
				</span>
			)}
		</SiteStrip>
	)
}

/** The quiet launch line until the Inbox carries it (#812): one per member with a historical step. */
export function BadgesLaunchStrip({ handle, line }: { handle: string; line: string }) {
	return (
		<SiteStrip
			label="Badges"
			title={
				<>
					<NewPill />
					{line}
				</>
			}
			actions={
				<Link className={STRIP_BUTTON} to={profileTabPath(handle, "badges")}>
					See badges
				</Link>
			}
		/>
	)
}
