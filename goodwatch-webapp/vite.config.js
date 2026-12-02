import { createHash } from "node:crypto"
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { basename, join, resolve } from "node:path"
import mdx from "@mdx-js/rollup"
import { vitePlugin as remix } from "@remix-run/dev"
import { installGlobals } from "@remix-run/node"
import { sentryVitePlugin } from "@sentry/vite-plugin"
import tailwindcss from "@tailwindcss/vite"
import remarkGfm from "remark-gfm"
import { defineConfig } from "vite"
// import { remixDevTools } from "remix-development-tools/vite";
import tsconfigPaths from "vite-tsconfig-paths"
import { remarkLinkedTitles } from "./app/utils/blog-linked-titles.js"

// The esbuild that Vite itself depends on: npm nests it under Vite, because another package pins an older one at the
// top level.
const require = createRequire(import.meta.url)
const { build: bundleWorker } = createRequire(require.resolve("vite"))("esbuild")

installGlobals()

// The query encoder worker thread and the share card renderer process each need their own file next to the
// server bundle. query-encoder.server.ts and card-renderer/pool.server.ts load them from there. The two are plain
// JavaScript and are copied, together with svg-filters.js, which the renderer imports. The workers that load the
// search index and the title snapshot share TypeScript modules
// with the server, so each is bundled into one file there (search-index.server.ts and
// title-snapshot/prepare-worker.server.ts start them). A bundle that fails, fails the build.
const SEPARATE_ENTRIES = [
	"app/server/search-ranking/query-encoder.worker.js",
	"app/server/card-renderer/render.child.js",
	"app/server/card-renderer/svg-filters.js",
]
const BUNDLED_WORKERS = [
	"app/server/search-ranking/search-index.worker.ts",
	"app/server/title-snapshot/title-snapshot.worker.ts",
]
// The related map's engine as one minified classic script among the client build's files, with a content hash in its
// name like Vite's own files, so that it is served, compressed, cached for a year, and kept for other builds the same
// way. A title page loads it before hydration. The server reads its address from a small file next to the server
// bundle (app/server/related-map.server.ts).
const RELATED_MAP_SCRIPT = {
	entry: "app/ui/related-map/inline.ts",
	name: "related-map",
	list: "related-map.assets.json",
}
function separateEntryFiles() {
	let root
	let outDir
	let ssr = false
	return {
		name: "separate-entry-files",
		apply: "build",
		configResolved(config) {
			root = config.root
			outDir = config.build.outDir
			ssr = Boolean(config.build.ssr)
		},
		async closeBundle() {
			if (!ssr) return
			for (const file of SEPARATE_ENTRIES)
				copyFileSync(join(root, file), resolve(root, outDir, basename(file)))
			await bundleWorker({
				entryPoints: BUNDLED_WORKERS.map((file) => join(root, file)),
				outdir: resolve(root, outDir),
				// Flat, next to index.js: without it esbuild keeps each entry's directory.
				entryNames: "[name]",
				bundle: true,
				platform: "node",
				format: "esm",
				target: "node24",
				external: ["node:*"],
				tsconfig: join(root, "tsconfig.json"),
			})
			// The scheduled hub builder uses the same server modules as a page. Keep runtime
			// packages external and load the ranking's bundled sitemap XML as Vite's ?raw does.
			await bundleWorker({
				entryPoints: [join(root, "app/server/browse/hub/prepare-hubs.ts")],
				outdir: resolve(root, outDir),
				bundle: true,
				platform: "node",
				format: "esm",
				target: "node24",
				packages: "external",
				loader: { ".xml": "text" },
				tsconfig: join(root, "tsconfig.json"),
			})
			const built = await bundleWorker({
				entryPoints: [join(root, RELATED_MAP_SCRIPT.entry)],
				bundle: true,
				minify: true,
				write: false,
				platform: "browser",
				format: "iife",
				target: "es2019",
				tsconfig: join(root, "tsconfig.json"),
			})
			const script = built.outputFiles[0].contents
			const hash = createHash("sha256").update(script).digest("base64url").slice(0, 8)
			// The client build's files are next to the server's: build/client/assets and build/server.
			const assets = resolve(root, outDir, "../client/assets")
			mkdirSync(assets, { recursive: true })
			writeFileSync(join(assets, `${RELATED_MAP_SCRIPT.name}-${hash}.js`), script)
			writeFileSync(
				resolve(root, outDir, RELATED_MAP_SCRIPT.list),
				JSON.stringify({ script: `/assets/${RELATED_MAP_SCRIPT.name}-${hash}.js` }),
			)
		},
	}
}

