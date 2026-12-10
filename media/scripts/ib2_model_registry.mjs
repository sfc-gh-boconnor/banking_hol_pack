// IB2: Machine learning > Models > IB_MOMENTUM_MODEL (versions per quarter, metrics).
import { navRun } from "../flows.mjs"

export const name = "ib2_model_registry"
export const viewport = { width: 1024, height: 640 }
export const outputWidth = 720
export const crop = undefined
export const run = navRun("Machine learning", "Models", { open: "IB_MOMENTUM_MODEL" })
