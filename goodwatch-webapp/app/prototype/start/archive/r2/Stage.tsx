// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r2 (from y, z4): the painted room behind the
// title card. The real room (ui/start/room) with its shelf covers, lit per spark (Light.tsx: the room's own grades, a
// trope's color softly). The room's sheet places the painting from the numbers r2.css sets on `.start-stage.r2-stage`:
// - on a wide screen the painting is narrower than the screen and hangs high: the name stands on the wall, the tags
//   and the dice over the window, the sofa shows whole under the dice, and the first row of posters stands on the
//   floor in front of it. The bookcases fade into the night at the painting's sides instead of framing the screen;
// - below 1024 px (round 8) the name, its line, the tags and the dice stand as one block, each right under the other;
//   the sofa comes after them, in a band over the results that a short screen gives up, so the first row of posters
//   is in sight on arrival. `rows` are the block's heights for the spark on show (model.ts `cardRows`).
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
	rows,
	children,
}: {
	grade: Grade
	/** The spark's own color, for the glow behind its name; null for none. */
	hue: string | null
	/** The covers on the room's bookcases. */
	shelf: readonly ShelfTitle[]
	labelledBy: string
	/** A guest's page: the grid's posters are a bit bigger (r2.css `[data-r2-guest]`). */
	guest: boolean
	/** A phone's title card: the lines its tags take, and its height in px. */
	rows: { tags: number; height: number }
	children: ReactNode
}) {
	const style = {
		...SCENE_STYLE,
		"--r2-trows": rows.tags,
		"--r2-ch": `${rows.height}px`,
	} as CSSProperties
	return (
		<section aria-labelledby={labelledBy} className="start-stage r2-stage" style={style} {...(guest ? { "data-r2-guest": "" } : {})}>
			<div className="r2-room">
				<StartRoom night={0.06} camera={1} titles={shelf}>
					<Light grade={grade} />
				</StartRoom>
				<div aria-hidden className="r2-veil" />
				{hue && (
					<div aria-hidden key={hue} className="r2-glow" style={{ "--r2-hue": hue } as CSSProperties} />
				)}
			</div>
			<div className="r2-stage-in">{children}</div>
		</section>
	)
}
