// DA6: CoWork > Artifacts > the published Customer Value dashboard > a follow-up question, not sent.
import { coworkArtifactRun } from "../flows.mjs"

export const name = "da6_cowork_dashboard"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
export const run = coworkArtifactRun("customer_value", "Which Leeds branches are furthest below the city average, and how many customers do they have?")
