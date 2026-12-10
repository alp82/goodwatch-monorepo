import { Window } from "happy-dom"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { MemoryRouter } from "react-router-dom"
import { setServerAssetBase } from "~/utils/asset-url"
import { ShelfCovers } from "./ShelfCovers"
import { StartRoom } from "./StartRoom"
import { startRoomPreloads } from "./room-pictures"

const render = (base: string) => {
	setServerAssetBase(() => base)
	return {
		preloads: startRoomPreloads(),
		html: renderToStaticMarkup(
			<MemoryRouter>
				<StartRoom night={0.55} camera={1} titles={[]} />
			</MemoryRouter>,
		),
	}
}
const rooms = { origin: render(""), static: render("https://static.example.com") }

const window = new Window()
// happy-dom has no layout engine. Deliver the browser's initial ResizeObserver notification.
let notifyResize: () => void = () => {}
Object.assign(globalThis, {
	window,
	document: window.document,
	ResizeObserver: class {
		constructor(callback: () => void) {
			notifyResize = callback
		}
		observe() {}
		disconnect() {}
	},
	MutationObserver: window.MutationObserver,
	getComputedStyle: window.getComputedStyle.bind(window),
	IS_REACT_ACT_ENVIRONMENT: true,
})
const { createRoot } = await import("react-dom/client")
const host = window.document.createElement("div")
const root = createRoot(host as unknown as Element)
await act(async () =>
	root.render(
		<div className="start-stage">
			<div>
				<div className="start-room-landscape">
					<img
						alt=""
						ref={(img) => {
							if (img) Object.defineProperty(img, "offsetWidth", { value: 1200 })
						}}
					/>
				</div>
				<ShelfCovers
					titles={[
						{
							media_type: "movie",
							tmdb_id: 1,
							title: "A film",
							release_year: 2000,
							poster_path: "/poster.jpg",
							goodwatch_overall_score_normalized_percent: 80,
						},
					]}
				/>
			</div>
		</div>,
	),
)
await act(async () => {
	notifyResize()
	await window.happyDOM.waitUntilComplete()
})
const shelf = host.querySelector(".start-shelf")
await act(async () => {
	shelf
		?.querySelector("[data-shelf-cover]")
		?.dispatchEvent(new window.PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }))
})
const cover = {
	text: shelf?.textContent,
	interactive: shelf?.querySelectorAll("a, button, [role=button], [tabindex]").length,
}
await act(async () => root.unmount())
console.log(`__ROOM_RESOURCES__${JSON.stringify({ rooms, cover })}`)
