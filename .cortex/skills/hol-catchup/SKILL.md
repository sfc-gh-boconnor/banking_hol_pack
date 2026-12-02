---
name: hol-catchup
description: "Add or change a Fast-forward catch-up for a Banking HOL module: the script in setup/catchup/, its plain-English progress steps, the runner allow-list, the Lab Companion card, the module's Prerequisites row and its prerequisite check. Use whenever a module builds on an earlier module's output, when a module is blocked because a prerequisite object is missing, or when a catch-up is slow and needs progress. Triggers: catch-up, fast-forward, skip ahead, prerequisite missing, blocked, progress bar."
---

# Banking HOL: Fast-forward catch-ups

Every module that builds on an earlier module's output gets a **Fast-forward**, so an attendee who skipped the earlier module is never blocked. The Lab Companion shows it as a card on the module page: one button, a progress bar and the current step in plain English. It runs the catch-up as the attendee, so what it builds is theirs.

## Standard for every module that has a prerequisite

A module that needs something an earlier module builds must have all four:

1. A **catch-up script** in `setup/catchup/<name>.sql` that builds exactly what the earlier module leaves behind.
2. The script named in the module README's **Prerequisites** row. The card appears for every `setup/catchup/*.sql` file named there, in the order the row names them.
3. A **Check prerequisites** entry in `PREREQS` in `lab-companion/lib/checks.ts` (use the `pre` helpers), whose `hint` says "press **Fast-forward** on this page".
4. A first step in the README, `Check the predictions are ready` style: a read-only query that fails clearly when the object is missing, then the fast-forward instructions (press **Fast-forward**, wait for ticks, run the check again).

Do not tell attendees to copy the SQL and run it themselves. The SQL block stays on the page only as a collapsed reference.

## Write the script so progress is readable

The card shows a bar and the current step, driven by `CALL BANKING_HOL.LAB.CATCHUP_STEP(n, total, 'text')` lines in the script.

- Put one call before each major section: `CALL BANKING_HOL.LAB.CATCHUP_STEP(2, 4, 'Scoring customer feedback with AI');`
- Write the text for the attendee, in plain English and UK spelling: what is being built, never table or procedure names.
- Say `(the longest step)` on the slow one, so nobody thinks it has stalled.
- A step inside a single Python procedure cannot report progress. Name it as one step and say so.
- The calls do nothing when the script is run by hand, so scripts stay valid standalone.
- Scripts are Jinja templates: write `USE ROLE {{ LAB_ROLE }};` and `{{ LAB_DB }}.ANALYTICS` (any build schema: ANALYTICS, AGENTS, APPS, GOVERNANCE, ML, REALTIME, SEARCH_LAB, SPARK_LAB), never `HOL_PARTICIPANT` or `BANKING_HOL.ANALYTICS`. `RUN_CATCHUP` passes `USING (LAB_DB, LAB_ROLE)`: `BANKING_HOL`/`HOL_PARTICIPANT` standalone, the attendee's `LAB_<USER>`/`HOL_U_<USER>` in a multi-user lab (`setup/17_multi_user.sql`). Shared sources stay literal (`BANKING_HOL.RAW_DATA`, `BANKING_HOL.LAB`, `BANKING_HOL.ML_REFERENCE`). Point `INFORMATION_SCHEMA` lookups on build schemas at `{{ LAB_DB }}.INFORMATION_SCHEMA`. No other `{{`, `{%` or `{#` anywhere in the script. To run one with `snow sql`, render it first: `bash setup/tools/render_catchup.sh <script> > /tmp/x.sql`.
- Multi-user rules: any file a catch-up runs from the repo must itself be a template (`EXECUTE IMMEDIATE FROM ... USING (LAB_DB => ...)`, as `ds1.sql` does). Python must take the database from the session, never a literal `"BANKING_HOL"` (GOV4 `DATA_REQUEST`, `restore_runs.py`). Experiment runs, dbt output (DE4) and DS results must land in `{{ LAB_DB }}`, not `BANKING_HOL`. Each attendee has their own dbt project `LAB_<USER>.ANALYTICS.BANKING_DBT` and restricted role `HOL_R_<USER>` (made by `ADD_ATTENDEES`, restored by `RESET_ATTENDEE`); `dbt/profiles.yml` reads the `lab_db` and `lab_role` vars. Details: `hol-one-account`.
- Scripts are safe to re-run and must work from a clean account. Use a dependency note in the runner when one script needs another (see `ds4_predictions` needing `ds1_model`).

