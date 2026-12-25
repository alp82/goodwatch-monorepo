// The Weekly email as mail apps get it (Inbox spec, section 5; the owner's pick of 2026-12-13): the Wishlist titles
// that landed, with posters, first; then the week among members as a short letter, faces before each line, replies
// quoted and the week's reaction emoji in a row with their counts; then badges. Parts with nothing in them are left
// out.
//
// Real email HTML: tables, inline styles in longhand (Outlook's Word engine drops shorthand), a 600 px card that
// Outlook gets through a conditional table, w92 posters with sizes, alt text and a background so the email reads
// with images off, and a dark scheme for the mail apps that honour `prefers-color-scheme` (Apple Mail, iOS Mail,
// Outlook's apps) or Outlook.com's `data-ogsc`. Gmail ignores both and re-colours by itself. The look, the wordmark
// and the amber button are the account emails' (server/auth/emails.server.ts). Every member-written word is escaped.
import type { WeeklyPick } from "./weekly-picks.ts"
import { badgeHue } from "../../domain/badge-colours.ts"
import type { InboxLineView } from "../../domain/inbox.ts"
import { INBOX_PATH, SETTINGS_PATHS } from "../../domain/member-paths.ts"
import {
	type Face,
	QUIET_WEEK,
	type WeeklyContent,
	isPremiere,
	rangeLabel,
	type WeeklyDetails,
	visibleArrivals,
	weeklyHeadline,
} from "../../domain/weekly-email.ts"

export interface WeeklyEmail {
	subject: string
	preheader: string
	html: string
	text: string
}

const ENTITIES: Record<string, string> = {
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	'"': "&quot;",
	"'": "&#39;",
}
const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c)

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
/** Longhand type: Outlook's Word engine ignores the `font` shorthand. */
const type = (size: number, line: number, weight = 400, extra = "") =>
	`font-family:${FONT};font-size:${size}px;line-height:${line}px;font-weight:${weight};${extra}`

// Light colours inline; the dark scheme overrides them by class.
const C = {
	page: "#f3f4f6",
	card: "#ffffff",
	ink: "#111827",
	text: "#374151",
	muted: "#6b7280",
	faint: "#9ca3af",
	rule: "#e5e7eb",
	pill: "#f3f4f6",
	amber: "#d97706",
	brand: "#f59e0b",
}
const DARK: [string, string][] = [
	["gw-page", "background-color:#0b0f19!important"],
	["gw-card", "background-color:#161d2b!important"],
	["gw-ink", "color:#f9fafb!important"],
	["gw-text", "color:#d1d5db!important"],
	["gw-muted", "color:#9ca3af!important"],
	["gw-faint", "color:#6b7280!important"],
	["gw-rule", "border-color:#263042!important"],
	["gw-pill", "background-color:#1f2937!important;color:#e5e7eb!important"],
	["gw-poster", "background-color:#263042!important"],
	["gw-face", "border-color:#161d2b!important"],
	["gw-service", "color:#ffbd82!important"],
	["gw-match", "color:#68efd5!important"],
	["gw-word", "color:#f9fafb!important"],
]

const AVATAR: Record<string, [string, string]> = {
	amber: ["#f59e0b", "#451a03"],
	rose: ["#e11d48", "#ffffff"],
	violet: ["#7c3aed", "#ffffff"],
	sky: ["#0284c7", "#ffffff"],
	emerald: ["#059669", "#ffffff"],
	slate: ["#64748b", "#ffffff"],
}

const MAX_REPLIES = 5
const MAX_BADGES = 5
const MAX_EMOJI = 6

function absolute(site: string, href: string) {
	return /^https?:\/\//.test(href) ? href : `${site}${href.startsWith("/") ? "" : "/"}${href}`
}

const posterUrl = (path: string) =>
	`https://image.tmdb.org/t/p/w92${path.startsWith("/") ? "" : "/"}${path}`

// ---------- Pieces ----------

