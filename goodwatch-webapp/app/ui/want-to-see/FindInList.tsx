// Finds a title by name in the Want to See list, as you type.
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { useEffect, useRef, useState } from "react"

const PAUSE_MS = 250

export function FindInList({
	value,
	onChange,
}: {
	value: string
	onChange: (text: string) => void
}) {
	const [text, setText] = useState(value)
	const sent = useRef(value)
	const timer = useRef<ReturnType<typeof setTimeout>>()
	useEffect(() => {
		if (value === sent.current) return
		sent.current = value
		setText(value)
	}, [value])
	useEffect(() => () => clearTimeout(timer.current), [])
	const send = (next: string) => {
		clearTimeout(timer.current)
		const words = next.trim()
		if (words === sent.current) return
		sent.current = words
		onChange(words)
	}
	return (
		<label className="flex h-11 min-w-0 flex-1 items-center gap-3 lg:h-9 lg:min-w-36">
			<MagnifyingGlassIcon className="size-5 shrink-0 text-amber-400" aria-hidden />
			<input
				type="search"
				value={text}
				autoComplete="off"
				enterKeyHint="search"
				aria-label="Find in your list"
				placeholder="Find in your list"
				onChange={(event) => {
					const next = event.target.value
					setText(next)
					clearTimeout(timer.current)
					timer.current = setTimeout(() => send(next), PAUSE_MS)
				}}
				onKeyDown={(event) => {
					if (event.key === "Enter") send(text)
					if (event.key === "Escape" && text) {
						event.preventDefault()
						setText("")
						send("")
					}
				}}
				className="w-full min-w-0 border-0 bg-transparent p-0 text-base font-semibold text-white outline-none placeholder:text-gray-500 focus:ring-0 lg:text-[15px] [&::-webkit-search-cancel-button]:hidden"
			/>
			{text && (
				<button
					type="button"
					aria-label="Clear"
					onClick={() => {
						setText("")
						send("")
					}}
					className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-400 hover:bg-white/10 hover:text-white"
				>
					<XMarkIcon className="size-5" aria-hidden />
				</button>
			)}
		</label>
	)
}
