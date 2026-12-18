// The title pages the sitemap lists. The title sitemap files are bundled into the server build, as for the Top lists
// (top-lists.server.ts), so a deploy indexes exactly the title pages of the files it serves under /sitemaps/: the weekly
// job's commit of new files moves the robots tags with them. domain/listed-pages.ts
import { listedTitlePaths } from "~/domain/listed-pages"
import movieSitemap from "../../public/sitemaps/sitemap_movie_detail_0.xml?raw"
import showSitemap from "../../public/sitemaps/sitemap_show_detail_0.xml?raw"

const listed = listedTitlePaths(movieSitemap, showSitemap)

/** Whether the sitemap lists the title page at this canonical path (`/movie/238-the-godfather`). */
export const isListedTitle = (path: string) => listed.has(path)
