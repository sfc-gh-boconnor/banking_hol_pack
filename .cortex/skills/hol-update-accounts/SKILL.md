---
name: hol-update-accounts
description: "Push local Banking HOL changes (setup SQL and the Lab Companion app) to event accounts that are already provisioned, without re-provisioning: sign in as HOL_COCO_ADMIN with the event's key, run only the changed setup files from local disk, redeploy the app as HOL_ADMIN, re-grant attendee access, restore the instance count and confirm the version is RUNNING. Use when the user says redeploy, push this to the event accounts, install the new SQL on UXGBAM, update the test accounts, or after any app or setup change during an event's lead-up."
---

# Banking HOL: update already-provisioned accounts

Provisioned accounts read the lab from the **public GitHub repo** at provisioning time. Local changes reach them only by (a) pushing and re-provisioning, or (b) this skill: run the changed files from local disk and redeploy the app. (b) takes minutes and keeps the attendees, their work and the event login.

## Inputs

| Input | How to get it |
|---|---|
| Accounts | the user names them (e.g. `SFSEHOL-TEST_BANKING_HOL_FACILITATOR_UXGBAM`); never pick one yourself |
| Event slug | for the key: `.keys/<event-slug>/hol_coco_admin.pem` |
| What changed | `git status`, `git diff --stat origin/main`, and what the user just changed |

## 1. Sign in

Prefer `HOL_COCO_ADMIN` (see `hol-coco-admin-key`). Check the key first: `python3 setup/tools/service_key.py install <event-slug>` must say `OK`.

**Easiest, for all the event's accounts:** run `python3 setup/tools/service_key.py connections <event-slug>`. It lists the accounts with the facilitator's own provisioning-service token (DataOps today; `--accounts` for any other) (show `--dry-run` first and get a yes). Then use `-c <event-slug>-<code>` everywhere below in place of `$X`.

