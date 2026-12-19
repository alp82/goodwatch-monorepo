// The search field over a list of reviews: the Reviews page (which submits its form) and Review more.
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid"
import { type ComponentPropsWithoutRef, forwardRef } from "react"

const ICON = "absolute inset-y-0 left-0 flex items-center px-3 text-gray-400"

export const TitleSearchField = forwardRef<
	HTMLInputElement,
	Omit<ComponentPropsWithoutRef<"input">, "type" | "className"> & {
		/** The icon submits the form around the field. */
		submits?: boolean
	}
>(function TitleSearchField({ submits = false, ...input }, ref) {
	return (
		<div className="relative order-last w-full text-sm sm:order-none sm:ml-auto sm:w-56">
			{submits ? (
				<button type="submit" className={`${ICON} hover:text-white`} aria-label="Search">
					<MagnifyingGlassIcon className="size-4" />
				</button>
			) : (
				<span className={`${ICON} pointer-events-none`} aria-hidden>
					<MagnifyingGlassIcon className="size-4" />
				</span>
			)}
			<input
				type="search"
				ref={ref}
				maxLength={200}
				aria-label="Search titles"
				placeholder="Search titles"
				{...input}
				className="h-10 w-full rounded-xl bg-white/5 pr-3 pl-9 ring-1 ring-white/10"
			/>
		</div>
	)
})
