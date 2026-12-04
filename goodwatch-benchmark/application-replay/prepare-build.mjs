// Build the real application with an empty env directory. Only unrelated startup jobs are disabled.
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const [appArg, outputArg] = process.argv.slice(2)
if (!appArg || !outputArg) throw new Error("Expected APP_DIR OUTPUT_DIR")
const app = path.resolve(appArg),
	output = path.resolve(outputArg)
const directory = path.join(app, "build/application-replay-config")
await mkdir(path.join(directory, "empty-env"), { recursive: true })
await mkdir(output, { recursive: true })
await writeFile(path.join(output, "package.json"), '{"type":"module"}\n')
try {
	await symlink(path.join(app, "node_modules"), path.join(output, "node_modules"))
} catch (error) {
	if (error.code !== "EEXIST") throw error
}
const plugin = path.join(path.dirname(fileURLToPath(import.meta.url)), "startup-plugin.mjs")
let source = await readFile(path.join(app, "vite.config.js"), "utf8")
function replaceOnce(from, to) {
	if (source.split(from).length !== 2) throw new Error(`Build configuration changed: ${from}`)
	source = source.replace(from, to)
}
replaceOnce(
	'"./app/utils/blog-linked-titles.js"',
	JSON.stringify(path.join(app, "app/utils/blog-linked-titles.js")),
)
source = `import replayStartup from ${JSON.stringify(plugin)};\n${source}`
replaceOnce(
	"export default defineConfig(({ mode, isSsrBuild }) => ({",
	`export default defineConfig(({ mode, isSsrBuild }) => ({\nroot: ${JSON.stringify(app)},\nenvDir: ${JSON.stringify(path.join(directory, "empty-env"))},`,
)
replaceOnce("plugins: [", "plugins: [replayStartup(),")
replaceOnce("remix({", `remix({buildDirectory: ${JSON.stringify(output)},`)
replaceOnce("sentryVitePlugin({", "sentryVitePlugin({telemetry: false,")
const config = path.join(directory, "vite.config.mjs")
await writeFile(config, source)
console.log(config)
