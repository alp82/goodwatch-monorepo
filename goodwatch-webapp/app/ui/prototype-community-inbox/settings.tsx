// PROTOTYPE - throwaway. The Settings page for the inbox (each kind on or off, the weekly email), and a mock of the
// weekly email in the look of the account emails (server/auth/emails.server.ts: white card, amber button, inline
// styles). Nothing is saved and nothing is sent.
import { useId } from "react"
import { SectionHeading } from "~/ui/heading"
import { tmdbImage } from "~/ui/navigation/bits"
import { Segmented } from "~/ui/selection/Segmented"
import { PagePart, SettingsPage } from "~/ui/settings/SettingsPage"
import { Switch } from "~/ui/toggle/Switch"
import { scoreLabels } from "~/utils/ratings"
import {
	type Entry,
	KINDS,
	type Member,
	THIS_WEEK,
	counts,
	reactionTotal,
	wishlistByTitle,
} from "./data"
import { mostly } from "./parts"
import { useInbox } from "./store"
import { useGoPage } from "./variants"

function SwitchRow({
	label,
	hint,
	checked,
	onChange,
}: {
	label: string
	hint: string
	checked: boolean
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
				onChange={onChange}
				labelledBy={`${id}-label`}
				describedBy={`${id}-hint`}
			/>
		</div>
	)
}

export function InboxSettings() {
	const inbox = useInbox()
	const go = useGoPage()
	return (
		<SettingsPage
			title="Inbox and email"
			intro="Choose what reaches your inbox and whether GoodWatch sends you a weekly email."
		>
			<div className="flex max-w-2xl flex-col gap-8">
				<PagePart
					title="In your inbox"
					hint="Things that involve you. What the people you follow watch stays in their activity, never here."
				>
					{KINDS.map((k) => (
						<SwitchRow
							key={k.kind}
							label={k.label}
							hint={k.hint}
							checked={inbox.on[k.kind]}
							onChange={(v) => inbox.setOn(k.kind, v)}
						/>
					))}
				</PagePart>
				<PagePart
					title="Weekly email"
					hint="Monday morning, with what the inbox gathered that week. It only goes out in weeks when something happened, and only with the kinds switched on above."
				>
					<Segmented
						label="Weekly email"
						value={inbox.email}
						onChange={inbox.setEmail}
						options={[
							{ key: "off", label: "Off" },
							{ key: "weekly", label: "Weekly" },
						]}
						className="w-fit"
					/>
					<p className="text-sm text-gray-400">
						{inbox.email === "off"
							? "Off until you turn it on. Members who join get the same choice; nobody is signed up for it."
							: "On. Every email has a link that turns it off in one tap."}
					</p>
					<button
						type="button"
						onClick={() => go("email")}
						className="h-9 w-fit cursor-pointer rounded-full px-4 text-sm font-bold text-gray-100 ring-1 ring-white/15 ring-inset hover:bg-white/[0.07]"
					>
						Preview this week's email
					</button>
				</PagePart>
			</div>
		</SettingsPage>
	)
}

// ---------- The weekly email ----------

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const AVATAR: Record<string, [string, string, string]> = {
	amber: ["#fbbf24", "#b45309", "#451a03"],
	rose: ["#fb7185", "#be123c", "#4c0519"],
	violet: ["#a78bfa", "#6d28d9", "#2e1065"],
	sky: ["#38bdf8", "#0369a1", "#082f49"],
	emerald: ["#34d399", "#047857", "#022c22"],
	slate: ["#e2e8f0", "#64748b", "#0f172a"],
}

/** Plain-text names for the email: "ana, lou and 4 others". */
function names(members: Member[], max = 2) {
	const h = members.map((m) => m.handle)
	if (h.length > max + 1) return `${h.slice(0, max).join(", ")} and ${h.length - max} others`
	return h.length === 1 ? h[0] : `${h.slice(0, -1).join(", ")} and ${h.at(-1)}`
}

/** Subject: the most personal thing first, then a Newly available title if there is one. */
function subjectOf(list: Entry[]) {
	const follow = list.find((e) => e.kind === "follow")
	const reply = list.find((e) => e.kind === "reply")
	const avail = list.find((e) => e.kind === "available")
	const followers = list.filter((e) => e.kind === "follow").flatMap((e) => e.who)
	const first = follow
		? `${names(followers, 1)} followed you`
		: reply
			? `${reply.who[0].handle} replied to you`
			: list.find((e) => e.kind === "achievement")
				? `You earned ${list.find((e) => e.kind === "achievement")?.achievement?.name}`
				: null
	const second = avail ? `${avail.title?.title} is on ${avail.service} now` : null
	if (first && second) return `${first}, and ${second}`
	return first ?? second ?? "Your week on GoodWatch"
}

