// No unofficial fallback: the catalog has no uploader identity or embedding-permission data with which to
// distinguish authorized promotional uploads from fan uploads. YouTube's player enforces current restrictions.
// The flagged Naruto AnimeLab upload is unverified despite TMDB marking it official; the VIZ uploads remain.
// The Inception upload aRDEd1BAdc8 refuses YouTube oEmbed access (401), so do not offer it for embedding.
// Applied to trailers, clips and featurettes before shaping or caching the title.
export const TITLE_VIDEO_PREDICATE = `site = 'YouTube' AND official = true
	AND site_key ~ '([A-Za-z0-9_]|-){11}'
	AND site_key NOT IN ('j2hiC9BmJlQ', 'aRDEd1BAdc8')`
