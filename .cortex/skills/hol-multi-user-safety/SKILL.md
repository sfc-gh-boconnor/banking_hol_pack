---
name: hol-multi-user-safety
description: "Write or review a Banking HOL module so attendees sharing one account never clash: everything they build goes in their own LAB_<USER> database through the Lab Companion's scope rewrite, checks read the attendee's own objects, agents and apps stay private, nothing writes shared schemas, tasks or the shared workspace, and Fast-forward builds into the attendee's namespace. Includes the known open gaps as a work list and the scripted two-attendee test. Use when adding or changing a module, prompt, answer key, check or catch-up, or when an attendee sees someone else's work."
---

# Banking HOL: multi-user safety for modules

In a multi-user lab (`SETUP_CONFIG LAB_MODE = MULTI`) every attendee shares one account. The Lab Companion keeps them apart by rewriting each module's text for the attendee (`scopeText` in `lab-companion/lib/lab-scope.ts`): `BANKING_HOL.<build schema>` becomes `LAB_<USER>.<schema>` and `HOL_PARTICIPANT` becomes `HOL_U_<USER>`. A module is safe when that rewrite covers everything it builds.

## The rules

1. **Build schemas only, by their `BANKING_HOL` name.** Write `BANKING_HOL.ANALYTICS` (or `AGENTS`, `APPS`, `GOVERNANCE`, `ML`, `REALTIME`, `SEARCH_LAB`, `SPARK_LAB`) in prompts, answer SQL and checks, so the rewrite can move it. Shared sources stay literal and read-only: `BANKING_HOL.RAW_DATA`, `BANKING_HOL.LAB`, `BANKING_HOL.ML_REFERENCE`.
2. **No hard-coded roles or databases** in Python, notebooks or apps. Take the database from the session (`CURRENT_DATABASE()`), never `"BANKING_HOL"`. Never name `HOL_PARTICIPANT` where the attendee's own role is meant.
3. **Agents, MCP servers and apps the attendee creates go in their own schema** (`BANKING_HOL.AGENTS` / `APPS`, rewritten), with the same name for everyone: no per-user suffixes. Shared demos (`SNOWFLAKE_INTELLIGENCE.AGENTS.PAYMENTS_OPS_COWORK`) stay shared and are only read.
4. **Checks prove the attendee's own work:** exact object names in their namespace; for query-history or account-level checks, bind the attendee's user name. Never "any object exists" (another attendee's would pass it).
5. **No shared writes:** nothing that writes `RAW_DATA`, a shared task, alert, stage or the shared `banking-hol-pack` Workspace (in a multi-user lab each attendee has their own `LAB_<USER>.PUBLIC."banking-hol-pack"`, same name so steps and clips match, and `APPLY_CAPACITY` makes the shared one the facilitator's alone). A module that genuinely needs one shared object (DE3's Postgres) is listed in `SHARED_MODULES` (`lib/lab-scope.ts`): the facilitator builds it and attendees follow along.
6. **Fast-forward scripts are templates:** `{{ LAB_DB }}` and `{{ LAB_ROLE }}` for build schemas, literal shared sources, `{{ LAB_DB }}.INFORMATION_SCHEMA` for lookups (`hol-catchup`). Files run from the repo inside a catch-up are templates too (`EXECUTE IMMEDIATE FROM ... USING (LAB_DB => ...)`).
7. **Per-attendee objects made at provisioning** (dbt project `LAB_<USER>.ANALYTICS.BANKING_DBT`, restricted role `HOL_R_<USER>`, notebook pool role `HOL_NB_<n>`) are created by `ADD_ATTENDEES` and restored by `RESET_ATTENDEE`; a module that needs a new one adds it there, not in the module.
8. **Reset and remove act on exact names and owners**, never "everything matching a pattern".

## Review a module (read-only)

```bash
M=vignettes/<module_dir>
grep -n -E "HOL_PARTICIPANT|\"BANKING_HOL\"|BANKING_HOL\.(RAW_DATA|LAB)\b.*(CREATE|INSERT|UPDATE|DELETE|MERGE)" $M/*.sql $M/*.md
grep -n -E "CREATE (OR REPLACE )?(TASK|ALERT|STAGE|WAREHOUSE|COMPUTE POOL|ROLE|USER)" $M/*.sql
grep -n -i "workspace" $M/README.md
```

Then read the module's checks in `lab-companion/lib/checks.ts` against rule 4, and its catch-up (if any) against rule 6. Report each finding with file:line and the rule.

## Test with two attendees (with the user's OK: it creates users)

```bash
E2E_USER=ADA.LOVELACE bash setup/tools/e2e_run.sh <conn> <MODULE>          # answer key rewritten for that attendee, run as HOL_U_<USER>
node --experimental-strip-types setup/tools/scope_for_user.ts <USER> --checks > c.json
E2E_CALLER_ROLE=HOL_U_<USER> python3 setup/tools/e2e_checks.py <conn> c.json <USER>
node setup/tools/multi_user_load_test.mjs <conn> --users 2 --catchup <name> --cleanup   # Fast-forward for two at once
```

Afterwards nothing may be owned by attendee roles outside their own databases:

```sql
SELECT COUNT(*) FROM BANKING_HOL.INFORMATION_SCHEMA.TABLES WHERE TABLE_OWNER LIKE 'HOL_U_%';   -- must be 0
```

Use fresh attendees: re-running a module on top of its own work fails on tags and expectations. Test as the attendee with `USE SECONDARY ROLES NONE`: admin roles hide permission problems.

## Known open gaps (work list, from the 9 Dec 2026 audit)

| Where | Gap |
|---|---|
| DE4 source notebook (`setup/tools/build_de4_notebook.py`) | writes shared Spark tables, task and alert |
| DE1 | building dbt in the Workspace UI misses the personal dbt vars (`dbt/profiles.yml` `lab_db`/`lab_role`) |
| DE2 | the generated graph check |
| DE3 | warns but doesn't enforce facilitator-only |
| Fast-forward reset (`setup/11b_catchup_runner.sql`) | tracks owner and time, then deletes by name |
| `setup/17_multi_user.sql`, `lab-mode.ts` | roster fallback; punctuation-normalised user names can collide on role or database |
| GOV2 | shared audit comment |
| Executive demo | latest-payment poll race |
| APP1, AI2, GOV5 | hard-coded role or database |
| Agent isolation (OPS1, DA6, AI3, AI2) | implemented in source; live two-attendee run and CoWork picker not yet verified |

Fix one gap per change, with its test, and tick it off here.

## Stopping points

- Before creating test users or running e2e on an account.
- Before changing `ADD_ATTENDEES`, `RESET_ATTENDEE` or `REMOVE_ATTENDEE` (they run for every attendee).

## Output

Findings with file:line and rule, what was fixed, the two-attendee test result and the ownership query result.
