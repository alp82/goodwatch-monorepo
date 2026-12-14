import { Link } from "@remix-run/react"
import { SETTINGS_PATHS } from "~/domain/member-paths"
import { useUserSettings } from "~/routes/api.user-settings.get"
import { useSetUserSettings } from "~/routes/api.user-settings.set"
import { Segmented } from "~/ui/selection/Segmented"

export function WeeklyChoice({ onClose }: { onClose?: () => void }) {
	const settings = useUserSettings()
	const save = useSetUserSettings()
	if (!settings.data)
		return (
			<output>
				{settings.isError ? "Couldn’t load your email choice." : "Loading email choice…"}
			</output>
		)
	const value = settings.data.weekly_email ?? "off"
	const change = (weekly_email: "weekly" | "off") => {
		if (!save.isPending && weekly_email !== value) save.mutate({ settings: { weekly_email } })
	}
	return (
		<>
			{onClose ? (
				<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
					{value === "weekly" ? (
						<>
							<span className="flex-1">Weekly email on, Wednesdays.</span>
							<button
								type="button"
								aria-label="Turn off weekly email"
								disabled={save.isPending}
								onClick={() => change("off")}
								className="min-h-9 cursor-pointer font-semibold text-gray-100 hover:underline disabled:opacity-60"
							>
								Turn off
							</button>
							<Link
								to={SETTINGS_PATHS.inbox}
								onClick={onClose}
								className="font-semibold text-amber-300 hover:text-amber-200"
							>
								Settings
							</Link>
						</>
					) : (
						<>
							<span className="min-w-36 flex-1">Want this as an email on Wednesdays?</span>
							<button
								type="button"
								disabled={save.isPending}
								onClick={() => change("weekly")}
								className="h-9 cursor-pointer rounded-full bg-white px-3 font-semibold text-black hover:bg-gray-200 disabled:opacity-60"
							>
								Send me a weekly email
							</button>
						</>
					)}
				</div>
			) : (
				<>
					<fieldset disabled={save.isPending} className="w-fit">
						<Segmented
							label="Weekly email"
							options={[
								{ key: "off", label: "Off" },
								{ key: "weekly", label: "Weekly" },
							]}
							value={value}
							onChange={change}
						/>
					</fieldset>
					<output className="text-sm text-gray-400">
						{value === "weekly"
							? "Wednesday afternoons, only in weeks when something happened. Every email has a link that turns it off."
							: "Off until you turn it on."}
					</output>
				</>
			)}
			{save.isError && (
				<p role="alert" className="text-sm text-red-300">
					Couldn’t save your email choice. Try again.
				</p>
			)}
		</>
	)
}
