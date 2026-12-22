/** The results endpoint's query for the Want to See list, with the name typed into it. */
export const wantQuery = (query: string, find: string) =>
	`${query}&list=want${find ? `&find=${encodeURIComponent(find)}` : ""}`
