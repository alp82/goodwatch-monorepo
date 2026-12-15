import { MagnifyingGlassIcon } from "@heroicons/react/20/solid"
import { json, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node"
import { Form, Link, useLoaderData, useSubmit } from "@remix-run/react"
import { useEffect, useRef } from "react"
import { tastePath } from "~/domain/member-paths"
import { REVIEW_SORTS, reviewFilters } from "~/domain/profile-reviews"
import { loadProfileShell } from "~/server/profile/page.server"
import { profileReviewPage } from "~/server/talk/profile-reviews.server"
import { WRAP } from "~/ui/my-pages/style"
import { profileMeta } from "~/ui/profile/meta"
import { ReviewRow } from "~/ui/talk/ProfileReviews"

export { pageHeaders as headers } from "~/utils/headers"

export async function loader({ request, params }: LoaderFunctionArgs) {
	const loaded = await loadProfileShell(request, params.handle ?? "")
	if (loaded instanceof Response) throw loaded
	const { shell, ownerId, viewerId } = loaded
	const search = new URL(request.url).searchParams
	const filters = reviewFilters(search)
	// In visitor preview even the loader payload must omit unpublished reviews and spoilers.
	const page = await profileReviewPage(ownerId, shell.viewer === "guest" ? null : viewerId, filters)
	return json(
		{ shell, filters, page, asVisitor: search.get("as") === "visitor" },
		{ headers: { "Cache-Control": "private, no-store" } },
	)
}

export const meta: MetaFunction<typeof loader> = ({ data }) => profileMeta(data?.shell, "reviews")

export default function ProfileReviewsTab() {
	const { shell, filters, page, asVisitor } = useLoaderData<typeof loader>()
	const own = shell.viewer === "owner"
	const base = tastePath(shell.handle, "reviews", { as: asVisitor ? "visitor" : null })
	const go = (n: number) =>
		tastePath(shell.handle, "reviews", {
			as: asVisitor ? "visitor" : null,
			type: filters.type,
			q: filters.q,
			sort: filters.sort,
			page: String(n),
		})
	return (
		<section className={WRAP + " pt-6 pb-16"}>
			<div className="mx-auto max-w-4xl">
				<h2 className="mb-5 font-display text-3xl font-bold">
					Reviews{" "}
					<span className="text-xl text-gray-400" aria-live="polite">
						{page.count === page.total ? page.total : `${page.count} of ${page.total}`}
					</span>
				</h2>
				{page.total === 0 ? (
					<p className="py-8 text-gray-400">
						{own
							? "You haven’t written any reviews yet."
							: `@${shell.handle} hasn’t published any reviews yet.`}
					</p>
				) : (
					<>
						<Filters key={shell.handle} filters={filters} asVisitor={asVisitor} />
						{page.count === 0 ? (
							<p className="py-16 text-center">
								No matching reviews.{" "}
								<Link className="text-amber-300 hover:underline" to={base}>
									Clear filters
								</Link>
							</p>
						) : (
							<ul className="divide-y divide-white/10">
								{page.reviews.map((r) => (
									<ReviewRow key={r.target} review={r} own={own} />
								))}
							</ul>
						)}
						{page.pages > 1 && (
							<nav
								aria-label="Review pages"
								className="flex items-center justify-between border-t border-white/10 py-5 text-sm font-bold text-amber-300"
							>
								<span>
									{page.page > 1 && (
										<Link className="py-3" to={go(page.page - 1)}>
											← Previous
										</Link>
									)}
								</span>
								<span className="text-gray-400">
									Page {page.page} of {page.pages}
								</span>
								<span>
									{page.page < page.pages && (
										<Link className="py-3" to={go(page.page + 1)}>
											Next →
										</Link>
									)}
								</span>
							</nav>
						)}
					</>
				)}
			</div>
		</section>
	)
}

function Filters({
	filters,
	asVisitor,
}: {
	filters: ReturnType<typeof reviewFilters>
	asVisitor: boolean
}) {
	const submit = useSubmit()
	const timer = useRef<ReturnType<typeof setTimeout>>()
	const input = useRef<HTMLInputElement>(null)
	useEffect(() => () => clearTimeout(timer.current), [])
	useEffect(() => {
		if (input.current && document.activeElement !== input.current) input.current.value = filters.q
	}, [filters.q])
	return (
		<Form
			method="get"
			preventScrollReset
			className="flex flex-wrap items-center gap-3 border-b border-white/10 pb-5 text-sm"
			onSubmit={() => clearTimeout(timer.current)}
		>
			{asVisitor && <input type="hidden" name="as" value="visitor" />}
			<div className="flex rounded-xl bg-white/5 p-1">
				{Object.entries({ all: "All", movie: "Movies", show: "TV shows" }).map(([type, label]) => (
					<label
						key={type}
						className="cursor-pointer rounded-lg px-3 py-2 font-semibold text-gray-300 hover:text-white has-checked:bg-amber-400 has-checked:text-black has-focus-visible:ring-2"
					>
						<input
							type="radio"
							className="sr-only"
							name="type"
							value={type}
							key={filters.type}
							defaultChecked={filters.type === type}
							onChange={(e) => e.currentTarget.form?.requestSubmit()}
						/>
						{label}
					</label>
				))}
			</div>
			<div className="relative order-last w-full sm:order-none sm:ml-auto sm:w-56">
				<button
					type="submit"
					className="absolute inset-y-0 left-0 px-3 text-gray-400 hover:text-white"
					aria-label="Search"
				>
					<MagnifyingGlassIcon className="size-4" />
				</button>
				<input
					type="search"
					ref={input}
					name="q"
					maxLength={200}
					aria-label="Search titles"
					placeholder="Search titles"
					defaultValue={filters.q}
					onChange={(e) => {
						const form = e.currentTarget.form
						clearTimeout(timer.current)
						if (form)
							timer.current = setTimeout(
								() => submit(form, { replace: true, preventScrollReset: true }),
								350,
							)
					}}
					className="h-10 w-full rounded-xl bg-white/5 pr-3 pl-9 ring-1 ring-white/10"
				/>
			</div>
			<select
				aria-label="Sort reviews"
				key={filters.sort}
				name="sort"
				defaultValue={filters.sort}
				onChange={(e) => e.currentTarget.form?.requestSubmit()}
				className="h-10 rounded-xl bg-gray-900 px-2 ring-1 ring-white/10"
			>
				{Object.entries(REVIEW_SORTS).map(([key, label]) => (
					<option key={key} value={key}>
						{label}
					</option>
				))}
			</select>
		</Form>
	)
}
