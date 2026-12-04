// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant l: the painted room behind the title card.
// The real room (ui/start/room) with its shelf covers and its color grade: each spark lights the room in its own
// color (Light.tsx: a trope's color tints it softly). The room's sheet places the painting from the numbers l.css
// sets on `.start-stage.l-stage`: the painting is a little wider than the screen and hangs higher than in variant h,
// so the wall and the window stand behind the words, the sofa's back shows between the dice and the results, and
// the bookcases at both edges go over into night instead of standing as tall columns.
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
	children,
}: {
	grade: Grade
	/** The spark's own color, for the glow behind its name; null for none. */
	hue: string | null
	/** The covers on the room's bookcases. */
	shelf: readonly ShelfTitle[]
	labelledBy: string
	children: ReactNode
}) {
	return (
		<section aria-labelledby={labelledBy} className="start-stage l-stage" style={SCENE_STYLE}>
			<div className="l-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<Light grade={grade} />
				</StartRoom>
				<div aria-hidden className="l-veil" />
				{hue && (
					<div aria-hidden key={hue} className="l-glow" style={{ "--l-hue": hue } as CSSProperties} />
				)}
			</div>
			<div className="l-stage-in">{children}</div>
		</section>
	)
}
