// IB3: + Add new > Dashboard > name it ib_quant_research, then the build prompt in the Cortex Code sidebar.
import { workspaceAddRun, promptOf, dashboardAfter } from "../flows.mjs"

export const name = "ib3_create_dashboard"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
export const run = workspaceAddRun("Dashboard", { after: dashboardAfter("ib_quant_research"), sameChat: true, prompt: promptOf("ib3_quant_research_agent", "Build an AI dashboard with Cortex Code") })
