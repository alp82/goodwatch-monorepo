import { badgeAccess, type ProfileVisibility } from "../../domain/profile.ts"
import { type Badge, ladder } from "../../domain/badges.ts"
export function present(b: Badge, step: number, have: number, fresh: number, owner: boolean) {
	const locked = b.secret && !step
	const steps = locked ? [] : ladder(b, step)
	return {
		index: b.index,
		family: b.family,
		locked,
		name: locked ? "Secret badge" : b.name,
		id: locked ? "locked-" + b.index : b.id,
		condition: locked ? "Earn this badge to reveal its name and steps." : b.condition,
		unit: locked ? "" : b.unit,
		steps,
		step,
		have: owner && !locked ? have : undefined,
		fresh: owner && !locked ? fresh : 0,
	}
}
type Earner = {
	handle: string
	seen: boolean
	visibility: ProfileVisibility
	blocked: boolean
	step: number
}
export function people(rows: Earner[], step: number) {
	return rows
		.filter((r) => r.step >= step && badgeAccess(r.visibility, "member", r.seen, r.blocked).read)
		.map((r) => r.handle)
}
export const rarityText = (count: number, percent: number) =>
	count < 10
		? "Fewer than 10 members"
		: count.toLocaleString("en-US") +
			" members · " +
			(percent < 0.1 ? "<0.1" : Number(percent.toFixed(1))) +
			"% of active members"
export type Card = Omit<ReturnType<typeof present>, "have"> & {
	have?: number
	titles: { name: string; href: string }[]
	following: string[]
	rarity: string[]
}
