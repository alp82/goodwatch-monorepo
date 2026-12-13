import { readFileSync, writeFileSync } from "node:fs"
// The deploy context contains only the webapp. Copy the catalogue fields the evaluator needs.
const data = JSON.parse(
	readFileSync(
		new URL("../../docs/implementation/community-badges/catalogue.json", import.meta.url),
		"utf8",
	),
)
data.badges = data.badges.map(({ id, name, family, condition, unit, secret, steps, backfill }) => ({
	id,
	name,
	family,
	condition,
	unit,
	secret,
	steps,
	backfill,
}))
writeFileSync(
	new URL("../app/domain/badge-catalogue.json", import.meta.url),
	JSON.stringify({ tiers: data.tiers, badges: data.badges }, null, "\t") + "\n",
)
