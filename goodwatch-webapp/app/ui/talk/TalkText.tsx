import { useState } from "react"
import { CoverHost } from "~/ui/tropes/covered"
import { SpoilerRun } from "~/ui/tropes/SpoilerRun"
import { revealText } from "./talk-api"

type Props = {
	target: string
	scope: "title" | "episode" | "list"
	text: string | null
	spoiler: boolean
	cover?: string | null
	compact?: boolean
}

export function TalkText({ target, scope, text, spoiler, cover, compact }: Props) {
	const className = `mt-1 text-[15px] leading-relaxed break-words whitespace-pre-line text-gray-200 ${compact ? "line-clamp-4" : ""}`
	if (!spoiler && !cover) return <p className={className}>{text}</p>
	return (
		<TalkSpoiler
			key={target}
			load={() => revealText(target, scope)}
			text={text}
			cover={cover}
			className={className}
		/>
	)
}

/** Authors and viewers who have watched already have the words. Only fetch withheld words on demand. */
export function TalkSpoiler({
	load,
	text,
	cover,
	className,
}: Pick<Props, "text" | "cover"> & {
	className: string
	load: () => Promise<string | null>
}) {
	const [loaded, setLoaded] = useState<string | null>(null)
	const [shown, setShown] = useState(false)
	const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle")
	const words = text ?? loaded
	const toggle = async () => {
		if (status === "loading") return
		if (words === null) {
			setStatus("loading")
			const result = await load().catch(() => null)
			if (result === null) return setStatus("failed")
			setLoaded(result)
			setStatus("idle")
		}
		setShown(!shown)
	}
	return (
		<>
			<CoverHost on as="div" className={className}>
				<SpoilerRun shown={shown} onToggle={toggle} tint="#fbbf24">
					{words ?? <span className="inline-block h-[1em] w-56 max-w-full" />}
				</SpoilerRun>
			</CoverHost>
			{!shown && (cover || status !== "idle") && (
				<output className="mt-0.5 block text-xs text-gray-400">
					{status === "failed"
						? "Couldn't load it. Tap to try again."
						: status === "loading"
							? "Loading…"
							: cover}
				</output>
			)}
		</>
	)
}
