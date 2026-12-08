import { ArrowUpRightIcon } from "@heroicons/react/20/solid"
import { ChevronLeftIcon } from "@heroicons/react/24/outline"
import { ChevronRightIcon, FilmIcon, TvIcon } from "@heroicons/react/24/solid"
import {
	type ComponentProps,
	type ComponentType,
	type ReactNode,
	createContext,
	useContext,
	useId,
} from "react"
import { DiscordMark, DiscordPath } from "~/ui/footer/links"
import { emblemPaths, GoodWatchG, GoodWatchWordmark } from "./GoodWatchWordmark"

type Icon = ComponentType<{ className?: string }>
const artwork = [
	{ name: "film", Icon: FilmIcon, viewBox: "0 0 24 24" },
	{ name: "tv", Icon: TvIcon, viewBox: "0 0 24 24" },
	{ name: "discord", Icon: DiscordMark, viewBox: "0 0 127.14 96.36" },
	{ name: "external", Icon: ArrowUpRightIcon, viewBox: "0 0 20 20" },
	{ name: "prev", Icon: ChevronLeftIcon, viewBox: "0 0 24 24" },
	{ name: "next", Icon: ChevronRightIcon, viewBox: "0 0 24 24" },
] as const
const Scope = createContext<string | undefined>(undefined)

/** One set per mounted site shell. A standalone illustration or exported image draws its own paths. */
export function SiteArtwork({ children }: { children: ReactNode }) {
	const prefix = useId()
	return (
		<Scope.Provider value={prefix}>
			<svg
				width="0"
				height="0"
				className="absolute pointer-events-none"
				aria-hidden="true"
				focusable="false"
			>
				<defs>
					{emblemPaths({ id: `${prefix}-g` })}
					{artwork.map(({ name, Icon }) => (
						<g key={name} id={`${prefix}-${name}`}>
							{Icon === DiscordMark ? <DiscordPath /> : <Icon />}
						</g>
					))}
				</defs>
			</svg>
			{children}
		</Scope.Provider>
	)
}

function useEmblemId() {
	const prefix = useContext(Scope)
	return prefix && `${prefix}-g`
}

export function SiteEmblem(props: ComponentProps<typeof GoodWatchG>) {
	return <GoodWatchG {...props} emblemId={useEmblemId()} />
}

export function SiteWordmark(props: ComponentProps<typeof GoodWatchWordmark>) {
	return <GoodWatchWordmark {...props} emblemId={useEmblemId()} />
}

/** Decorative icons only. Each link or button supplies its own accessible name. */
export function SiteIcon({ icon: Icon, className }: { icon: Icon; className?: string }) {
	const prefix = useContext(Scope)
	const shape = artwork.find((entry) => entry.Icon === Icon)
	if (!prefix || !shape) return <Icon className={className} aria-hidden />
	return (
		<svg
			className={Icon === DiscordMark ? `fill-current ${className ?? ""}` : className}
			viewBox={shape.viewBox}
			aria-hidden="true"
			focusable="false"
		>
			<use href={`#${prefix}-${shape.name}`} />
		</svg>
	)
}
