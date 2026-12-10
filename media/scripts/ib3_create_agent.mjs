// IB3: + Add new > Agent > name it quant_research_agent > Create with CoCo > paste the brief.
import { createAgentRun, promptOf } from "../flows.mjs"

export const name = "ib3_create_agent"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
export const run = createAgentRun("quant_research_agent", promptOf("ib3_quant_research_agent", "Create the agent"))
