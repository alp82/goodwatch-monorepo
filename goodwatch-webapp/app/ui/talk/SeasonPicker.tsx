import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/react"
import { CheckIcon, ChevronDownIcon } from "@heroicons/react/20/solid"

export default function SeasonPicker({
	seasons,
	season,
	onSeason,
}: {
	seasons: number[]
	season: number
	onSeason: (season: number) => void
}) {
	return (
		<Listbox value={season} onChange={onSeason}>
			<ListboxButton className="group flex h-10 min-w-32 cursor-pointer items-center justify-between gap-3 rounded-lg bg-white/[0.05] pr-2.5 pl-3 text-sm font-semibold text-gray-100 tabular-nums ring-1 ring-white/10 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 data-open:bg-white/10 data-open:ring-amber-400/50">
				Season {season}
				<ChevronDownIcon
					aria-hidden
					className="size-4 text-gray-400 group-data-open:rotate-180 group-data-open:text-amber-300 motion-safe:transition-transform"
				/>
			</ListboxButton>
			<ListboxOptions
				anchor={{ to: "bottom start", gap: 6, padding: 12 }}
				modal={false}
				transition
				className="z-[1100] w-40 scroll-py-1.5 overscroll-contain rounded-xl bg-zinc-900 p-1.5 text-sm font-semibold tabular-nums shadow-xl shadow-black/50 ring-1 ring-white/15 outline-none [--anchor-max-height:min(28.25rem,50dvh)] [scrollbar-color:#52525b_transparent] [scrollbar-width:thin] data-closed:opacity-0 motion-safe:transition-opacity motion-safe:duration-150"
			>
				{seasons.map((number) => (
					<ListboxOption
						key={number}
						value={number}
						className="group flex h-10 cursor-pointer items-center justify-between rounded-lg px-3 text-gray-200 select-none data-focus:bg-white/[0.08] data-focus:text-white data-selected:bg-amber-400/10 data-selected:text-amber-300 pointer-coarse:h-11"
					>
						Season {number}
						<CheckIcon
							aria-hidden
							className="hidden size-4.5 text-amber-300 group-data-selected:block"
						/>
					</ListboxOption>
				))}
			</ListboxOptions>
		</Listbox>
	)
}
