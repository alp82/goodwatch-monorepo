// The title pages and blog addresses the sitemap lists. The sitemap files are bundled into the server build, as for the
// Top lists (top-lists.server.ts), so a deploy indexes exactly the pages of the files it serves under /sitemaps/: the
// weekly job's commit of new files moves the robots tags with them. domain/listed-pages.ts
import { listedTitlePaths, sitemapPaths } from "~/domain/listed-pages"
import movieSitemap from "../../public/sitemaps/sitemap_movie_detail_0.xml?raw"
import showSitemap from "../../public/sitemaps/sitemap_show_detail_0.xml?raw"
import staticSitemap from "../../public/sitemaps/sitemap_static.xml?raw"

const titles = listedTitlePaths(movieSitemap, showSitemap)
const statics = new Set(sitemapPaths(staticSitemap))

/** Whether the sitemap lists the title page at this canonical path (`/movie/238-the-godfather`). */
export const isListedTitle = (path: string) => titles.has(path)

/** Whether sitemap_static.xml lists this path (`/blog`, `/blog/<slug>`). */
export const isListedStatic = (path: string) => statics.has(path)