// The recommendation, share list, title actions, watch log, episode list and tracking prototypes are kept in the repository for context, and so is
// the harness that mounts the real episode tracking components on the prototypes' fixtures (prototype.episode-tracking-real). They are
// routes in development only: a production build leaves the routes out, and the stylesheet doesn't get the
// class names that only they use (about a quarter of its rules).
const PROTOTYPES = {
	// Files in app/routes.
	routes: [
		"prototype.media-language-ui*",
		"prototype.rec-*",
		"prototype.share-list*",
		"prototype.title-actions*",
		"prototype.watch-log*",
		"prototype.episode-list*",
		"prototype.episode-tracking*",
		"prototype.tracking*",
		"prototype.my-library*",
		"prototype.import-preview*",
	],
	// Directories in app/ui that only those routes import.
	ui: [
		"prototype-rec-*",
		"prototype-share-list",
		"prototype-title-actions",
		"prototype-watch-log",
		"prototype-episode-list",
		"prototype-episode-list-2",
		"prototype-episode-list-3",
		"prototype-episode-list-4",
		"prototype-episode-tracking",
		"prototype-tracking-hub",
		"prototype-my-library",
	],
}
const PROTOTYPE_SOURCES = [
	...PROTOTYPES.routes.map((name) => `./routes/${name}`),
	...PROTOTYPES.ui.map((name) => `./ui/${name}`),
]
const PROTOTYPE_MODULE = new RegExp(
	`/app/(${PROTOTYPE_SOURCES.map((source) =>
		source.slice(2).replace(/[.]/g, "\\.").replace(/\*/g, "[^/]*"),
	).join("|")})(/|\\.[^/]*$|$)`,
)
const TAILWIND_ENTRY = /\/app\/tailwind\.css$/
const APP_MODULE_FILE = /\/app\/.*\.[jt]sx?$/

// Swiper's stylesheet embeds an icon font for its own arrow buttons (1.6 KB of the compressed stylesheet). Every
// carousel here brings its own buttons, so no element uses that font.
const SWIPER_ICON_FONT = /@font-face\s*\{[^}]*swiper-icons[^}]*\}/
const SWIPER_OWN_ARROWS = /swiper-button-(prev|next)(?![\w-])|createElements/

// Trim shared and feature-owned stylesheets. The two hooks run around the Tailwind plugin:
// - Before it, in a production build: tell Tailwind not to read the prototypes' files, so their class names stay out.
// - After it: drop Swiper's unused icon font, including when its CSS follows a feature chunk.
// A missing class or font fails silently, so both cuts stop the build when code starts to need what they left out:
// a module of the build that is a prototype file, or app code that uses Swiper's own arrow buttons.
function leanStylesheet() {
	const entry = (id) => TAILWIND_ENTRY.test(id.split("?", 1)[0])
	return {
		before: {
			name: "lean-stylesheet:sources",
			apply: "build",
			enforce: "pre",
			transform(code, id) {
				const file = id.split("?", 1)[0]
				if (PROTOTYPE_MODULE.test(file))
					this.error(
						`${file} is a prototype file, and the production stylesheet has no class names from it. Move the code out of the prototype, or change PROTOTYPES in vite.config.js.`,
					)
				if (APP_MODULE_FILE.test(file) && SWIPER_OWN_ARROWS.test(code))
					this.error(
						`${file} uses Swiper's own arrow buttons, and the stylesheet has no icon font for them. Bring your own buttons (see ui/ListSwiper.tsx), or keep the font: SWIPER_ICON_FONT in vite.config.js.`,
					)
				if (!entry(id) || !code.includes("@import")) return
				return {
					code: `${code}\n${PROTOTYPE_SOURCES.map((source) => `@source not "${source}";`).join("\n")}\n`,
					map: null,
				}
			},
		},
		after: {
			name: "lean-stylesheet:fonts",
			enforce: "pre",
			transform(code, id) {
				if (!STYLE_SHEET.test(id) || !SWIPER_ICON_FONT.test(code)) return
				return { code: code.replace(SWIPER_ICON_FONT, ""), map: null }
			},
		},
	}
}

