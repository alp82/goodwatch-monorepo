import { Link, useFetcher } from "@remix-run/react"
import { CONFIRM_VISIBILITY_PATH } from "~/domain/profile"
import { profileTabPath } from "~/ui/profile/paths"
import { QUIET_BUTTON, SiteStrip, STRIP_QUIET } from "./SiteStrip"

/** The badge notice on the owner's profile. Nobody else sees their badges until they press Got it (#810). */
export function BadgesNoticeStrip() {
	const save = useFetcher<{ ok: boolean }>()
	if (save.data?.ok) return null
	return (
		<SiteStrip
			tone="quiet"
			label="Badges"
			role={save.data?.ok === false ? "alert" : undefined}
			title="Badges are here."
			actions={
				<>
					<Link className={STRIP_QUIET} to={CONFIRM_VISIBILITY_PATH}>
						Change
					</Link>
					<button
						type="button"
						className={QUIET_BUTTON}
						disabled={save.state !== "idle"}
						onClick={() =>
							save.submit(
								{ badgeNotice: "seen" },
								{ method: "post", action: "/api/profile/settings", encType: "application/json" },
							)
						}
					>
						Got it
					</button>
				</>
			}
		>
			{save.data?.ok === false
				? "Couldn’t save. Try again."
				: "Everyone can see yours unless you change it."}
		</SiteStrip>
	)
}

/** The launch line until the Inbox carries it (#812): one per member with a historical step. */
export function BadgesLaunchStrip({ handle, line }: { handle: string; line: string }) {
	return (
		<SiteStrip
			tone="quiet"
			label="Badges"
			title={line}
			actions={
				<Link className={QUIET_BUTTON} to={profileTabPath(handle, "badges")}>
					See badges
				</Link>
			}
		/>
	)
}
