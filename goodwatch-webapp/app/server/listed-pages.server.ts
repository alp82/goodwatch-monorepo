// The indexed title pages and the blog addresses. The title cohort files (700 movies, 300 shows, frozen since 2026-12-18)
// are no longer in the sitemap (owner decision Q158, 2026-12-22), but their pages stay indexed: they are bundled into
// the server build, as for the Top lists (top-lists.server.ts), so a deploy indexes exactly the titles of the files it
// ships. sitemap_static.xml is bundled the same way for the blog. domain/listed-pages.ts
import { listedTitlePaths, sitemapPaths } from "~/domain/listed-pages"
import movieCohort from "../content/title-cohort-movies.xml?raw"
import showCohort from "../content/title-cohort-shows.xml?raw"
import staticSitemap from "../../public/sitemaps/sitemap_static.xml?raw"

const titles = listedTitlePaths(movieCohort, showCohort)
const statics = new Set(sitemapPaths(staticSitemap))

/** Whether the title page at this canonical path (`/movie/238-the-godfather`) is in the indexed cohort. */
export const isListedTitle = (path: string) => titles.has(path)

/** Whether sitemap_static.xml lists this path (`/blog`, `/blog/<slug>`). */
export const isListedStatic = (path: string) => statics.has(path)
