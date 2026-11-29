// DA6: open the finished customer_value dashboard (held on screen) > Share: add HOL_PARTICIPANT,
// highlight Create, then close without publishing.
import { dashboardShareRun } from "../flows.mjs"

export const name = "da6_publish_dashboard"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
export const run = dashboardShareRun("customer_value", { holdMs: 3500, waitText: "Value at risk" })
