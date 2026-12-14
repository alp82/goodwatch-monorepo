import "react"
import "react-dom/server"
import "@remix-run/react"
import "react-router-dom/server.js"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as nodeModule from "node:module"
import { test } from "node:test"
import ts from "typescript"
import "../../../server/title-filter/test-alias.ts"

const app = new URL("../../../", import.meta.url).href
const { registerHooks } = nodeModule as unknown as {
	registerHooks(hooks: {
		load(url: string, context: unknown, next: (url: string, context: unknown) => unknown): unknown
	}): void
}
registerHooks({
	load(url, context, next) {
		if (!url.startsWith(app) || !url.endsWith(".tsx")) return next(url, context)
		return {
			format: "module",
			shortCircuit: true,
			source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
				compilerOptions: {
					module: ts.ModuleKind.ESNext,
					target: ts.ScriptTarget.ESNext,
					jsx: ts.JsxEmit.ReactJSX,
				},
			}).outputText,
		}
	},
})

const { createElement: h } = await import("react")
const { renderToStaticMarkup } = await import("react-dom/server")
const { StaticRouter } = await import("react-router-dom/server.js")
const { TropeProse } = await import("./TropeProse.tsx")
const { tropeIntro } = await import("../../../domain/tropes/intro.ts")
const { resolveLinks } = await import("../../../domain/tropes/text-links.ts")

const own = [
	"A rifle on the wall is a *promise*, kept by [the gun](Main/ChekhovsGun) and **nobody** else. Nothing here is long.",
	"Later on, the long part starts and keeps going for a good while so that it lands behind Read more on every screen size there is. ||In the end the rifle fires and the hero dies.|| A [lost link](Main/NoPageOfOurs) stays plain.",
].join("\n\n")

function render(text: string) {
	const intro = tropeIntro("", text)
	const marks = intro.marks?.prose ?? []
	const prose = {
		paragraphs: intro.prose,
		links: marks.map((m) =>
			resolveLinks(m.links, (page) =>
				page === "ChekhovsGun" ? { slug: "chekhovs-gun", color: "#f00" } : null,
			),
		),
		em: marks.map((m) => m.em),
		spoilers: marks.map((m) => m.spoilers),
	}
	return renderToStaticMarkup(
		h(
			StaticRouter,
			{ location: "/movies/tropes/x" },
			h(TropeProse, { of: "X", prose, kind: "movie" }),
		),
	)
}

test("the server HTML holds the whole intro: links, emphasis, and the rest behind Read more", () => {
	const html = render(own)
	assert.match(html, /<em>promise<\/em>/)
	assert.match(html, /<strong class="font-semibold">nobody<\/strong>/)
	assert.match(html, /href="\/movies\/tropes\/chekhovs-gun"[^>]*>the gun<\/a>/)
	// A link to a page we don't have is plain text.
	assert.match(html, /A lost link stays plain\./)
	assert.doesNotMatch(html, /NoPageOfOurs/)
	assert.match(html, /keeps going for a good while/)
	assert.match(html, /Read more/)
})

test("a spoiler is in the HTML, hidden behind a labelled control until pressed", () => {
	const html = render(own)
	assert.match(
		html,
		/<span role="button" tabindex="0" aria-expanded="false" aria-label="Spoiler, hidden. Press to show it."[^>]*class="gw-isp"><span class="gw-isp-words" aria-hidden="true">In the end the rifle fires and the hero dies\.<\/span><\/span>/,
	)
})

test("emphasis inside a link's words is set inside the link, with no stars", () => {
	const html = render(
		"A [*loaded* gun](Main/ChekhovsGun) waits on the wall for the third act to come round.",
	)
	assert.match(html, /href="\/movies\/tropes\/chekhovs-gun"[^>]*><em>loaded<\/em> gun<\/a>/)
	assert.doesNotMatch(html, /\*/)
})