const P = (inner: string, extra = "", cls = "gw-text", colour = C.text) =>
	`<p class="${cls}" style="margin:0;${type(16, 24)}color:${colour};${extra}">${inner}</p>`

const strong = (inner: string) =>
	`<b class="gw-ink" style="color:${C.ink};font-weight:700;">${inner}</b>`

function link(site: string, href: string, inner: string) {
	return `<a href="${esc(absolute(site, href))}" class="gw-ink" style="color:${C.ink};font-weight:600;text-decoration:none;">${inner}</a>`
}

function handleLink(site: string, handle: string) {
	return link(site, `/u/${encodeURIComponent(handle)}`, `@${esc(handle)}`)
}

/** "@ana", "@ana and @ben", "@ana, @ben and @cy", "@ana, @ben and 4 others", each a link to the profile. */
function names(site: string, handles: readonly string[]) {
	if (handles.length > 3)
		return `${handleLink(site, handles[0])}, ${handleLink(site, handles[1])} and ${handles.length - 2} others`
	return handles
		.map((h, i) => (i === 0 ? "" : i === handles.length - 1 ? " and " : ", ") + handleLink(site, h))
		.join("")
}

/** "your review of Dune", the post's words as the link to it. */
function post(site: string, line: InboxLineView) {
	const name = line.title
		? `${esc(line.title.name)}${line.detail ? ` · ${esc(line.detail)}` : ""}`
		: esc(line.detail ?? "")
	return `${esc(line.about ?? "")} ${link(site, line.href, name)}`
}

function face(site: string, f: Face, size: number, first: boolean) {
	const box = `width:${size}px;height:${size}px;border-radius:${size}px;border:2px solid ${C.card};margin-left:${first ? 0 : -8}px;`
	if (f.avatar.url)
		return `<td style="padding:0;"><img src="${esc(absolute(site, f.avatar.url))}" width="${size}" height="${size}" alt="" class="gw-face gw-poster" style="display:block;${box}background-color:${C.rule};"></td>`
	const [bg, fg] = AVATAR[f.avatar.color] ?? AVATAR.amber
	return `<td style="padding:0;"><div class="gw-face" style="${box}background-color:${bg};color:${fg};${type(Math.round(size * 0.45), size, 700)}text-align:center;">${esc(f.handle.charAt(0).toUpperCase())}</div></td>`
}

