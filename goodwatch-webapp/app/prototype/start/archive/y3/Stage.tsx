// PROTOTYPE (start page, round 6) - throwaway, never merge. variant y3: the painted room behind the title card (y's),
// with a guest's wall in it: `wall` (Wall.tsx) lies over the painting and its veil, and every loved title warms the
// room's light a touch (`.y3-warm`, a layer in the room's camera like the grade's; opacity only).
// The real room (ui/start/room) with its shelf covers, lit per spark (Light.tsx: the room's own grades, a trope's
// color softly). The room's sheet places the painting from the numbers y.css sets on `.start-stage.y3-stage`:
// - on a wide screen the painting is narrower than the screen and hangs high: the name stands on the wall, the tags
//   and the dice over the window, the sofa shows whole under the dice, and the first row of posters stands on the
//   floor in front of it. The bookcases fade into the night at the painting's sides instead of framing the screen;
// - on a phone the name stands on the wall, the sofa shows under it, and the tags and the dice stand on the floor.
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
	guest,
	wall,
	loved = 0,
	children,
}: {
	grade: Grade
	/** The spark's own color, for the glow behind its name; null for none. */
	hue: string | null
	/** The covers on the room's bookcases. */
	shelf: readonly ShelfTitle[]
	labelledBy: string
	/** A guest's page: the grid's posters are a bit bigger (y.css `[data-y3-guest]`). */
	guest: boolean
	/** A guest's frames in the room. */
	wall?: ReactNode
	/** How many titles hang on the wall: the room is that much warmer. */
	loved?: number
	children: ReactNode
}) {
	return (
		<section aria-labelledby={labelledBy} className="start-stage y3-stage" style={SCENE_STYLE} {...(guest ? { "data-y3-guest": "" } : {})}>
			<div className="y3-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<Light grade={grade} />
					{wall ? <div aria-hidden className="y3-warm" style={{ "--y3-loved": loved } as CSSProperties} /> : null}
				</StartRoom>
				<div aria-hidden className="y3-veil" />
				{hue && (
					<div aria-hidden key={hue} className="y3-glow" style={{ "--y3-hue": hue } as CSSProperties} />
				)}
				{wall}
			</div>
			<div className="y3-stage-in">{children}</div>
		</section>
	)
}
