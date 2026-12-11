import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { CHECKS, PREREQS } from "@/lib/checks"
import { namespaceFor, scopeDeep, scopeText, SHARED_NAMESPACE } from "@/lib/lab-scope"

const ns = namespaceFor("ada.lovelace@example.com")
const all = [...Object.values(CHECKS).flat(), ...Object.values(PREREQS ?? {}).flat()]

describe("lab-scope (multi-user lab namespaces)", () => {
  it("derives the attendee's database and role", () => {
    expect(ns).toEqual({ db: "LAB_ADA_LOVELACE_EXAMPLE_COM", role: "HOL_U_ADA_LOVELACE_EXAMPLE_COM" })
  })

  it("leaves standalone text alone, apart from catch-up template variables", () => {
    const sql = "USE ROLE {{ LAB_ROLE }}; CREATE VIEW {{ LAB_DB }}.ANALYTICS.X AS SELECT 1 FROM BANKING_HOL.ANALYTICS.Y"
    expect(scopeText(sql, SHARED_NAMESPACE)).toBe("USE ROLE HOL_PARTICIPANT; CREATE VIEW BANKING_HOL.ANALYTICS.X AS SELECT 1 FROM BANKING_HOL.ANALYTICS.Y")
    for (const c of all) expect(scopeText(c.sql, SHARED_NAMESPACE)).toBe(c.sql)
  })

  it("moves build schemas, keeps source data and provisioned objects shared", () => {
    const out = scopeText(
      "SELECT * FROM BANKING_HOL.ANALYTICS.MART_X JOIN BANKING_HOL.RAW_DATA.PAYMENTS USING (ID); " +
        "EXECUTE DBT PROJECT BANKING_HOL.ANALYTICS.BANKING_DBT ARGS = 'build'; SELECT * FROM BANKING_HOL.SPARK_LAB.PAYMENT_STATUS_UPDATES; " +
        "LIST @BANKING_HOL.ML.JOB_STAGE; SELECT * FROM BANKING_HOL.ML.RB_CHURN_FEATURES; SELECT * FROM BANKING_HOL.MLX.T",
      ns,
    )
    expect(out).toContain(`${ns.db}.ANALYTICS.MART_X`)
    expect(out).toContain("BANKING_HOL.RAW_DATA.PAYMENTS")
    // each attendee runs their own copy of the dbt project, building into their own database
    expect(out).toContain(`${ns.db}.ANALYTICS.BANKING_DBT ARGS = 'build --vars "{lab_db: ${ns.db}, lab_role: ${ns.role}}"'`)
    expect(out).toContain("BANKING_HOL.SPARK_LAB.PAYMENT_STATUS_UPDATES")
    expect(out).toContain("@BANKING_HOL.ML.JOB_STAGE")
    expect(out).toContain(`${ns.db}.ML.RB_CHURN_FEATURES`)
    expect(out).toContain("BANKING_HOL.MLX.T")
  })

  it("points INFORMATION_SCHEMA lookups on a build schema at the attendee's database", () => {
    const out = scopeText("SELECT COUNT(*) FROM BANKING_HOL.INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'ANALYTICS' AND TABLE_NAME = 'X'", ns)
    expect(out).toContain(`${ns.db}.INFORMATION_SCHEMA.TABLES`)
    const raw = scopeText("SELECT COUNT(*) FROM BANKING_HOL.INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'RAW_DATA'", ns)
    expect(raw).toContain("BANKING_HOL.INFORMATION_SCHEMA.TABLES")
  })

  it("scopes agents by database only and leaves shared demos and mentors alone", () => {
    const privateAgents = "BANKING_HOL.AGENTS.CORPORATE_PAYMENTS_360; BANKING_HOL.AGENTS.CUSTOMER_VALUE_ADVISOR; BANKING_HOL.AGENTS.PAYMENTS_PLATFORM_COPILOT"
    const sharedAgents = "SNOWFLAKE_INTELLIGENCE.AGENTS.PAYMENTS_OPS_COWORK; SNOWFLAKE_INTELLIGENCE.AGENTS.HACK_MENTOR_RED"
    const text = `${privateAgents}; ${sharedAgents}`
    for (const attendee of [ns, namespaceFor("grace.hopper")]) {
      const out = scopeText(text, attendee)
      expect(out).toBe(`${privateAgents.replaceAll("BANKING_HOL", attendee.db)}; ${sharedAgents}`)
      expect(scopeText(out, attendee)).toBe(out)
    }
    expect(scopeText(text, SHARED_NAMESPACE)).toBe(text)
  })

  it.each([
    ["da6_agent", "CUSTOMER_VALUE_ADVISOR"],
    ["ops1_agent", "CORPORATE_PAYMENTS_360"],
    ["pre_agent_360", "CORPORATE_PAYMENTS_360"],
    ["ai3_agent", "PAYMENTS_PLATFORM_COPILOT"],
    ["ai2_mcp", "PAYMENTS_MCP"],
  ])("checks %s by exact name in the attendee's build schema", (id, name) => {
    const check = all.find((c) => c.id === id)!
    expect(check.sql).toContain("IN SCHEMA BANKING_HOL.AGENTS")
    for (const attendee of [ns, namespaceFor("grace.hopper")]) {
      const sql = scopeText(check.sql, attendee)
      expect(sql).toContain(`LIKE '${name}' IN SCHEMA ${attendee.db}.AGENTS`)
      expect(sql).toContain(`WHERE "name" = '${name}'`)
      expect(sql).not.toContain("SNOWFLAKE_INTELLIGENCE")
    }
  })

  it("keeps the AI2 MCP tool on the same scoped agent that OPS1 creates", () => {
    const vignettes = resolve(import.meta.dirname, "../../../vignettes")
    const answer = (file: string) => readFileSync(resolve(vignettes, file), "utf8")
    const ops = answer("ops1_payments_360_agent/ops1.sql")
    const mcp = answer("ai2_mcp_server/ai2.sql")
    const readme = answer("ai2_mcp_server/README.md")
    for (const attendee of [SHARED_NAMESPACE, ns, namespaceFor("grace.hopper")]) {
      const agent = `${attendee.db}.AGENTS.CORPORATE_PAYMENTS_360`
      expect(scopeText(ops, attendee)).toContain(`CREATE OR REPLACE AGENT ${agent}`)
      expect(scopeText(mcp, attendee)).toContain(`identifier: "${agent}"`)
      expect(scopeText(readme, attendee)).toContain(`CORTEX_AGENT_RUN on ${agent}`)
      expect(scopeText(readme, attendee)).toContain(`${attendee.db}.AGENTS.PAYMENTS_MCP`)
      expect(scopeText(mcp, attendee)).toContain(`identifier: "${attendee.db}.ANALYTICS.SV_CLIENT_360"`)
      expect(scopeText(mcp, attendee)).toContain('identifier: "SNOWFLAKE_DOCS_CKE.SHARED.CKE_SNOWFLAKE_DOCS_SERVICE"')
    }
  })

  it("keeps OPS3 on the shared demo and counts only the signed-in attendee's requests", () => {
    const prereq = PREREQS.OPS3.find((c) => c.id === "pre_cowork_agent")!
    expect(scopeText(prereq.sql, ns)).toBe(prereq.sql)
    expect(prereq.sql).toContain("WHERE \"name\" = 'PAYMENTS_OPS_COWORK'")
    const usage = CHECKS.OPS3.find((c) => c.id === "ops3_cowork_used")!
    expect(scopeText(usage.sql, ns)).toBe(usage.sql)
    expect(usage.byUser).toBe(true)
    expect(usage.sql).toContain('record_attributes:"snow.ai.observability.user.name"::STRING = ?')
  })

  it("rewrites every check that names a build schema, and nothing else in BANKING_HOL", () => {
    for (const c of all) {
      const out = scopeText(c.sql, ns)
      expect(out, c.id).not.toMatch(/\bBANKING_HOL\.(ANALYTICS|AGENTS|APPS|GOVERNANCE|ML|REALTIME|SEARCH_LAB)\.(?!JOB_STAGE|PG_ADMIN_SECRET|HOL_PG_INGRESS_RULE|[A-Z_]*NETWORK_RULE|HOL_NOTEBOOK_EGRESS_RULE)/)
      expect(out, c.id).not.toMatch(/IN SCHEMA BANKING_HOL\.(ANALYTICS|AGENTS|APPS|GOVERNANCE|ML|REALTIME|SEARCH_LAB)\b/)
    }
  })

  it("scopes nested content", () => {
    const m = { code: "DA2", steps: [{ prompt: "Build BANKING_HOL.ANALYTICS.SV_CLIENT_360" }], minutes: 30 }
    expect(scopeDeep(m, ns).steps[0].prompt).toBe(`Build ${ns.db}.ANALYTICS.SV_CLIENT_360`)
    expect(scopeDeep(m, ns).minutes).toBe(30)
  })

  it("gives each attendee their own restricted role, and leaves standalone alone", () => {
    const sql = "GRANT SELECT ON TABLE ACCOUNT_REGISTER TO ROLE HOL_RESTRICTED; USE ROLE HOL_RESTRICTED;"
    expect(scopeText(sql, ns)).toBe(`GRANT SELECT ON TABLE ACCOUNT_REGISTER TO ROLE ${ns.role.replace("HOL_U_", "HOL_R_")}; USE ROLE ${ns.role.replace("HOL_U_", "HOL_R_")};`)
    expect(scopeText(sql, SHARED_NAMESPACE)).toBe(sql)
  })

  it("fills catch-up templates in standalone content too", () => {
    expect(scopeDeep({ sql: "USE SCHEMA {{ LAB_DB }}.ML;" }, SHARED_NAMESPACE).sql).toBe("USE SCHEMA BANKING_HOL.ML;")
  })

  it("names the attendee's own notebook pool, and leaves the first pool's text as the screenshots show", () => {
    const step = "| **Compute pool** | **NOTEBOOK_POOL** (change it from HOL_COMPUTE_POOL_CPU) |\nNOTEBOOK_POOL, 1 hour; NOTEBOOK_POOL_SIZE"
    expect(scopeText(step, ns)).toBe(step)
    expect(scopeText(step, { ...ns, notebookPool: "NOTEBOOK_POOL" })).toBe(step)
    expect(scopeText(step, { ...ns, notebookPool: "NOTEBOOK_POOL_2" })).toBe(
      "| **Compute pool** | **NOTEBOOK_POOL_2** (change it from HOL_COMPUTE_POOL_CPU) |\nNOTEBOOK_POOL_2, 1 hour; NOTEBOOK_POOL_SIZE",
    )
    const twice = scopeText(scopeText(step, { ...ns, notebookPool: "NOTEBOOK_POOL_2" }), { ...ns, notebookPool: "NOTEBOOK_POOL_2" })
    expect(twice).toContain("**NOTEBOOK_POOL_2**") // idempotent
  })

  it("reads agent events for the attendee's own agent, and leaves shared agents alone", () => {
    const own = "GET_AI_OBSERVABILITY_EVENTS('BANKING_HOL', 'AGENTS', 'HOLLY', 'CORTEX AGENT')"
    expect(scopeText(own, ns)).toBe(`GET_AI_OBSERVABILITY_EVENTS('${ns.db}', 'AGENTS', 'HOLLY', 'CORTEX AGENT')`)
    expect(scopeText(own, SHARED_NAMESPACE)).toBe(own)
    const shared = "GET_AI_OBSERVABILITY_EVENTS('SNOWFLAKE_INTELLIGENCE', 'AGENTS', 'PAYMENTS_OPS_COWORK', 'CORTEX AGENT')"
    expect(scopeText(shared, ns)).toBe(shared)
  })
})
