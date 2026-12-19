// Talk's write-time check (spec, section 5): the code steps in domain/talk.ts, then one Jev request with three typed
// questions. A failed call is never an answer: it holds the post for its author until a later retry answers.
import { APIError, TypeSafeClient, type NoulQuestion } from "@typesafe-ai/sdk"
import {
	type Answers,
	type CodeStep,
	type Outcome,
	type PostKind,
	codeSteps,
	decide,
} from "~/domain/talk"

// The same model and deadline as search (server/search-runtime/runtime.server.ts), kept here so the page role's
// check doesn't load the search runtime.
const JEV_MODEL = "jev-1.13.0"
const JEV_DEADLINE_MS = 1500

/** The words Jev reads. All question wording lives here, so it can be audited in one place. */
export const QUESTIONS = {
	dig: {
		type: "noul",
		instructions:
			"Does `comment` insult, mock or attack a person, such as another member, an actor, a director or anyone else?",
		criteria: {
			true: "It calls a person names, mocks them or attacks them, for example 'only an idiot would like this' or 'the lead actor is a talentless fraud'.",
			false:
				"It praises or criticizes the work itself, even harshly: the story, the acting, the pacing, the ending, for example 'the acting was wooden and the plot made no sense'.",
		},
	},
	spoiler: {
		type: "noul",
		instructions:
			"Does `comment` tell what happens in `title`: plot events, a character's death, a twist or how it ends?",
		criteria: {
			true: "It reveals a story event a viewer would not know before watching, for example who dies, who the killer is or how it ends.",
			false:
				"It gives opinions or feelings about `title`, or only its premise as a trailer would show it, for example 'the last episode made me cry' or 'a family moves to a haunted house'.",
		},
	},
	spam: {
		type: "noul",
		instructions: "Is `comment` advertising a product, service, website, channel or account?",
		criteria: {
			true: "It promotes something to buy, visit, follow or subscribe to, for example a streaming site, a giveaway or someone's channel.",
			false:
				"It is a viewer's own words about watching `title`, including recommending another movie or show.",
		},
	},
} satisfies Record<keyof Answers, NoulQuestion>

export type CheckResult = {
	verdict: Outcome["kind"]
	why?: string
	answers: Answers | null
	model: string | null
	tokens: number | null
	checked_at: string
	error?: string
}

export type Reader = (state: {
	title: string
	kind: PostKind
	comment: string
}) => Promise<{ answers: Answers; model: string; tokens: number }>

const TYPESAFE_ORIGIN = "https://api.typesafe.ai"

/** The live reader: one systemOne request, 1.5 s deadline, no retries (the minute job retries held posts). */
export const jevReader: Reader = async (state) => {
	const apiKey = process.env.TYPESAFE_API_KEY
	if (!apiKey) throw new Error("missing-key")
	const client = new TypeSafeClient({
		apiKey,
		baseURL: TYPESAFE_ORIGIN,
		defaultModel: JEV_MODEL,
		timeout: JEV_DEADLINE_MS,
		retry: { maxRetries: 0 },
		logLevel: "off",
	})
	const result = await client.systemOne(
		{ state, questions: QUESTIONS },
		{ signal: AbortSignal.timeout(JEV_DEADLINE_MS), timeout: JEV_DEADLINE_MS },
	)
	return {
		answers: {
			dig: result.answers.dig.noul,
			spoiler: result.answers.spoiler.noul,
			spam: result.answers.spam.noul,
		},
		model: result.model,
		tokens: result.usage.input_tokens,
	}
}

function failure(error: unknown) {
	if (error instanceof APIError) return `http-${error.status}`
	if (error instanceof Error) return error.message.slice(0, 80)
	return "unknown"
}

/** Code steps first (refusals never reach Jev), then Jev. `repeat` is the store's answer for step 3. */
export async function checkText(input: {
	text: string
	kind: PostKind
	title: string
	repeat: () => Promise<boolean>
	read?: Reader
	now?: () => Date
}): Promise<{ step: CodeStep; outcome: Outcome; result: CheckResult }> {
	const now = () => (input.now?.() ?? new Date()).toISOString()
	const step = codeSteps(input.text, input.kind, "publish")
	const base = { answers: null, model: null, tokens: null, checked_at: now() }
	if (!step.ok) {
		return {
			step,
			outcome: { kind: "refused", reason: step.reason },
			result: { ...base, verdict: "refused", why: step.reason },
		}
	}
	if (await input.repeat()) {
		return {
			step,
			outcome: { kind: "refused", reason: "repeat" },
			result: { ...base, verdict: "refused", why: "repeat" },
		}
	}
	return {
		step,
		...(await askJev(input.text.trim(), input.kind, input.title, step.shouting, input.read, now)),
	}
}

/** The Jev part alone: used again by the retry job for posts held because the check didn't answer. */
export async function askJev(
	text: string,
	kind: PostKind,
	title: string,
	shouting: boolean,
	read: Reader = jevReader,
	now = () => new Date().toISOString(),
): Promise<{ outcome: Outcome; result: CheckResult }> {
	try {
		const reading = await read({ title, kind, comment: text })
		console.info("[talk] check", kind, "tokens", reading.tokens, "model", reading.model)
		const outcome = decide(reading.answers, shouting, kind)
		return {
			outcome,
			result: {
				verdict: outcome.kind,
				why:
					outcome.kind === "refused"
						? outcome.reason
						: outcome.kind === "held"
							? outcome.why
							: outcome.spoiler
								? "spoiler"
								: undefined,
				answers: reading.answers,
				model: reading.model,
				tokens: reading.tokens,
				checked_at: now(),
			},
		}
	} catch (error) {
		const why = failure(error)
		console.warn("[talk] check unavailable", why)
		return {
			outcome: { kind: "held", why: "check" },
			result: {
				verdict: "held",
				why: "check",
				answers: null,
				model: null,
				tokens: null,
				checked_at: now(),
				error: why,
			},
		}
	}
}
