// Multi-user lab mode: where an attendee's work goes. Pure functions only (no imports), so the
// load-test tool can use them from plain Node too (setup/tools/multi_user_load_test.mjs).
//
// Standalone (one attendee per account): everyone builds in BANKING_HOL as HOL_PARTICIPANT, as the
// READMEs, answer keys and checks are written. Multi-user: each attendee gets a database LAB_<USER>
// with the same build schemas, owned by their own role HOL_U_<USER> (which holds HOL_PARTICIPANT).
// scopeText() rewrites the content, checks and catch-ups for that namespace when they're used, so
// the source files stay in standalone form.

export type LabNamespace = {
  /** Database the attendee builds in: BANKING_HOL (standalone) or LAB_<USER>. */
  db: string
  /** Role their objects are owned by: HOL_PARTICIPANT (standalone) or HOL_U_<USER>. */
  role: string
  /** Appended to account-level names that would collide (CoWork agents): "" when standalone. */
  suffix: string
  /** The notebook pool their Workspace notebooks use (multi-user: one per 100 attendees). Unset = NOTEBOOK_POOL. */
  notebookPool?: string
}

export const SHARED_NAMESPACE: LabNamespace = { db: "BANKING_HOL", role: "HOL_PARTICIPANT", suffix: "" }

/** The schemas attendees build in (the same list the facilitator reset uses). */
export const BUILD_SCHEMAS = ["ANALYTICS", "AGENTS", "APPS", "GOVERNANCE", "ML", "REALTIME", "SEARCH_LAB", "SPARK_LAB"]

/** Provisioned objects that live in build schemas: they stay in BANKING_HOL for everyone. */
export const SHARED_OBJECTS = [
  "ANALYTICS.BASEMAP_NETWORK_RULE", "ANALYTICS.HOL_NOTEBOOK_EGRESS_RULE",
  "ANALYTICS.PYPI_NETWORK_RULE", "ML.JOB_STAGE", "REALTIME.HOL_PG_INGRESS_RULE", "REALTIME.PG_ADMIN_SECRET",
  "SPARK_LAB.PAYMENT_STATUS_UPDATES",
]

/** CoWork agents attendees publish in SNOWFLAKE_INTELLIGENCE.AGENTS: one shared schema, so they get a suffix. */
export const COWORK_AGENTS = ["CORPORATE_PAYMENTS_360", "CUSTOMER_VALUE_ADVISOR", "PAYMENTS_PLATFORM_COPILOT"]

/**
 * Modules that stay shared in multi-user mode: one account-level object everyone uses, too costly or
 * impossible to give each attendee. The module page says so; the facilitator runs it as a demo.
 */
export const SHARED_MODULES: Record<string, string> = {
  DE3: "One Snowflake Postgres instance (HOL_PAYMENTS_PG) serves the whole account, so your facilitator builds it and you follow along. Running the steps yourself would replace theirs.",
}

/** A user name as a Snowflake identifier fragment: LAB_<this>, HOL_U_<this>. */
export function userKey(user: string): string {
  return user.toUpperCase().replace(/[^A-Z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 120) || "USER"
}

export function namespaceFor(user: string): LabNamespace {
  const k = userKey(user)
  return { db: `LAB_${k}`, role: `HOL_U_${k}`, suffix: `_${k}` }
}

const SCHEMA_ALT = BUILD_SCHEMAS.join("|")

/**
 * Rewrite text (README markdown, a prompt, a check's SQL, a catch-up script) for a namespace.
 * Standalone returns the text unchanged, apart from the catch-up template variables.
 */
export function scopeText(text: string, ns: LabNamespace): string {
  if (!text) return text
  // catch-up scripts are Jinja templates (RUN_CATCHUP passes these): show them filled in
  let out = text.replace(/\{\{\s*LAB_DB\s*\}\}/g, ns.db).replace(/\{\{\s*LAB_ROLE\s*\}\}/g, ns.role)
  if (ns.db === SHARED_NAMESPACE.db) return out

  // 1. BANKING_HOL.<build schema>[.<object>] -> LAB_X.<schema>, except the provisioned objects
  out = out.replace(
    new RegExp(`\\bBANKING_HOL\\.("?)(${SCHEMA_ALT})\\1(?![A-Z0-9_])`, "g"),
    (m, q, schema, offset: number, whole: string) => {
      const rest = whole.slice(offset + m.length)
      const obj = /^\.("?)([A-Z0-9_$]+)\1/i.exec(rest)?.[2]?.toUpperCase()
      if (obj && SHARED_OBJECTS.includes(`${schema}.${obj}`)) return m
      return `${ns.db}.${q}${schema}${q}`
    },
  )
  // 2. INFORMATION_SCHEMA lookups read the attendee's database (their tables, tags, policies, alerts,
  //    DMFs; query history is account-wide either way), unless they filter a shared schema (RAW_DATA)
  const sharedFilter = /SCHEMA(?:_NAME)?\s*(?:=|IN\s*\()\s*'([A-Z_]+)'/gi
  const filtered = [...out.matchAll(sharedFilter)].map((x) => x[1].toUpperCase())
  if (!filtered.some((s) => !BUILD_SCHEMAS.includes(s))) {
    out = out.replace(/\bBANKING_HOL\.INFORMATION_SCHEMA\./g, `${ns.db}.INFORMATION_SCHEMA.`)
  }
  // 3. SHOW SCHEMAS LIKE '<build schema>' IN DATABASE BANKING_HOL
  out = out.replace(new RegExp(`(LIKE\\s+'(?:${SCHEMA_ALT})'\\s+IN\\s+DATABASE\\s+)BANKING_HOL\\b`, "gi"), `$1${ns.db}`)
  // 4. dbt (DE1/DE2): the attendee's own copy of the project (LAB_<USER>.ANALYTICS.BANKING_DBT, rewritten by
  //    rule 1) builds into their database as their role: dbt/profiles.yml reads the lab_db and lab_role vars
  out = out.replace(/(EXECUTE\s+DBT\s+PROJECT\s+[A-Z0-9_]+\.ANALYTICS\.BANKING_DBT\s+ARGS\s*=\s*')([a-z ]+)'/gi, `$1$2 --vars "{lab_db: ${ns.db}, lab_role: ${ns.role}}"'`)
  // 5. CoWork agents share one schema: each attendee's has their suffix
  out = out.replace(new RegExp(`\\b(${COWORK_AGENTS.join("|")})\\b(?!_)`, "g"), `$1${ns.suffix}`)
  // 6. the role attendees build as
  out = out.replace(/\bUSE ROLE HOL_PARTICIPANT\b/g, `USE ROLE ${ns.role}`)
  // 7. the restricted consumer they test masking with: their own HOL_R_<USER>, which sees only their database
  out = out.replace(/\bHOL_RESTRICTED\b/g, ns.role.replace(/^HOL_U_/, "HOL_R_"))
  // 8. the notebook pool: attendees past the first 100 have their own (NOTEBOOK_POOL_2, ...), the only one they can use
  if (ns.notebookPool && ns.notebookPool !== "NOTEBOOK_POOL") out = out.replace(/\bNOTEBOOK_POOL\b/g, ns.notebookPool)
  return out
}

/** scopeText over every string in a JSON-like value (a module, a step list). */
export function scopeDeep<T>(value: T, ns: LabNamespace): T {
  // standalone too: template files (catch-ups, ds1.sql) still need {{ LAB_DB }} filled in
  if (typeof value === "string") return scopeText(value, ns) as T
  if (Array.isArray(value)) return value.map((v) => scopeDeep(v, ns)) as T
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scopeDeep(v, ns)])) as T
  }
  return value
}
