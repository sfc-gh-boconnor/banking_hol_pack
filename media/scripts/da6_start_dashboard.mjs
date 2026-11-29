// DA6: + Add new > Dashboard > name it > the first (scorecard) prompt in its Cortex Code chat, not sent.
// The test account already has the tester's real customer_value dashboard, so the clip's file is
// customer_value_clip (deleted by the next Workspace clip's setup, or node cleanup.mjs customer_value_clip).
import { workspaceAddRun, promptOf, dashboardAfter } from "../flows.mjs"

export const name = "da6_start_dashboard"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
export const run = workspaceAddRun("Dashboard", { after: dashboardAfter("customer_value_clip"), sameChat: true, prompt: promptOf("da6_level_of_detail", "Start the dashboard") })
