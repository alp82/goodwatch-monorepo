// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant m: the painted room behind the sentence.
// The real room (ui/start/room) with its shelf covers and its color grade (Light.tsx: each spark lights the room in
// its own color, a trope's softly). The room's sheet places the painting from the numbers m.css sets on
// `.start-stage.m-stage`: the room is framed on its nook (the window, the sofa, the lamp), its top cut so both sit
// high on the first screen, and the bookcases at its sides go over into night instead of standing as tall walls.
import type { CSSProperties, ReactNode } from "react"
import type { Grade } from "~/ui/start/lighting/grades"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"
import { StartRoom } from "~/ui/start/room/StartRoom"
import { START_ROOM, START_ROOM_PHONE } from "~/ui/start/room/scene"
import { sceneStyle } from "~/ui/start/stage/placement"
import { Light } from "./Light"

const SCENE_STYLE = sceneStyle(START_ROOM, START_ROOM_PHONE) as CSSProperties

export function Stage({
	grade,
	hue,
	shelf,
	labelledBy,
	open,
	bare,
	children,
}: {
	grade: Grade
	/** The spark's own color, for the glow behind the sentence; null for none. */
	hue: string | null
	/** The covers on the room's bookcases. */
	shelf: readonly ShelfTitle[]
	labelledBy: string
	/** The quiz stands on the floor instead of the row: the floor is as tall as the quiz needs. */
	open?: boolean
	/** Nothing stands on the row's bar but its arrows (a member's page): where there are none, the bar is a gap. */
	bare?: boolean
	children: ReactNode
}) {
	return (
		<section
			aria-labelledby={labelledBy}
			className="start-stage m-stage"
			style={SCENE_STYLE}
			{...(open ? { "data-m-open": "" } : {})}
			{...(bare ? { "data-m-bare": "" } : {})}
		>
			<div className="m-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<Light grade={grade} />
				</StartRoom>
				<div aria-hidden className="m-veil" />
				{hue && (
					<div aria-hidden key={hue} className="m-glow" style={{ "--m-hue": hue } as CSSProperties} />
				)}
			</div>
			<div className="m-stage-in">{children}</div>
		</section>
	)
}