// Client chunking. Every route module is an entry point for Rollup, and Rollup gives each module that a different set
// of entry points shares its own file. A title page loaded 88 files that way, 53 of them under 2 KB (one icon each).
// The rules, first match wins:
// 1. Libraries that every page loads get a chunk per library group. They change only with a dependency update, so their
//    file names stay the same across deploys and a returning visitor keeps them in the browser cache.
// 2. Everything else that the root route or the browser entry imports is on every page anyway. App code goes to
//    `shell`, which changes with most deploys, and the remaining library code to `vendor`.
// 3. Small helpers shared by several initial routes also go to `shell` to avoid separate requests. A helper
//    shared only by dialogs or by components of a single page stays with those features. A style sheet never goes there.
// 3a. Except the title page's small shared modules, which stay with its code, see TITLE_PAGE_MODULE.
// 4. Feature modules that load together get one chunk per group, see FEATURE_CHUNKS.
// 5. Rollup splits the rest by route, as before.
// Rollup puts a module's own imports into the same manual chunk unless a rule names another one. Rule 3 therefore only
// takes modules whose imports are on every page already or match rule 3 themselves, so it can't pull a large module or
// a library such as framer-motion onto every page.
const VENDOR_CHUNKS = [
	// React, the router, and the query provider bootstrap together on every document.
	// Keep the framework independent of the application modules that change with deployments.
	[
		"framework",
		/\/node_modules\/(react|react-dom|scheduler|@remix-run\/[^/]+|react-router|react-router-dom|turbo-stream|@tanstack\/(react-query|query-core))\//,
	],
	["supabase", /\/node_modules\/(@supabase\/[^/]+|cookie)\//],
	["motion", /\/node_modules\/framer-motion\//],
	[
		"headless",
		/\/node_modules\/(@headlessui\/react|@react-aria\/[^/]+|@react-stately\/[^/]+|@floating-ui\/[^/]+|@tanstack\/(react-virtual|virtual-core)|tabbable)\//,
	],
]
const BUNDLER_HELPERS = /^\0(commonjsHelpers\.js|vite\/)/
const SHELL_ROOTS = /\/app\/(root|entry\.client)\.tsx$/
const APP_MODULE = /\/app\/(?!routes\/)/
// A shared module above this size stays with the routes that use it.
const SHARED_SMALL_MODULE_MAX_BYTES = 3_000
// Strikes a balance between the bytes paid on every first visit and separate requests when a route needs a helper.
const SHARED_SMALL_MODULE_MIN_ROUTES = 6
// Rule 3 never takes a style sheet. Its module is a stub of a few bytes, but its rules go wherever its chunk goes, and
// the shell's style sheets block the first paint of every page. The intro film's style sheet (76 KB, 13 KB compressed)
// went there once a second module imported it.
const STYLE_SHEET = /\.css($|\?)/

// Rule 4: modules that always load together but that Rollup would split, because different sets of routes import each.
// The title action set (score control, Want to See, Seen, Not interested) is on the first view of every title page and
// was four files there. A group lists every module it should hold: a module that a group's module imports and that no
// rule names is pulled into the group, for every page that uses it. That is why the mutation hooks, which the home page
// also loads, are a group of their own.
const FEATURE_CHUNKS = [
	// Home, title pages, Discover and Browse all import the format switch on their initial route.
	// It uses only React and the router. Serve it in the existing shell request.
	["shell", /\/app\/ui\/title-kind\/TitleKindControl\.tsx$/],
	// The Discover form uses the request, filter and exact-match helpers together. Other search entry points share them.
	[
		"discover-query",
		/\/app\/(domain\/(discover-search|exact-search)|ui\/discover\/discover-search-request)\.ts$/,
	],
	// A list row's score, owner mark and service logos draw together; poster cards use the same pieces.
	// Group the small presentations independently from the controls that write a score.
	[
		"score-badges",
		/\/app\/(utils\/ratings|ui\/(poster-card\/(OwnerScore|ScorePill|pill-parts|services)|list-row\/RowScores|profile\/format))\.tsx?$/,
	],
	// The viewer and editor use the same card model, scaling, design helpers and list navigation.
	// Each design still loads separately, and only the editor opens the full picker.
	[
		"share-card",
		/\/app\/ui\/(share-card\/(ScaledCard|SelectedCard\.browser|model|kit)|share-lists\/ListToolbar)\.tsx?$/,
	],
	["user-data", /\/app\/hooks\/useUserDataMutations\.ts$/],
	// The status words of a tracked show (tracking/status-look.ts) ride here: the poster cards' actions and the title
	// page's Seen and score both use them and both load this group. Rule 3 would put them into every page's shell; in
	// tracking/gate.tsx, which is in the title-page group below, they made every page with poster cards load that group
	// at the first interaction.
	[
		"title-actions",
		/\/app\/ui\/(title-actions\/(ScoreControl|TitleScore|TitleActionSet|useTitleActions|ActionButton)|user\/actions\/ScoreAction|tracking\/status-look)\.tsx?$/,
	],
	// Icons on the first view of every title page that Rollup gave a file each (0.5 to 1.1 KB), because other pages
	// share them too: the fingerprint's back arrow, the questions' sparkles, the section headers' icons, the copy-link
	// mark, the rows' chevrons. As files of their own they put the title page over its script budget.
	[
		"title-icons",
		/\/node_modules\/@heroicons\/react\/24\/(outline|solid)\/esm\/(BookOpenIcon|CheckIcon|ChevronDownIcon|ChevronLeftIcon|ChevronRightIcon|FingerPrintIcon|LinkIcon|SparklesIcon|Squares2X2Icon|UserIcon)\.js$/,
	],
	// More icons on the first view of the title page (the sections' headers, find, the verdict, where to watch) that
	// only a few pages that aren't landing surfaces share. Not in title-icons: the start page loads that one.
	[
		"title-page-icons",
		/\/node_modules\/@heroicons\/react\/24\/outline\/esm\/(AdjustmentsHorizontalIcon|ChartBarIcon|FilmIcon|MagnifyingGlassIcon|ShieldCheckIcon|StarIcon|TvIcon|UserGroupIcon)\.js$/,
	],
	// The title page's own modules that the explorer shares (the You block's Seen and score, the episode tracking gate)
	// and the episode grid's parts that the verdict's rating chips use. Rollup gave them six files on the title page.
	[
		"title-page",
		/\/app\/ui\/(title-actions\/(TitleControl|SeenScore)|details\/hero\/(seen-score-faces|RatingChips)|tracking\/gate|details\/episode-grid\/(EpisodeSkeleton|SeasonOverview|SeasonStrip|ScoreTile|strip-layout|grid-model|scale))\.tsx?$/,
	],
	// The title page's modules that a lazy part or the tropes page uses too, on the first view of a title page and its
	// sub-pages: the page's small controls (page-ui: the tropes page's lists and search use them) and the episode grid's
	// view state (the season details). Rollup gave each a file of its own on the title page. The episode link's model
	// is a group of its own because the stats page uses it too: pulled in here, it would bring these parts there.
	[
		"title-page-parts",
		/\/app\/ui\/details\/(page-ui|episode-grid\/(episode-view|use-episode-link))\.tsx?$/,
	],
	["episode-link", /\/app\/domain\/(episode-link|tracking\/episode-alignment)\.ts$/],
	// Small modules that a first view of a title page and of Discover needs: the crude trope names and the name that
	// covers them, the characters' portrait addresses. As two files they were one request more.
	[
		"first-view-names",
		/\/app\/(domain\/(tropes\/crude|character-portraits)|ui\/(tropes\/TropeName|character-quick-view\/portraits))\.tsx?$/,
	],
]

// Rule 3a: the title page's small modules that its lazy parts and its sub-pages share too (the reading line, the video
// list, the find bus and marks, the people query, the service links, the rail's stores, the sub-pages' paths, the
// tropes' data) stay with the title page's own code. Rule 3 would put them into every page's shell.
const TITLE_PAGE_MODULE =
	/\/app\/ui\/details\/(ProgressIndex|SegmentedTabs|opener\/(Bars|stage-geometry|videos)|find\/(find-bus|highlight|mark-style)|fingerprint-section\/styles|people\/usePeople|rail\/(rail-model|spy)|streaming|sub-page\/paths|tropes\/tropes-data)\.tsx?$/

// Rule 5: small modules that several late parts share and that must not ride with every page. Rule 3 would put them
// into the shell, being small and shared. The words of "newly available" (#456) are needed by the hub, home's doors,
// My shows and My movies, none of which is on a landing surface's first view.
const LATE_CHUNKS = [
	["newly-available", /\/app\/(domain\/newly-available-words|ui\/my-pages\/LandedRow)\.tsx?$/],
	// The click-to-load facades of "Talked about now" (#558), shared by the title page's section and the start page's
	// row, and the YouTube frame the trailer dialog loads on its click. None is on a first view.
	["social-embed", /\/app\/ui\/social-embed\/[^/]+\.tsx?$/],
]

function clientChunks() {
	const vendorChunk = (id) => {
		if (!id.includes("/node_modules/")) return undefined
		for (const [name, pattern] of VENDOR_CHUNKS) if (pattern.test(id)) return name
	}
	// The modules that are loaded on every page: what the root route and the browser entry import, directly or through
	// other static imports. Collected once, when Rollup asks about the first module.
	let everyPage
	const isOnEveryPage = (id, { getModuleInfo, getModuleIds }) => {
		if (!everyPage) {
			everyPage = new Set()
			const queue = [...getModuleIds()].filter((moduleId) => SHELL_ROOTS.test(moduleId))
			for (const moduleId of queue) {
				if (everyPage.has(moduleId)) continue
				everyPage.add(moduleId)
				queue.push(...(getModuleInfo(moduleId)?.importedIds ?? []))
			}
		}
		return everyPage.has(id)
	}
	// Count route entries that statically import a helper. A module can have many importers and still only be
	// used by an editor after it opens. Stop walking at the shell and once a subtree reaches the threshold.
	let routeCounts
	const isSharedByInitialRoutes = (id, graph) => {
		if (!routeCounts) {
			routeCounts = new Map()
			for (const entry of graph.getModuleIds()) {
				if (!entry.includes("/app/routes/") || !graph.getModuleInfo(entry)?.isEntry) continue
				const seen = new Set()
				const queue = [entry]
				for (const moduleId of queue) {
					if (seen.has(moduleId) || !moduleId.includes("/app/") || isOnEveryPage(moduleId, graph))
						continue
					seen.add(moduleId)
					const count = routeCounts.get(moduleId) ?? 0
					if (count >= SHARED_SMALL_MODULE_MIN_ROUTES) continue
					routeCounts.set(moduleId, count + 1)
					queue.push(...graph.getModuleInfo(moduleId).importedIds)
				}
			}
		}
		return (routeCounts.get(id) ?? 0) >= SHARED_SMALL_MODULE_MIN_ROUTES
	}
	const isSharedSmallModule = (id, graph, depth = 0) => {
		const info = graph.getModuleInfo(id)
		if (!info || id.includes("/node_modules/") || !APP_MODULE.test(id) || STYLE_SHEET.test(id))
			return false
		if (info.importers.length < 2 && depth === 0) return false
		if ((info.code?.length ?? 0) > SHARED_SMALL_MODULE_MAX_BYTES) return false
		return info.importedIds.every(
			(imported) =>
				isOnEveryPage(imported, graph) ||
				(depth < 3 && isSharedSmallModule(imported, graph, depth + 1)),
		)
	}
	return (id, graph) => {
		// The bundler's own helpers (CommonJS interop, the dynamic import preloader) have no imports and every chunk may
		// use them. They live in the lowest chunk, or the library chunks would import the shell and the shell them.
		if (BUNDLER_HELPERS.test(id)) return "framework"
		const vendor = vendorChunk(id)
		if (vendor) return vendor
		// Route modules stay entry points of their own: Remix loads them by name.
		if (SHELL_ROOTS.test(id) || graph.getModuleInfo(id)?.isEntry) return undefined
		if (isOnEveryPage(id, graph)) return id.includes("/node_modules/") ? "vendor" : "shell"
		for (const [name, pattern] of LATE_CHUNKS) if (pattern.test(id)) return name
		if (TITLE_PAGE_MODULE.test(id)) return undefined
		// A group's modules stay in their group even when small and shared (rule 3 would put them into the shell).
		for (const [name, pattern] of FEATURE_CHUNKS) if (pattern.test(id)) return name
		if (isSharedSmallModule(id, graph) && isSharedByInitialRoutes(id, graph)) return "shell"
		return undefined
	}
}

// Browser code imports utils/auth.ts for its hooks. That module also holds the server's session check, which imports
// the Supabase packages. The browser uses none of that: it loads the Supabase client on first use, through the
// dynamic import in utils/supabase-browser.ts. Rollup still kept the packages as an import of every page, because
// they don't declare themselves free of side effects (the auth package patches `globalThis` when it loads). This
// says so for them: a file of these packages that nothing is imported from is left out. A file that is in use keeps
// everything it does when it loads.
const UNUSED_IS_SAFE_TO_DROP = /\/node_modules\/(@supabase\/[^/]+|cookie)\//

export default defineConfig(({ mode, isSsrBuild }) => ({
	// resvg is a native module used only on the server to render share cards. Keep the client dependency scan away
	// from it, or the optimizer fails on its .node binary and the dev server can't serve client scripts.
	optimizeDeps: { exclude: ["@resvg/resvg-js"] },
	define: {
		"process.env.NODE_ENV": JSON.stringify(mode),
	},

	server: {
		port: 3003,
	},

	plugins: [
		// remixDevTools(),
		// Blog posts (app/content/blog/*/post.mdx) become React at build time; nothing of MDX runs in the browser. It
		// comes before Remix, which only reads JavaScript.
		// A footnote's link back is the arrow as text (U+FE0E): without it, phones draw the arrow as a colored emoji.
		// Each post also exports the titles it links to, for its link-preview card (app/utils/blog-linked-titles.js).
		{
			enforce: "pre",
			...mdx({
				remarkPlugins: [remarkGfm, remarkLinkedTitles],
				remarkRehypeOptions: {
					footnoteBackContent: "↩︎",
					footnoteBackLabel: (n) => `Back to note ${n + 1} in the text`,
				},
			}),
		},
		remix({
			serverMinify: false,
			// Tests next to their route are never routes: loading one would run it, and its import hooks would break
			// module resolution for the server.
			ignoredRouteFiles: [
				"**/*.test.*",
				...(process.argv.some((arg) => arg === "vite:build" || arg === "build")
					? PROTOTYPES.routes.map((name) => `**/${name}`)
					: []),
			],
			// TODO remove
			// serverModuleFormat: "cjs",
		}),
		tsconfigPaths({
			denyFiles: {
				client: ["**/server/**/*"],
			},
			denyImports: {
				client: ["fs-extra", /^node:/],
			},
		}),
		sentryVitePlugin({
			disable: process.env.SENTRY_DISABLE_AUTO_UPLOAD === "true",
			org: "goodwatch",
			project: "webapp",
		}),
		leanStylesheet().before,
		tailwindcss(),
		leanStylesheet().after,
		separateEntryFiles(),
	],

	experimental: {
		// A lazy chunk's preloads follow the chunk: their addresses are relative to the script that asks for them, not
		// to the page. A page can get its scripts from the static hostname (see app/utils/asset-url.ts).
		renderBuiltUrl: (filename, { hostType, ssr }) =>
			!ssr && hostType === "js" && filename.endsWith(".js") ? { relative: true } : undefined,
	},

	build: {
		// A second compression pass reduces the scripts every visitor downloads. Limit worker memory
		// during the production build; SSR keeps the existing unminified output.
		minify: isSsrBuild ? false : "terser",
		terserOptions: { maxWorkers: 3, compress: { passes: 2 } },
		sourcemap: true,
		rollupOptions: isSsrBuild
			? undefined
			: {
					treeshake: {
						moduleSideEffects: (id) => !UNUSED_IS_SAFE_TO_DROP.test(id),
					},
					output: {
						manualChunks: clientChunks(),
					},
				},
	},
}))