/** Up to three small overlapping faces, a letter line's lead. Mail apps without negative margins set them side by side. */
function faces(site: string, list: readonly Face[], size = 22) {
	if (!list.length) return ""
	return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${list
		.slice(0, 3)
		.map((f, i) => face(site, f, size, i === 0))
		.join("")}</tr></table>`
}

function poster(line: InboxLineView, w = 46) {
	const h = Math.round(w * 1.5)
	const path = line.title?.poster
	const box = `display:block;width:${w}px;height:${h}px;border-radius:6px;background-color:${C.rule};`
	if (!path) return `<div class="gw-poster" style="${box}"></div>`
	return `<img src="${esc(posterUrl(path))}" width="${w}" height="${h}" alt="${esc(line.title?.name ?? "")}" class="gw-poster" style="${box}${type(10, 13, 600)}color:${C.muted};border:0;">`
}

function heading(text: string, first: boolean) {
	return `<h2 class="gw-ink gw-rule" style="margin:${first ? 0 : 28}px 0 16px;padding-top:${first ? 0 : 24}px;border-top:${first ? "0" : `1px solid ${C.rule}`};${type(17, 24, 700)}color:${C.ink};">${esc(text)}</h2>`
}

/** A row: a fixed lead cell and the words. */
function row(leadWidth: number, lead: string, body: string, gap = 12, below = 18) {
	return `<tr><td width="${leadWidth}" valign="top" style="width:${leadWidth}px;padding:2px ${gap}px ${below}px 0;">${lead}</td><td valign="top" style="padding:0 0 ${below}px;">${body}</td></tr>`
}
const rows = (inner: string) =>
	`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${inner}</table>`

function more(site: string, n: number, what: string) {
	if (n <= 0) return ""
	return P(
		`And ${n} more ${what} in ${link(site, INBOX_PATH, "your Inbox")}.`,
		`margin:0 0 4px;${type(14, 20)}`,
		"gw-muted",
		C.muted,
	)
}

// ---------- Parts ----------

/** "Premiere" after the name of a show that premiered on the service: the pages' PremiereTag. */
const premiereTag = `<span class="gw-pill" style="display:inline-block;padding:0 7px;border-radius:6px;background-color:${C.pill};${type(12, 20, 700)}color:${C.text};white-space:nowrap;">Premiere</span>`

const arrivalNoun = (n: number) => (n === 1 ? "arrival" : "arrivals")

function arrivalsPart(site: string, c: WeeklyContent) {
	const shown = visibleArrivals(c)
	const rest = c.arrivals.length - shown.length
	return (
		rows(
			shown
				.map((l) =>
					row(
						46,
						link(site, l.href, poster(l)),
						P(
							`${link(site, l.href, esc(l.title?.name ?? ""))} is on ${esc(l.service ?? "your services")} now.${isPremiere(l) ? ` ${premiereTag}` : ""}`,
							"padding-top:2px;",
						) +
							(l.onWishlist === false
								? ""
								: P("It's on your Want to See list.", `${type(14, 20)}`, "gw-muted", C.muted)),
						14,
						16,
					),
				)
				.join(""),
		) + more(site, rest, arrivalNoun(rest))
	)
}

/** The week's emoji as pills with their counts, the most used first. */
function emojiRow(c: WeeklyContent) {
	const shown = c.emoji.slice(0, MAX_EMOJI)
	const rest = c.emoji.slice(MAX_EMOJI).reduce((n, [, k]) => n + k, 0)
	return `<div style="margin-top:2px;">${shown
		.map(
			([e, n]) =>
				`<span class="gw-pill" style="display:inline-block;margin:6px 4px 0 0;padding:2px 9px;border-radius:12px;background-color:${C.pill};${type(13, 22, 700)}color:${C.text};"><span style="font-size:15px;">${esc(e)}</span>&nbsp;${n}</span>`,
		)
		.join("")}${
		rest
			? `<span class="gw-muted" style="display:inline-block;margin:6px 0 0 2px;${type(13, 22, 600)}color:${C.muted};">+${rest}</span>`
			: ""
	}</div>`
}

function quote(line: InboxLineView) {
	const words = line.covered ?? line.quote
	if (!words) return ""
	return `<p class="gw-muted gw-rule" style="margin:6px 0 0;padding-left:10px;border-left:3px solid ${C.rule};${type(15, 22, 400, "font-style:italic;")}color:${C.muted};">${esc(words)}</p>`
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function reactionTargets(c: WeeklyContent, describe: (l: InboxLineView) => string) {
	const posts = c.reactions.slice(0, 2).map(describe)
	const others = c.reactions.length - posts.length
	return posts.join(" and ") + (others ? " and " + count(others, "more post") : "")
}

function membersPart(site: string, c: WeeklyContent) {
	const lines: string[] = []
	const { handles } = c.followers
	if (handles.length)
		lines.push(
			row(
				44,
				faces(site, c.followers.faces),
				P(
					handles.length === 1
						? `${handleLink(site, handles[0])} followed you.`
						: `${strong(count(handles.length, "person", "people"))} followed you: ${names(site, handles)}.`,
				),
				10,
			),
		)
	for (const l of c.replies.slice(0, MAX_REPLIES))
		lines.push(
			row(
				44,
				faces(site, l.actors),
				P(
					`${names(site, l.handles)} ${l.kind === "list-comment" ? "commented on" : "replied to"} ${post(site, l)}`,
				) + quote(l),
				10,
			),
		)
	if (c.reactions.length) {
		const total = c.emoji.reduce((n, [, k]) => n + k, 0)
		const reactors: Face[] = []
		for (const f of c.reactions.flatMap((l) => l.actors))
			if (!reactors.some((x) => x.handle === f.handle)) reactors.push(f)
		lines.push(
			row(
				44,
				faces(site, reactors),
				P(`${strong(count(total, "reaction"))} on ${reactionTargets(c, (l) => post(site, l))}`) +
					emojiRow(c),
				10,
			),
		)
	}
	return rows(lines.join("")) + more(site, c.replies.length - MAX_REPLIES, "replies")
}

function badgeMark(index: number) {
	const [light, deep] = badgeHue(index)
	return `<div style="width:32px;height:32px;border-radius:32px;background-color:${deep};color:${light};${type(16, 32, 700)}text-align:center;">&#9733;</div>`
}