## Generate it from the answer key when you can

When a catch-up builds exactly what a module's answer key builds, generate it rather than copy by hand, so the two never drift. Example: `setup/tools/build_app_foundation.py` turns `vignettes/app0_plan_an_app/app0.sql` into `setup/catchup/app_foundation.sql`, adding a `CATCHUP_STEP` line before each numbered `-- n.` section. Re-run the tool after editing the answer key (and `setup/tools/build_app0_readme.py`, which fills APP0's README SQL steps from the same file). Grants a participant can't make (schema USAGE) belong in setup 00, not the script.

## Slow catch-ups: copy a pre-trained reference, don't train

Never make an attendee wait for training. Anything slow is trained **once at provisioning** and copied by the catch-up.

- `setup/10c_ml_reference.sql` (the `MODELS` scope of `LOAD_LAB_DATA`, run by the `PROVISION_MODELS` task after the lab data; the app holds DS1, DS4 and their Fast-forwards until it's done, because it trains in `BANKING_HOL.ML`) trains with the module's own answer key and snapshots the result into `BANKING_HOL.ML_REFERENCE`: models (`MODEL_VERSIONS` lists the versions and which catch-up hands them out), result tables, and experiment runs (`EXPERIMENT_RUNS`). It then empties `BANKING_HOL.ML` so attendees start clean.
- The training scripts live in `setup/ml_reference/train_*.sql`, not in `setup/catchup/` (that folder is what the app lists).
- The catch-up copies with `CREATE MODEL ... WITH VERSION v FROM MODEL ML_REFERENCE...` and `ALTER MODEL ... ADD VERSION`, copies the tables with CTAS, and re-logs experiment runs with `setup/ml_reference/restore_runs.py` (runs cannot be copied; DS3 reads them).
- `HOL_PARTICIPANT` must own the reference models: Snowflake only lets a model's owner copy it.
- If the account has no reference, the catch-up falls back to the train script, so older accounts still work. That fallback trains into `BANKING_HOL.ML`, so in a multi-user lab the catch-up stops with a message to run `LOAD_LAB_DATA('MODELS')` instead.
- To add a module: train it in `10c`, call `ML_REFERENCE.SNAPSHOT('<catchup>')` after it, and write a copy-only catch-up.
- Change the answer key, or reload the lab data, and the reference must be rebuilt: run the `10c` step again.

## Register it

1. Add the name to the allow-list in **both** places, which must match:
   - `setup/11b_catchup_runner.sql`, in `RUN_CATCHUP` (`NAME NOT IN (...)`)
   - `setup/catchup/catchups.json`: its label, what it builds (with a time estimate) and the `modules` it completes (and `needs`, if any). The app reads the list from the lab content, so run `sync-content` after editing.
2. If it depends on another catch-up, add the dependency check to `RUN_CATCHUP` as `ds4_predictions` does.
3. Reinstall the runner on the test account (`snow sql --connection <conn> --enable-templating NONE -f setup/11b_catchup_runner.sql`).

## Test

The runner reads scripts from the GitHub repo by default. To test local edits before publishing, run `bash setup/tools/stage_local_catchups.sh <conn>`: it uploads `setup/catchup/*.sql` to `@BANKING_HOL.LAB.LOCAL_SETUP` and points the runner there (`SETUP_CONFIG` `CATCHUP_SOURCE`). Run it again after each edit, and finish with `--off` so the account reads the repo again.

1. Run `CALL BANKING_HOL.LAB.RUN_CATCHUP('<name>')` as `HOL_PARTICIPANT` with `USE SECONDARY ROLES NONE`.
2. Check the log: `SELECT CATCHUP, STATUS, STEP_NO, STEP_TOTAL, STEP_NAME FROM BANKING_HOL.LAB.CATCHUP_LOG`.
3. Check the module's own `Check:` ids pass afterwards.
4. Note that running catch-ups marks those checks done on the test account.
5. Multi-user: `node setup/tools/multi_user_load_test.mjs <conn> --users 3 --catchup <name> --cleanup` runs it for 3 scripted attendees at once and reports run time, queueing and whether anything landed outside each attendee's own database.

## Then

Run `cd lab-companion && node scripts/sync-content.mjs`, `npx tsc --noEmit` and `python3 guide/build_guide.py`. **Stop and ask** before redeploying the Lab Companion and which connection to use.

The facilitator reset clears `LAB.CATCHUP_LOG`, so the card shows an untouched state after a reset.
