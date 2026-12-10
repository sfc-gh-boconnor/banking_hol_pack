// IB3: AI > Agent Studio > Quant Research Agent, with the top and bottom question filled in (not sent).
import { agentChatRun } from "../flows.mjs"

export const name = "ib3_agent_chat"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
export const run = agentChatRun("Quant Research Agent", "Give me the top 3 and bottom 3 stocks by predicted 5-day return, and say whether analyst sentiment agrees.")