function badgesPart(site: string, c: WeeklyContent) {
	const shown = c.badges.slice(0, MAX_BADGES)
	return (
		rows(
			shown
				.map((l) => {
					const index = l.badge?.index ?? 0
					const [, deep] = badgeHue(index)
					const label = esc(l.badge?.label ?? "")
					const words =
						l.kind === "badge-launch"
							? strong(label)
							: `You reached <a href="${esc(absolute(site, l.href))}" class="gw-b${index % 14}" style="color:${deep};font-weight:700;text-decoration:none;">${label}</a>`
					return row(32, link(site, l.href, badgeMark(index)), P(words, "padding-top:4px;"), 12, 14)
				})
				.join(""),
		) + more(site, c.badges.length - shown.length, "badge steps")
	)
}

function button(site: string, label: string) {
	return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0;"><tr><td style="border-radius:8px;background-color:${C.amber};"><a href="${esc(absolute(site, INBOX_PATH))}" style="display:inline-block;padding:12px 24px;${type(16, 24, 600)}color:#ffffff;text-decoration:none;border-radius:8px;">${esc(label)}</a></td></tr></table>`
}

function picksPart(site: string, picks: readonly WeeklyPick[]) {
	const [lead, ...posters] = picks
	if (!lead?.backdrop) return ""
	const heading = (words: string) =>
		`<h2 class="gw-ink" style="margin:0 0 15px;${type(21, 26, 700)}color:${C.ink};">${words}</h2>`
	const image = (pick: WeeklyPick, path: string, width: number) => {
		const src = `https://image.tmdb.org/t/p/${width === 520 ? "w780" : "w185"}/${path.replace(/^\//, "")}`
		return link(
			site,
			pick.href,
			`<img class="gw-poster" src="${esc(src)}" width="${width}" alt="${esc(pick.title)}" style="display:block;width:100%;height:auto;border:0;border-radius:8px;background-color:${C.rule};">`,
		)
	}
	const title = (pick: WeeklyPick, size: number) =>
		link(
			site,
			pick.href,
			`<span style="display:block;${type(size, size + 4, 700)}overflow-wrap:anywhere;">${esc(pick.title)}</span>`,
		)
	const note = (s: string) => P(esc(s), `margin-top:4px;${type(14, 20)}`)
	const cells = (body: (pick: WeeklyPick) => string) =>
		posters
			.map(
				(p, i) =>
					`<td valign="top" width="33.33%" style="padding:0 ${i === 2 ? 0 : 6}px 0 ${i === 0 ? 0 : 6}px;">${body(p)}</td>`,
			)
			.join("") + `<td width="33.33%"></td>`.repeat(3 - posters.length)
	const more = posters.length
		? heading(posters.length === 3 ? "Three more for you" : "More for you") +
			`<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="table-layout:fixed;"><tr>${cells(
				(p) =>
					image(p, p.poster, 164) +
					P(`${p.match}% match`, `margin:10px 0 4px;${type(13, 18, 700)}`, "gw-match", "#06765d") +
					title(p, 15),
			)}</tr><tr>${cells((p) => (p.service ? note(p.service === "Amazon Prime Video" ? "Prime Video" : p.service) : ""))}</tr></table>`
		: ""
	const label = [lead.service, `${lead.match}% match`].filter(Boolean).join(" · ")
	return rows(`<tr><td height="28"></td></tr><tr><td style="padding-top:25px;border-top:1px solid ${C.rule};" class="gw-rule">${heading("Watch next")}${image(lead, lead.backdrop, 520)}</td></tr>
 <tr><td style="padding:16px 0 26px;">${P(esc(label), `margin-bottom:5px;${type(12, 17, 700)}letter-spacing:1px;text-transform:uppercase;`, "gw-service", "#994209")}${title(lead, 23)}${note(lead.detail)}</td></tr>
 ${more ? `<tr><td>${more}</td></tr>` : ""}`)
}

