// The front page of a streaming service, for a streaming hint: it knows the service, not the title's own page. The
// names in the list are for whoever reads it. For server code: a page gets the address with its hint (`service.site`). A service that isn't listed gets no link.
import sites from "./service-sites.json" with { type: "json" }

const byService = new Map(sites.flatMap(({ ids, site }) => ids.map((id) => [id, site] as const)))

export const serviceSite = (id: number): string | null => byService.get(id) ?? null
