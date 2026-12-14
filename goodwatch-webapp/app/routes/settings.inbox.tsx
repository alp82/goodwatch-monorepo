// Settings › Inbox and email: a switch per kind of Inbox line, all on until the member turns one off. Switching a kind
// off hides its lines and stops them counting; switching it back on shows them again (nothing is deleted). Each switch
// moves at once; its save follows, and a failed save puts it back with Retry.
import type { MetaFunction } from "@remix-run/node"
import { useQueryClient } from "@tanstack/react-query"
import { useId, useState } from "react"
import { INBOX_SWITCHES, type InboxSettingKey } from "~/domain/inbox"
import { useUserSettings } from "~/routes/api.user-settings.get"
import { useSetUserSettings } from "~/routes/api.user-settings.set"
import { PagePart, SettingsPage } from "~/ui/settings/SettingsPage"
import { WeeklyChoice } from "~/ui/inbox/WeeklyChoice"
import { Switch } from "~/ui/toggle/Switch"
import { captureProductEvent } from "~/telemetry/product-analytics"

export { pageHeaders as headers } from "~/utils/headers"

export const meta: MetaFunction = () => [
	{ title: "Inbox and email | GoodWatch" },
	{ name: "robots", content: "noindex, nofollow" },
]

export default function SettingsInbox() {
	const settings = useUserSettings()
	const save = useSetUserSettings()
	const client = useQueryClient()
	const [local, setLocal] = useState<Partial<Record<InboxSettingKey, boolean>>>({})
	const [failed, setFailed] = useState<{ key: InboxSettingKey; on: boolean } | null>(null)
	const isOn = (key: InboxSettingKey) => local[key] ?? settings.data?.[key] !== "off"
	const change = (key: InboxSettingKey, on: boolean) => {
		setFailed(null)
		setLocal((old) => ({ ...old, [key]: on }))
		save.mutate(
			{ settings: { [key]: on ? "on" : "off" } },
			{
				onSuccess: () => {
					captureProductEvent("inbox kind switched", { kind: key.replace(/^inbox_/, ""), on })
					// The number counts only the kinds switched on.
					void client.invalidateQueries({ queryKey: ["inbox-count"] })
				},
				onError: () => {
					setLocal((old) => ({ ...old, [key]: undefined }))
					setFailed({ key, on })
				},
			},
		)
	}
	return (
		<SettingsPage
			title="Inbox and email"
			intro="Choose what reaches your Inbox and whether to get a weekly email."
		>
			<div className="flex max-w-2xl flex-col gap-8">
				<PagePart
					title="In your inbox"
					hint="Things that involve you. What the people you follow watch stays in their activity, never here."
				>
					{INBOX_SWITCHES.map((s) => (
						<SwitchRow
							key={s.key}
							label={s.label}
							hint={s.hint}
							checked={isOn(s.key)}
							disabled={!settings.data}
							onChange={(on) => change(s.key, on)}
						/>
					))}
					{failed && (
						<p className="flex flex-wrap items-center gap-2 text-sm text-red-300">
							<span role="alert">Couldn't save that switch.</span>
							<button
								type="button"
								onClick={() => change(failed.key, failed.on)}
								className="h-8 cursor-pointer rounded-full bg-white px-3 font-semibold text-black hover:bg-gray-200"
							>
								Retry
							</button>
						</p>
					)}
				</PagePart>
				<PagePart
					title="Weekly email"
					hint="A Wednesday email with the kinds of Inbox lines you’ve switched on above."
				>
					<WeeklyChoice />
				</PagePart>
			</div>
		</SettingsPage>
	)
}

function SwitchRow({
	label,
	hint,
	checked,
	disabled,
	onChange,
}: {
	label: string
	hint: string
	checked: boolean
	disabled?: boolean
	onChange: (on: boolean) => void
}) {
	const id = useId()
	return (
		<div className="flex items-center gap-4 rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10">
			<div className="min-w-0 flex-1">
				<p id={`${id}-label`} className="font-semibold text-gray-100">
					{label}
				</p>
				<p id={`${id}-hint`} className="text-sm text-gray-400">
					{hint}
				</p>
			</div>
			<Switch
				checked={checked}
				disabled={disabled}
				onChange={onChange}
				labelledBy={`${id}-label`}
				describedBy={`${id}-hint`}
			/>
		</div>
	)
}
