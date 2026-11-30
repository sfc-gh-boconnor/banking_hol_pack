import { describe, expect, it } from "vitest"
import { CHECKS, PREREQS } from "@/lib/checks"
import { namespaceFor, scopeDeep, scopeText, SHARED_NAMESPACE } from "@/lib/lab-scope"

const ns = namespaceFor("ada.lovelace@example.com")
const all = [...Object.values(CHECKS).flat(), ...Object.values(PREREQS ?? {}).flat()]

describe("lab-scope (multi-user lab namespaces)", () => {
  it("derives the attendee's database, role and suffix", () => {
    expect(ns).toEqual({ db: "LAB_ADA_LOVELACE_EXAMPLE_COM", role: "HOL_U_ADA_LOVELACE_EXAMPLE_COM", suffix: "_ADA_LOVELACE_EXAMPLE_COM" })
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

  it("suffixes CoWork agents but not the provisioned one", () => {
    const out = scopeText("SHOW AGENTS LIKE 'CORPORATE_PAYMENTS_360' IN SCHEMA SNOWFLAKE_INTELLIGENCE.AGENTS; PAYMENTS_OPS_COWORK", ns)
    expect(out).toContain(`'CORPORATE_PAYMENTS_360${ns.suffix}'`)
    expect(out).toContain("PAYMENTS_OPS_COWORK")
    expect(scopeText(out, ns)).toBe(out) // idempotent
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
})