function footer(site: string, offUrl: string) {
	const a = (href: string, words: string) =>
		`<a href="${esc(href)}" class="gw-muted" style="color:${C.muted};text-decoration:underline;">${esc(words)}</a>`
	return `<p style="margin:28px 0 0;${type(14, 22, 600)}">${a(absolute(site, SETTINGS_PATHS.inbox), "Choose what's in it")}<span class="gw-faint" style="color:${C.faint};">&nbsp;&nbsp;·&nbsp;&nbsp;</span>${a(offUrl, "Turn it off")}</p>`
}

/** Badge colours read on white as they are; on the dark card each takes its light tone. */
function badgeDarkRules(c: WeeklyContent) {
	const used = new Set(c.badges.map((l) => (l.badge?.index ?? 0) % 14))
	return [...used].map((i) => [`gw-b${i}`, `color:${badgeHue(i)[0]}!important`] as [string, string])
}

function darkCss(c: WeeklyContent) {
	const rules = [...DARK, ...badgeDarkRules(c)]
	const media = rules.map(([cls, css]) => `.${cls}{${css}}`).join("\n")
	const ogsc = rules.map(([cls, css]) => `[data-ogsc] .${cls}{${css}}`).join("\n")
	return `@media (prefers-color-scheme: dark){\n${media}\n}\n${ogsc}`
}

// ---------- Plain text ----------

const plainPost = (l: InboxLineView) =>
	`${l.about} ${l.title?.name ?? l.detail ?? ""}${l.title && l.detail ? ` · ${l.detail}` : ""}`

function plain(site: string, c: WeeklyContent, offUrl: string, picks: readonly WeeklyPick[]) {
	const out = ["Your week on GoodWatch", rangeLabel(c.window), ""]
	if (!c.memberLines && c.arrivals.length) out.push(QUIET_WEEK, "")
	if (c.arrivals.length) {
		out.push("LANDED ON YOUR SERVICES")
		const shown = visibleArrivals(c)
		for (const l of shown)
			out.push(
				`- ${isPremiere(l) ? "Premiere: " : ""}${l.title?.name} is on ${l.service ?? "your services"} now.${l.onWishlist === false ? "" : " It's on your Want to See list."} ${absolute(site, l.href)}`,
			)
		const rest = c.arrivals.length - shown.length
		if (rest) out.push(`And ${rest} more ${arrivalNoun(rest)} in your Inbox.`)
		out.push("")
	}
	if (c.memberLines) {
		out.push("AMONG MEMBERS")
		const at = (hs: readonly string[]) =>
			hs.length > 3
				? `@${hs[0]}, @${hs[1]} and ${hs.length - 2} others`
				: hs.map((h, i) => (i === 0 ? "" : i === hs.length - 1 ? " and " : ", ") + `@${h}`).join("")
		if (c.followers.handles.length) out.push(`- ${at(c.followers.handles)} followed you.`)
		for (const l of c.replies.slice(0, MAX_REPLIES)) {
			out.push(
				`- ${at(l.handles)} ${l.kind === "list-comment" ? "commented on" : "replied to"} ${plainPost(l)}`,
			)
			const words = l.covered ?? l.quote
			if (words) out.push(`  "${words}"`)
		}
		if (c.reactions.length) {
			const total = c.emoji.reduce((n, [, k]) => n + k, 0)
			out.push(
				`- ${count(total, "reaction")}: ${c.emoji.map(([e, n]) => `${e} ${n}`).join("  ")} on ${reactionTargets(c, plainPost)}`,
			)
		}
		out.push("")
	}
	if (c.badges.length) {
		out.push("BADGES")
		for (const l of c.badges.slice(0, MAX_BADGES))
			out.push(
				l.kind === "badge-launch" ? `- ${l.badge?.label}` : `- You reached ${l.badge?.label}`,
			)
		out.push("")
	}
	out.push(`Open your Inbox: ${absolute(site, INBOX_PATH)}`, "")
	if (picks.length) {
		out.push("WATCH NEXT")
		for (const [i, p] of picks.entries()) {
			if (i === 1) out.push("", picks.length === 4 ? "THREE MORE FOR YOU" : "MORE FOR YOU")
			out.push(
				[p.title, p.service, `${p.match}% match`, i === 0 ? p.detail : null]
					.filter(Boolean)
					.join(" · "),
				absolute(site, p.href),
			)
		}
		out.push("")
	}
	out.push(
		`Choose what's in it: ${absolute(site, SETTINGS_PATHS.inbox)}`,
		`Turn it off: ${offUrl}`,
		"",
		"GoodWatch · https://goodwatch.app",
		"",
	)
	return out.join("\n")
}