function MailAvatar({ m }: { m: Member }) {
	const [from, to, ink] = AVATAR[m.avatar.color] ?? AVATAR.amber
	return (
		<span
			style={{
				display: "inline-block",
				width: 32,
				height: 32,
				lineHeight: "32px",
				borderRadius: 16,
				textAlign: "center",
				fontWeight: 800,
				fontSize: 14,
				color: ink,
				background: `linear-gradient(135deg, ${from}, ${to})`,
				border: "2px solid #fff",
				marginLeft: -6,
			}}
		>
			{m.handle.charAt(0).toUpperCase()}
		</span>
	)
}

const H2 = {
	margin: "28px 0 10px",
	fontSize: 13,
	fontWeight: 700,
	letterSpacing: "0.04em",
	textTransform: "uppercase" as const,
	color: "#6b7280",
}
const P = { margin: "0 0 10px", fontSize: 16, lineHeight: "24px", color: "#374151" }
const B = { color: "#111827", fontWeight: 600 }
const QUOTE = {
	margin: "6px 0 14px",
	padding: "2px 0 2px 12px",
	borderLeft: "3px solid #f59e0b",
	fontSize: 15,
	lineHeight: "22px",
	color: "#1f2937",
}

function EmailBody({ list }: { list: Entry[] }) {
	const followers = list.filter((e) => e.kind === "follow").flatMap((e) => e.who)
	const replies = list.filter((e) => e.kind === "reply")
	const reactions = list.filter((e) => e.kind === "reaction")
	const wishlist = list.filter((e) => e.kind === "neighbor" || e.kind === "available")
	const achievements = list.filter((e) => e.kind === "achievement")
	const community = list.some(counts)
	return (
		<div style={{ fontFamily: FONT, color: "#1f2937", padding: "28px 28px 24px" }}>
			<p style={{ margin: "0 0 22px", fontSize: 20, fontWeight: 900, letterSpacing: "-0.025em" }}>
				Good<span style={{ color: "#f59e0b" }}>Watch</span>
			</p>
			<h1
				style={{
					margin: "0 0 8px",
					fontSize: 24,
					lineHeight: "32px",
					fontWeight: 700,
					color: "#111827",
				}}
			>
				Your week on GoodWatch
			</h1>
			<p style={P}>
				{community
					? "Here's what happened around you since last Monday."
					: "A quiet week among members, but something you wanted landed on your services."}
			</p>

			{followers.length > 0 && (
				<>
					<p style={H2}>New followers</p>
					<p style={{ ...P, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
						<span style={{ paddingLeft: 6 }}>
							{followers.slice(0, 5).map((m) => (
								<MailAvatar key={m.handle} m={m} />
							))}
						</span>
						<span>
							<span style={B}>{names(followers, 3)}</span> followed you.
						</span>
					</p>
				</>
			)}

			{replies.length > 0 && (
				<>
					<p style={H2}>{replies.length === 1 ? "A reply" : "Replies"}</p>
					{replies.map((e) => (
						<div key={e.id}>
							<p style={{ ...P, margin: 0 }}>
								<span style={B}>{e.who[0].handle}</span> replied to {e.about}{" "}
								<span style={B}>
									{e.title?.title}
									{e.aboutDetail && (e.title ? ` · ${e.aboutDetail}` : e.aboutDetail)}
								</span>
							</p>
							<p style={QUOTE}>“{e.text}”</p>
						</div>
					))}
				</>
			)}

			{reactions.length > 0 && (
				<>
					<p style={H2}>Reactions</p>
					{reactions.map((e) => (
						<p key={e.id} style={P}>
							{e.about?.replace(/^your/, "Your")}{" "}
							<span style={B}>
								{e.title?.title}
								{e.aboutDetail && (e.title ? ` · ${e.aboutDetail}` : e.aboutDetail)}
							</span>
							:{" "}
							{reactionTotal(e) === 1
								? `a reaction from ${e.who[0].handle}`
								: `${reactionTotal(e)} reactions, from ${names(e.who)}`}
						</p>
					))}
				</>
			)}

			{wishlist.length > 0 && (
				<>
					<p style={H2}>Your Wishlist</p>
					<div>
						<div>
							{wishlistByTitle(wishlist).map((row) => (
								<div key={row.title.key} style={{ display: "flex", gap: 14, paddingBottom: 14 }}>
									<div style={{ width: 56, flexShrink: 0 }}>
										<img
											src={tmdbImage(row.title.poster, "w92")}
											alt=""
											width={56}
											height={84}
											style={{
												display: "block",
												borderRadius: 6,
												width: 56,
												height: 84,
												objectFit: "cover",
											}}
										/>
									</div>
									<div style={{ minWidth: 0 }}>
										<p style={{ ...P, margin: "0 0 2px" }}>
											<span style={B}>{row.title.title}</span>
										</p>
										{row.available && (
											<p style={{ ...P, margin: 0, fontSize: 15, color: "#4b5563" }}>
												On {row.available.service} now.
											</p>
										)}
										{row.neighbor && (
											<p style={{ ...P, margin: 0, fontSize: 15, color: "#4b5563" }}>
												{row.neighbor.who.length === 1
													? `${row.neighbor.who[0].handle}, close to your taste, gave it ${row.neighbor.scores?.[0]} (${scoreLabels[row.neighbor.scores?.[0] ?? 0]}).`
													: `${row.neighbor.who.length} of your taste neighbors rated it, mostly ${mostly(row.neighbor.scores ?? [])}.`}
											</p>
										)}
									</div>
								</div>
							))}
						</div>
					</div>
				</>
			)}

			{achievements.length > 0 && (
				<>
					<p style={H2}>{achievements.length === 1 ? "An achievement" : "Achievements"}</p>
					{achievements.map((e) => (
						<p key={e.id} style={P}>
							🏆 <span style={B}>{e.achievement?.name}</span>. {e.achievement?.line}
						</p>
					))}
				</>
			)}

			<table role="presentation" cellPadding={0} cellSpacing={0} style={{ marginTop: 22 }}>
				<tbody>
					<tr>
						<td style={{ borderRadius: 8, background: "#d97706" }}>
							<span
								style={{
									display: "inline-block",
									padding: "12px 24px",
									fontSize: 16,
									fontWeight: 600,
									color: "#ffffff",
									borderRadius: 8,
								}}
							>
								Open your inbox
							</span>
						</td>
					</tr>
				</tbody>
			</table>
			<p style={{ margin: "26px 0 0", fontSize: 13, lineHeight: "20px", color: "#6b7280" }}>
				You get this because you turned on the weekly email. It never tells you what people you
				follow watched, only things that involve you.{" "}
				<span style={{ color: "#374151", textDecoration: "underline" }}>Choose what's in it</span> ·{" "}
				<span style={{ color: "#374151", textDecoration: "underline" }}>Turn it off</span>
			</p>
		</div>
	)
}

export function EmailDigest() {
	const inbox = useInbox()
	const go = useGoPage()
	const list = inbox.entries.filter((e) => e.ago < THIS_WEEK)
	return (
		<div className="mx-auto max-w-3xl">
			<SectionHeading as="h1">The weekly email</SectionHeading>
			<p className="mt-1 max-w-prose text-[15px] text-gray-400">
				A mock: this week's inbox as Monday's email. It changes with People and with the kinds
				switched on in Settings.
			</p>
			{inbox.email === "off" && (
				<div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-white/[0.04] p-4 ring-1 ring-white/10">
					<p className="min-w-0 flex-1 text-sm text-gray-300">
						The weekly email is off, so nothing would be sent. This is what it would look like.
					</p>
					<button
						type="button"
						onClick={() => inbox.setEmail("weekly")}
						className="h-8 cursor-pointer rounded-full bg-white px-3 text-sm font-semibold text-black hover:bg-gray-200"
					>
						Turn it on
					</button>
					<button
						type="button"
						onClick={() => go("settings")}
						className="h-8 cursor-pointer rounded-full px-3 text-sm font-semibold text-gray-300 hover:bg-white/[0.07]"
					>
						Settings
					</button>
				</div>
			)}
			{list.length === 0 ? (
				<div className="mt-6 rounded-2xl bg-white/[0.04] p-6 text-center ring-1 ring-white/10">
					<p className="font-semibold text-gray-100">No email this week</p>
					<p className="mt-1 text-sm text-gray-400">
						Nothing happened that you asked to hear about, so nothing is sent.
					</p>
				</div>
			) : (
				<div className="mt-6 overflow-hidden rounded-2xl bg-[#f3f4f6] ring-1 ring-white/10">
					<div className="border-b border-gray-300 bg-white px-5 py-3 text-sm text-gray-600">
						<p>
							<span className="text-gray-400">From</span>{" "}
							<span className="font-semibold text-gray-900">GoodWatch</span>
						</p>
						<p className="mt-0.5 text-[15px] font-semibold text-gray-900">{subjectOf(list)}</p>
						<p className="mt-0.5 truncate text-gray-500">
							{list.some(counts)
								? "Here's what happened around you since last Monday."
								: "Something you wanted landed."}
						</p>
					</div>
					<div className="px-3 py-6 sm:px-6">
						<div className="mx-auto max-w-[520px] rounded-lg bg-white shadow-sm">
							<EmailBody list={list} />
						</div>
					</div>
				</div>
			)}
		</div>
	)
}