**Or, per account, a temporary connection** (nothing written to the user's connection files):

```bash
X="-x --account <ACCOUNT> --user HOL_COCO_ADMIN --authenticator SNOWFLAKE_JWT --private-key-file .keys/<event-slug>/hol_coco_admin.pem"
snow sql $X -q "SELECT CURRENT_ACCOUNT_NAME(), CURRENT_USER(), CURRENT_ROLE()"
```

- No `HOL_COCO_ADMIN` in the account yet: use another key-pair ACCOUNTADMIN the user names (for example `EMERGENCY_SERVICE_USER` with `~/pems/EMERGENCY_SERVICE_USER.pem`) and offer to add `HOL_COCO_ADMIN` (`hol-coco-admin-key` step 4).
- The role must be `ACCOUNTADMIN`. Show account, user and role, and **stop** for the user to confirm these are the accounts to change.

## 2. Decide what to run

| Changed | Run on each account |
|---|---|
| `setup/<nn>_*.sql` (new or edited) | that file: `snow sql $X --role ACCOUNTADMIN --enable-templating NONE -f setup/<file>` |
| `setup/11b_catchup_runner.sql` | the same (it redefines `RUN_CATCHUP` and the catch-up task) |
| `setup/catchup/*.sql` only | nothing here: the runner reads scripts from GitHub. Push, or test with `stage_local_catchups.sh` (`hol-catchup`) |
| `lab-companion/**` | the app deploy (step 4) |
| Module content (`vignettes/**`, `content/lab-content.json`) | push, then **Reload lab content** on the Facilitator page (no redeploy): content is loaded from the repo into `BANKING_HOL.CONTENT`, not built into the app |
| `setup/provision_account.sh`, `INSTALL.sql`, DataOps scripts | nothing on existing accounts: they only affect the next provisioning. Say so |

Run setup files in their number order. `--enable-templating NONE` keeps `&` and `{{ }}` literal. Every setup file is meant to be re-runnable; if one fails, show the error and stop for that account.

## 3. Verify the SQL landed

Query what the change created, for example tables in `BANKING_HOL.INFORMATION_SCHEMA.TABLES` or `SHOW PROCEDURES LIKE '<NAME>' IN SCHEMA BANKING_HOL.LAB`. Report counts per account.

## 4. Redeploy the app

**Stop** and confirm before this: it replaces the running app for everyone in the account.

```bash
cd lab-companion
snow app deploy $X --role HOL_ADMIN > /tmp/hol_app_<ACCOUNT>.log 2>&1; echo "exit $?"; tail -1 /tmp/hol_app_<ACCOUNT>.log
```

Then, as `install_lab_companion.sh` does after a deploy:

```sql
USE ROLE HOL_ADMIN;
GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION TO ROLE HOL_RESTRICTED;
-- a deploy resets the instance count to app.yml's 1: put back SETUP_CONFIG APP_INSTANCES ("min,max") if it is set
SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'APP_INSTANCES';
-- ALTER APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION SET MIN_INSTANCES = <min> MAX_INSTANCES = <max>;
SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB;   -- status RUNNING, source version
```

Deploy one account at a time (each build takes 3-6 minutes). Do the account the user is testing on first. Delete the `/tmp` logs afterwards.

## 5. Report

A table per account: version, status, SQL files installed, grants re-applied, instances. Say what still needs a browser check, and whether the change is committed and pushed. Remind the user that until it is pushed, re-provisioning an account would install the old code.

## Several accounts at once (scripted)

`bash setup/tools/rollout_account.sh <ACCOUNT> <hol_coco_admin.pem> [min,max instances] [warehouse max clusters]` does steps 2 to 4 for one account: refuses if provisioning is active, installs `11` and the IB grant, rebuilds the demo (about 12 minutes), deploys, re-grants USAGE, sets `APP_INSTANCES` and the app's instances (default `2,6`) and `BANKING_WH` to 8 clusters, then prints the app status, warehouse and demo checks. `SKIP_REBUILD=1` skips the rebuild.
- Run the accounts in parallel for the rebuild, but **deploy one at a time**: parallel `snow app deploy` runs share `lab-companion/` and collide ("File exists ... layout.tsx"). Easiest: run all with the rebuild, then rerun any that failed alone with `SKIP_REBUILD=1`.
- **Never edit a script while it is running**: bash reads it as it goes and the run dies mid-way.
- Content that is already in the Rebuild needs no separate SQL file run (12a-12h all run in it).

## Traps seen before

- **"Not committed" means not on the accounts after re-provisioning.** Provisioning and `INSTALL.sql` read `branches/main` on GitHub.
- **Many sessions in Admin > Compute after provisioning:** `SCHEDULE_LAB` makes one per day from the DataOps event start to end (the whole booking window, weekends included). Publish a Snowday with Compute wake and sleep ticked, or edit Sessions. Don't delete them without asking.
- **Before a deploy, check nobody is mid-provisioning:** a deploy cuts off a browser-run wizard job's requests (`SELECT STATUS, COUNT(*) FROM BANKING_HOL.LAB.PROVISION_JOBS GROUP BY 1`: RUNNING or PENDING rows touched in the last minutes). Wait, or tell the facilitator to select **Retry** afterwards. Background jobs (`BACKGROUND = TRUE`) run in Snowflake and aren't affected.
- **The facilitator can't open the console:** check their default role and secondary roles first (`SHOW USERS LIKE 'FACILITATOR'`): the app needs HOL_ADMIN in the session. See `hol-onboarding-wizard`.
- **The instance count after a deploy:** put back `SETUP_CONFIG` `APP_INSTANCES`, not app.yml's 1 (UXGBAM with 151 seats needs `2,4`).
- **A deploy fails with an App Runtime or build error:** read the log; nothing changed in the account. Retry once, then stop.
- **Shell heredocs get mangled in this IDE:** write SQL or scripts with the file tool and run them by path.

## Stopping points

- Confirm accounts and identity (step 1).
- Before each app deploy (step 4).
- Any failed SQL file.