// ---------- The whole email ----------

/** The email for one member's week. `offUrl` is their signed one-tap off link. */
export function weeklyEmail(
	c: WeeklyContent,
	{
		site,
		offUrl,
		picks = [],
		aiRating,
	}: {
		site: string
		offUrl: string
		picks?: readonly WeeklyPick[]
		aiRating?: WeeklyDetails["aiRating"]
	},
): WeeklyEmail {
	const { subject, preheader } = weeklyHeadline(c, { pick: picks[0], aiRating })
	const parts: [string, string][] = []
	if (c.arrivals.length) parts.push(["Landed on your services", arrivalsPart(site, c)])
	if (c.memberLines) parts.push(["Among members", membersPart(site, c)])
	if (c.badges.length) parts.push(["Badges", badgesPart(site, c)])
	const intro =
		!c.memberLines && c.arrivals.length
			? P(esc(QUIET_WEEK), "margin:0 0 24px;", "gw-muted", C.muted)
			: ""
	const body = `<p class="gw-word" style="margin:0 0 24px;${type(20, 28, 900, "letter-spacing:-0.025em;")}color:#1f2937;">Good<span style="color:${C.brand};">Watch</span></p>
<h1 class="gw-ink" style="margin:0;${type(26, 32, 700)}color:${C.ink};">Your week on GoodWatch</h1>
<p class="gw-muted" style="margin:6px 0 28px;${type(15, 22)}color:${C.muted};">${esc(rangeLabel(c.window))}</p>
${intro}
${parts.map(([h, html], i) => heading(h, i === 0) + html).join("\n")}
${button(site, "Open your Inbox")}
${picksPart(site, picks)}
${footer(site, offUrl)}`
	const html = `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(subject)}</title>
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
body{margin:0;padding:0;-webkit-text-size-adjust:100%}
a{text-decoration:none}
@media (max-width:480px){.gw-pad{padding:28px 20px!important}.gw-outer{padding:12px 8px!important}}
${darkCss(c)}
</style>
</head>
<body class="gw-page" style="margin:0;padding:0;background-color:${C.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(preheader)}${"&#8199;&#65279;&#847;".repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="gw-page" style="background-color:${C.page};">
<tr><td align="center" class="gw-outer" style="padding:32px 16px;">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="gw-card" style="max-width:600px;background-color:${C.card};border-radius:8px;">
<tr><td class="gw-pad" style="padding:36px 40px;${type(16, 24)}color:${C.text};">
${body}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
<p class="gw-faint" style="margin:16px 0 0;${type(12, 18)}color:${C.faint};">GoodWatch · goodwatch.app</p>
</td></tr>
</table>
</body>
</html>
`
	return { subject, preheader, html, text: plain(site, c, offUrl, picks) }
}
