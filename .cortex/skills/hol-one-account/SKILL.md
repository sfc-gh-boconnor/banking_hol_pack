---
name: hol-one-account
description: "Deploy the Banking HOL lab to one Snowflake account (not a DataOps event), check it is ready, and create a test attendee to sign in as. Use when the HOL team wants a single account to test or demo the lab. Always asks which account to use: it never assumes a default connection. Offers a new account (for example a trial) every time, and helps create its connection with a service user and token. For many attendee accounts use banking-hol-event."
---

# Banking HOL: one-account deployment

Builds the full lab in one account you control, the same way a DataOps event does, so you can test it as an attendee before an event. Nothing here uses DataOps.

## Prerequisites

0. **Optional but recommended, before provisioning:** `python3 setup/tools/service_key.py keygen local` (the `hol-coco-admin-key` skill). `provision_account.sh` then creates `HOL_COCO_ADMIN`, a key-pair ACCOUNTADMIN for Cortex Code, as its first step. The PEM stays in the gitignored `.keys/local/`.

1. A Snowflake CLI connection in `~/.snowflake/connections.toml` (or the CLI config) that signs in as a user with **ACCOUNTADMIN**. Check with `snow connection test -c <connection>`.
2. Run from the repo root. `setup/provision_account.sh` is not executable, so run it with `bash`.
3. Confirm the connection with the user before any step that creates objects in the account.

## Workflow

### 1. Choose the account and connect to it

**Important:** never pick the account for the user. Ignore any default connection from memory, `AGENTS.md`, or the Snowflake CLI's default (for example `demo810`). Always ask, even if a connection is already active.

1. Run `snow connection list` and show the user the connection names, with the account each points to. If the list is empty, or the command fails, go straight to the new-connection steps below.
2. Ask with `ask_user_question` (header "Account"): "Which Snowflake account should the lab be installed on?" The options **must** include both of these, every time:
   - **A new account (create a new connection)**: always list this one first. Its description is "e.g. a trial; I'll help you set up a service user and token".
   - One option for each existing connection, labelled with the connection name, with its account as the description. If there are more than four, show the four most likely, and tell the user they can type any other connection name.
3. If they choose **A new account**, follow the new-connection steps below, then come back to step 4 with the new connection.
4. If they choose an existing one, run `snow connection test -c <connection>` and show the account, user and role. Ask the user to confirm this is the account to change. The role must be **ACCOUNTADMIN**.

#### If they don't have a connection yet: create a service user with a token

The install runs from the Snowflake CLI, so it needs a user that signs in without a browser. Guide the user through these steps. Don't run any SQL on their account yourself; they run it in Snowsight.

1. **Find the account identifier.** In Snowsight, select your user name at the bottom of the left menu, then **Connect a tool to Snowflake**. Copy the **Account identifier** (`orgname-account_name`) from **Account Details**. Alternatively, run `SELECT CURRENT_ORGANIZATION_NAME() || '-' || CURRENT_ACCOUNT_NAME();` in a worksheet.
2. **Create the service user and token.** Ask them to open a Snowsight worksheet as ACCOUNTADMIN and run:
   ```sql
   USE ROLE ACCOUNTADMIN;
   -- The lab's warehouse, with the same settings setup/00_admin_provision.sql uses
   -- (it creates it IF NOT EXISTS, so creating it here first is safe).
   CREATE WAREHOUSE IF NOT EXISTS BANKING_WH
     WAREHOUSE_SIZE = 'SMALL'
     AUTO_SUSPEND = 60
     AUTO_RESUME = TRUE
     INITIALLY_SUSPENDED = TRUE
     COMMENT = 'Warehouse for the Banking HOL pack';

   CREATE USER IF NOT EXISTS HOL_DEPLOY
     TYPE = SERVICE
     COMMENT = 'Banking HOL: installs the lab from the Snowflake CLI';
   -- Set the defaults separately, so they also apply if HOL_DEPLOY already exists.
   ALTER USER HOL_DEPLOY SET
     DEFAULT_ROLE = ACCOUNTADMIN
     DEFAULT_WAREHOUSE = BANKING_WH;
   GRANT ROLE ACCOUNTADMIN TO USER HOL_DEPLOY;

   -- Authentication policies live in a schema.
   CREATE DATABASE IF NOT EXISTS HOL_ADMIN_DB;
   -- Service users need a network policy to use a token, unless this policy relaxes it.
   -- PAT_POLICY settings are separated by spaces or new lines, not commas.
   CREATE AUTHENTICATION POLICY IF NOT EXISTS HOL_ADMIN_DB.PUBLIC.HOL_DEPLOY_AUTH
     PAT_POLICY = (
       NETWORK_POLICY_EVALUATION = ENFORCED_NOT_REQUIRED
       REQUIRE_ROLE_RESTRICTION_FOR_SERVICE_USERS = FALSE
     );
   ALTER USER HOL_DEPLOY SET AUTHENTICATION POLICY HOL_ADMIN_DB.PUBLIC.HOL_DEPLOY_AUTH;

   ALTER USER HOL_DEPLOY ADD PROGRAMMATIC ACCESS TOKEN HOL_DEPLOY_PAT
     DAYS_TO_EXPIRY = 30
     COMMENT = 'Banking HOL install';
   ```
   - Show this SQL to the user exactly as written. It has no placeholders to fill in, so don't add any `<...>` values.
   - The last statement shows the token **once**. Tell them to copy it straight away, and not to paste it into the chat.
   - If their organisation requires network policies, they can attach one to HOL_DEPLOY instead of using the authentication policy.
3. **Add the connection.** Ask them to run `! snow connection add` in this chat and answer the prompts:
   - connection name: their choice, for example `hol_trial`;
   - account: the identifier from step 1;
   - user: `HOL_DEPLOY`;
   - authenticator: `PROGRAMMATIC_ACCESS_TOKEN`;
   - password/token: paste the token;
   - role: `ACCOUNTADMIN`;
   - warehouse: `BANKING_WH`.
4. **Test it.** Run `snow connection test -c <new name>`, and show the account, user, role and warehouse. If the warehouse is blank, the connection has none: run `ALTER USER HOL_DEPLOY SET DEFAULT_WAREHOUSE = BANKING_WH;` in Snowsight, or add `warehouse = "BANKING_WH"` to the connection.
5. **After the install**, suggest they remove the token with `ALTER USER HOL_DEPLOY REMOVE PROGRAMMATIC ACCESS TOKEN HOL_DEPLOY_PAT;` (or drop the user and `HOL_ADMIN_DB`) if they won't redeploy.

### 2. Collect details and get approval

Ask with `ask_user_question`, one question each:
- **First name:** how CoWork should address the test attendee.
- **Email address:** for the test attendee's user record.

Then tell the user, in plain words, before anything is installed:
- This installs the lab objects into the account: roles, databases, warehouses, sample and lab data, the Lab Companion app, the notebooks and Workspace, the dbt project and the executive demo. It takes about 25 minutes, and the data loads will use the account's warehouse credits.
- The test attendee (step 5) is set up with a one-time password. They must change it on first sign-in.

Stop until the user explicitly approves the install. Do not provision without that approval.

### 3. Provision the lab

```bash
bash setup/provision_account.sh <connection> --wait-all
```

What it does, in order:
- Creates the roles, database, warehouse and Git repository link, then starts the lab setup as the background task `BANKING_HOL.LAB.PROVISION_LAB`.
- Builds the Lab Companion inside Snowflake (`LAB.DEPLOY_LAB_COMPANION`) at the same time, on its own warehouse `BANKING_SETUP_WH`, and prints its URL.
- The task graph loads the lab data first (about 4 minutes; the app opens then), then builds the executive demo (`PROVISION_DEMO`) and pre-trains the DS1 and DS4 reference models (`PROVISION_MODELS`) side by side, about 10 minutes more. The app shows what is still building, and holds DS1 and DS4 until the models are ready.
- With `--wait-all`, waits for `SETUP_SUMMARY.ALL_READY`.

Progress, from Snowsight or the CLI as `ACCOUNTADMIN`:
- `SELECT * FROM BANKING_HOL.LAB.SETUP_STATUS;`: one row per step, with its `PART` (Lab, Executive demo, Reference models).
- `SELECT * FROM BANKING_HOL.LAB.SETUP_SUMMARY;`: the lab `STATUS` (`READY`, `RUNNING` or `FAILED`), `DEMO_STATUS`, `MODELS_STATUS` and `ALL_READY`.

If a step fails, read its error in `SETUP_STATUS`, fix the cause, then restart with `EXECUTE TASK BANKING_HOL.LAB.PROVISION_LAB;`. The loader cannot resume, so a restart redoes every step. A failed demo or models part can rerun on its own as `HOL_ADMIN`: `CALL BANKING_HOL.LAB.LOAD_LAB_DATA('DEMO_PROVISION');` or `('MODELS')`.

### 4. Redeploy local app changes (optional)

The provisioning build comes from the public repo. To test local changes, deploy from `lab-companion/`:

```bash
snow app deploy --connection <connection> --role HOL_ADMIN
```

Stop before this, because it replaces the running app.

### 5. Create a test attendee

Use the same setup as a real attendee. The attendee's default role must be `HOL_PARTICIPANT`, or Fast-forward fails. An `ACCOUNTADMIN` default role cannot run catch-ups because `RUN_CATCHUP` is not granted to it.

As `ACCOUNTADMIN`:

```sql
CREATE USER IF NOT EXISTS <USERNAME>
    FIRST_NAME = '<first name, as CoWork should address them>'
    EMAIL = '<email>'
    PASSWORD = '<one-time password>'
    DEFAULT_ROLE = HOL_PARTICIPANT
    DEFAULT_WAREHOUSE = BANKING_WH
    DEFAULT_NAMESPACE = BANKING_HOL
    MUST_CHANGE_PASSWORD = TRUE
    COMMENT = 'Banking HOL test attendee';
GRANT ROLE HOL_PARTICIPANT TO USER <USERNAME>;
```

Stopping points:
- Generate the one-time password yourself, and do not paste it into the chat or commit it. Make it at least 14 characters: Snowflake's default password policy rejects shorter ones.
- Share it out of band. The user changes it on first sign-in, which is the attendee path.
- Never do this to an event's `FACILITATOR` login: the change replaces the password on the event's instructions page, and the old one can't be set back. Create a separate test user.
- Do not grant `HOL_ADMIN`. That account would not behave like an attendee.

### 6. Verify as the attendee

Sign in as the test user in a private browser window, then:
- Open the Lab Companion, and check the Fast-forward card on Client 360 completes.
- Check `SELECT CATCHUP, STATUS, STEP_NO, STEP_TOTAL, STEP_NAME FROM BANKING_HOL.LAB.CATCHUP_LOG;` for the run.
- If Fast-forward shows an error about the role, the user's default role is not `HOL_PARTICIPANT`.

Report the URL, the `SETUP_SUMMARY` value, the test user's name and whether Fast-forward worked.

### 7. Choose the lab mode (first sign-in)

The Lab Companion asks the first person with `HOL_ADMIN` how the lab will run (`setup/17_multi_user.sql`). Until they answer, everyone else sees "Your facilitator is still setting up the lab", so a test attendee is blocked until the installer has signed in and chosen.
- **Just me (standalone):** the usual one-account lab in `BANKING_HOL`. Pick this to test as the attendee from step 5.
- **Several attendees (multi-user):** upload a CSV (`first_name, last_name, email, team, helper`). Each attendee gets a user with a one-time password, a role `HOL_U_<USER>` and their own database `LAB_<USER>`; `helper = yes` adds `HOL_HELPER` (the helper console). The passwords are shown once in the browser: never paste them into the chat. To send details by email (including virtual walk-ins), the facilitator uses their own mailbox: **Email** on each row, **Email details** after **Add walk-in** or **Reset password** (a `mailto:` link), or **Copy email template** with the password CSV for a mail merge (`lib/welcome-email.ts`). Snowflake's `SYSTEM$SEND_EMAIL` was ruled out because it only reaches verified addresses, which would mean a two-step verify-then-send flow. Walk-ins (not on the list): in **Facilitator > Admin**, **Quick add by number** makes the number of attendees you choose (1 to 500, no CSV needed) as ATTENDEE_001, ATTENDEE_002 and so on (numbering carries on when you add more on the day; created 5 at a time, four batches in parallel; the onboarding wizard's step 4 instead creates them in the background by default, 25 a batch in task `LAB.PROVISION_RUNNER`, so the tab can be closed), with one card each: a QR code to the Lab Companion, the user name and a one-time password. **Download PDF** gives the cards eight to an A4 page, **Download CSV** the user names and passwords. A CSV import with a `spare` column set to `yes` makes spare seats too. The walk-in signs in, enrols their own MFA and gives their name on the first page (`LAB.CLAIM_SPARE`). **Add walk-in** creates a named sign-in on the spot instead. **Show on projector** puts a full-screen QR code to the Lab Companion on the big screen (no passwords on it; Esc closes). Tell attendees to sign in on their laptop, not their phone, and to choose **Authenticator app** for MFA: a passkey saved on the phone is awkward to use from the laptop. One shared projector login can't work: Snowflake requires MFA for every password sign-in, so the first person would tie it to their phone.
- **Onboarding wizard:** a facilitator's first visit opens **Get ready for your lab** (`/facilitator/onboarding`, `setup/21_onboarding.sql`), which walks through every item below in order and resumes where it was left. See `hol-onboarding-wizard` for support and recovery.
- **Short link:** **Facilitator > Admin > Short link** turns the Lab Companion's address into `tinyurl.com/<alias>` for the seat cards, projector and welcome emails; QR codes keep the direct address. The facilitator pastes their TinyURL API token there once: `LAB.SHORT_LINK` (`setup/19_short_link.sql`) stores it in the secret `BANKING_HOL.LAB.TINYURL_TOKEN` and calls `api.tinyurl.com` through `TINYURL_ACCESS_INTEGRATION`. The token is only ever a bind value (query history shows `SECRET_STRING` as `☺☺☺☺☺`; checked 8 Dec 2026). Trial accounts can't have the integration, so the card says so. Make the link before printing cards.
- **Team, photos and helpers:** **Facilitator > Admin > Team** (`LAB.PEOPLE`, `setup/20_people_and_slides.sql`) holds the facilitator and helpers: name, job title, a 256 px JPEG photo and 64 px thumbnail (made in the browser, checked as real JPEGs on the server, shown beside messages and on the slides), and **Show on slides**. Adding a helper there opens their profile form and, on Save, creates their Snowflake login, `HOL_U_<USER>` role, `LAB_<USER>` database and `HOL_HELPER` (the same `LAB.ADD_ATTENDEES` an import uses, with `helper = "true"` as text: a boolean is ignored). Helpers made in the attendee table are listed too, with a profile later. Co-facilitators are existing account users (no login is created). Only people who ticked **Show on slides** can appear on slides or in the Team poster. Removing someone from Team deletes only their profile, not their login: use the attendee table for that. `REMOVE_ATTENDEE` also deletes the profile and photo.
- **Opening slides:** **Facilitator > Slides** shows the deck; **Slides > Edit** changes it by chat (`AI_COMPLETE`, model `SLIDES_MODEL` in `SETUP_CONFIG`, default `claude-sonnet-4-6`), with versions, **Undo** and **Reset to default** (`CONTENT.SLIDE_DECKS`). Text that doesn't fit a slide continues on the next one, and the editor holds to Snowflake brand and projector rules (`AGENTS.md`, "Slides: Brand And Layout Rules"). Pictures and videos for **picture** and **video** slides live in `CONTENT.SLIDE_IMAGES`. **Changing the deck or its media never needs a redeploy**: use the `hol-slides` skill (`setup/tools/slides_sync.py`) to work on it locally. Only a new layout or rule does.
- **MFA:** `LAB.EASY_SIGN_IN` (the **Easy sign-in** button) skips MFA for attendees only for up to 24 hours, and **never for a user who holds `ACCOUNTADMIN`**, directly or through a role. If it can't read who holds it, it skips everyone.
- **Hackathon:** after choosing multi-user, **Facilitator > Hackathon** can run the lab as a team event (`setup/18_hackathon.sql`, `18b`, `18c`; the `hol-hackathon` skill). Test it as an attendee with `USE SECONDARY ROLES NONE`.
- Change it later from **Facilitator > Admin**. Set it from SQL instead with `INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('LAB_MODE', 'SINGLE')`.
- **Messages:** an attendee's reply goes to every helper (`TO_USER = '@HELPERS'` in `LAB.MESSAGES`). Helpers see it at the top of **Facilitator**, in the attendee's panel (the whole conversation) and as an unread count on the Facilitator tab. "Seen" is kept per browser. If a helper says replies are missing, check `LAB.MESSAGES` first: so far they have always been stored.
- A load test for multi-user: `node setup/tools/multi_user_load_test.mjs <conn> --users 3 --cleanup` (confirm with the user first: it creates users and spends warehouse credits).

## Known issues

- **Service not visible to SQL:** the Lab Companion is an application service. `SHOW APPLICATION SERVICES` lists it, but `SYSTEM$GET_SERVICE_STATUS` and `GRANT ... ON SERVICE` return "does not exist or not authorized" for `ACCOUNTADMIN` and `HOL_ADMIN`. Read its logs from the Snowsight app view.
- **Gateway error on the progress bar:** "upstream connect error" text where JSON was expected means the app did not answer that request. It is not yet diagnosed.
- **Nested reference step:** `10c` cannot run inside the loader, which is why `provision_account.sh` runs it after the loader.
- **One Fast-forward task per attendee:** `EXECUTE TASK` on a task that is already running drops the new request, even with `ALLOW_OVERLAPPING_EXECUTION`. In a multi-user lab the app clones `LAB.RUN_CATCHUP_TASK_<USER>` for each attendee; `11b` drops the clones when it redefines the task.

- **Shared logins don't work:** Snowflake requires MFA for every person's password sign-in (and `LEGACY_SERVICE` is going), so the first person to sign in to a shared login ties it to their phone. Walk-ins get spare seats instead.
- **Testing a password sign-in from the CLI:** the workspace hook blocks new Python connector sessions. Use `SNOWFLAKE_PASSWORD=... snow sql --temporary-connection --account <acct> --user <user> -q "SELECT CURRENT_USER()"`, with the password in the environment, never printed.
- **Running `setup/*.sql` with `snow sql -f`:** the CLI splits a bare `BEGIN ... END;` block at its semicolons. Wrap it in `EXECUTE IMMEDIATE $$ ... $$;`. `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` fails ("ambiguous column name") once the column exists, so guard it with an exception handler to keep the file re-runnable.
- **MFA for test logins:** a password user who hasn't enrolled is offered only "Verify with passkey" in automated (Playwright) browsers, and an authentication policy can't turn MFA off for Snowsight sign-ins (OPTIONAL becomes REQUIRED_SNOWFLAKE_UI_PASSWORD_ONLY). On a test account only, `ALTER USER <test user> SET MINS_TO_BYPASS_MFA = <minutes>` lets password-only sign-in work for that window and ends by itself; never on a live event or on `USER`.
- **Attendee messages:** the Lab Companion must never clear the box until the send is saved. An expired session can return the sign-in page with HTTP 200, so `postJson` treats any non-JSON answer as a failure (`components/lab/use-lab-mode.ts`).
- **Shared modules in multi-user mode** (`SHARED_MODULES` in `lib/lab-scope.ts`, today DE3) keep the BANKING_HOL names for steps and checks (`namespaceFor`); every other module is rewritten to `LAB_<USER>`.
- **Test every module as an attendee:** `E2E_USER=ADA.LOVELACE bash setup/tools/e2e_run.sh <conn> <modules>` runs each answer key rewritten for that attendee (`setup/tools/scope_for_user.ts`, the Lab Companion's own `scopeText`) as `HOL_U_<USER>`; then `scope_for_user.ts <USER> --checks > c.json` and `E2E_CALLER_ROLE=HOL_U_<USER> python3 setup/tools/e2e_checks.py <conn> c.json <USER>`. Afterwards, `SELECT COUNT(*) FROM BANKING_HOL.INFORMATION_SCHEMA.TABLES WHERE TABLE_OWNER LIKE 'HOL_U_%'` must be 0. Use a fresh attendee: re-running a module on top of its own work fails on things like tags and DMF expectations.
- **Multi-user rules found this way (30 Nov):** files run from the repo inside a catch-up must be templates (`EXECUTE IMMEDIATE FROM ... USING (LAB_DB => ...)`, e.g. `ds1.sql`); Python must take the database from the session, never `"BANKING_HOL"` (GOV4 `DATA_REQUEST`, `restore_runs.py`); each attendee has their own dbt project `LAB_<USER>.ANALYTICS.BANKING_DBT` and restricted role `HOL_R_<USER>` (created by `ADD_ATTENDEES`, restored by `RESET_ATTENDEE`), and `dbt/profiles.yml` reads `lab_db`/`lab_role` vars.
- **Notebook pools for large labs (multi-user):** every Workspace notebook takes a whole node, so `ADD_ATTENDEES` gives each attendee a pool (`LAB.ATTENDEES.NOTEBOOK_POOL`).
  - The first 100 (`SETUP_CONFIG` key `NOTEBOOK_POOL_SIZE`) use `NOTEBOOK_POOL`, so the screenshots and videos match. The next 100 use `NOTEBOOK_POOL_2`, and so on.
  - The extra pools are created when first needed, on `GEN_X64_G2_2`: the same size as `CPU_X64_XS`, 0.064 against 0.06 credits an hour, with its own 500-node limit. `CPU_X64_XS` is the fallback where `GEN_X64_G2_2` isn't offered (GCP).
  - Each pool's role `HOL_NB_<n>` is the only way to use it, so the Workspace form lists just the attendee's own pool. Multi-user mode takes `USAGE, MONITOR` on `NOTEBOOK_POOL` from `HOL_PARTICIPANT`; standalone (`APPLY_CAPACITY` with `LAB_MODE = SINGLE`) gives it back.
  - `scopeText` rewrites `NOTEBOOK_POOL` in the steps to the attendee's pool.
  - An attendee never changes pool, because their notebook service lives there.
  - `APPLY_CAPACITY` runs after every add and on each mode change, and warns at 90% of the 750 nodes per account or the 500 per instance family. Admin shows it on the **Compute** card.
  - **More than about 450 attendees in one account: ask the account team to raise the node limit before the event.** App Runtime's own nodes (the Lab Companion, attendees' apps) aren't in that estimate; whether they count against it is unverified.
- **Sizing for a big room (multi-user), from `APPLY_CAPACITY`:**

  | Workload | Ceiling | Floor |
  |---|---|---|
  | Each notebook pool | group size + 2 (102) | 1, or the warm count during warm-up |
  | `DS_TRAINING_POOL` (ML Jobs, one per node for a few minutes) | ceil(n/4) | 1, auto-suspend after 10 minutes |
  | `HOL_COMPUTE_POOL_CPU` (nothing runs on it) | 2; attendees can't use it | 1 |
  | Lab Companion (App Runtime) | ceil(n/40) instances, at most 10 | 2 from 40 attendees |
  | `BANKING_WH` | ceil(n/30) clusters, at most 10 | 1 |

  - **Ceilings only go up while the lab is multi-user,** because lowering `MAX_NODES` can stop someone's notebook or fail a training job. They're free until used. Standalone sets them exactly.
  - **The Lab Companion's instances** are set by the app itself, as `HOL_ADMIN`: `HOL_LAB_OPS` can't be granted rights on an application service (`lib/capacity.ts`). `DEPLOY_LAB_COMPANION` and `install_lab_companion.sh` put the saved count (`SETUP_CONFIG` `APP_INSTANCES`) back after a deploy, which resets it to app.yml's 1. Going from 1 to 2–3 instances on 30 Nov kept answering every request.
  - **From 100 attendees, browsers check in half as often:** `pollSeconds` 30 from `/api/lab-mode`. An open messages panel stays at 10 seconds.
- **Warm-up per session** (setup/05; Admin > Compute > Sessions, one row per day; DataOps fills them from the event times through `SCHEDULE_LAB`):
  - `LAB_WAKE_TASK_<date>` runs 20 minutes before the start. It resumes the app and warehouse, and `LAB.SET_POOL_WARMTH('WARM')` gives each notebook pool `MIN_NODES` = ceil(its attendees × warm-up %, default 33%) with `AUTO_SUSPEND_SECS = 0`. A pool with no notebooks suspends after its auto-suspend whatever `MIN_NODES` says, so warm nodes only last while it's off.
  - `LAB_SETTLE_TASK_<date>` runs an hour after the start: back to 1 node and 3600 seconds. Nodes running notebooks stay.
  - `LAB_SLEEP_TASK_<date>` runs 30 minutes after the end. It restores the app's auto-suspend, settles the pools and runs `LAB.ATTENDEE_APPS('SUSPEND')`.
  - Each task suspends itself after running (`RUN_SCHEDULED`). Test one now with `EXECUTE TASK ... AWAIT`. All three were tested on ylflhs on 30 Nov.
- **Attendee APP1 apps** run on App Runtime's managed compute until suspended. Use `LAB.ATTENDEE_APPS('STATUS' | 'SUSPEND' | 'RESUME')`, or the buttons on the Compute card.
- **Snowflake's system pools** (`SYSTEM_COMPUTE_POOL_CPU`/`_GPU`) are granted to PUBLIC, so attendees can still pick them in the notebook form. They're left as they are (Becky's default, 30 Nov).
  - `REMOVE_ATTENDEE('*')` and teardown drop the extra pools and `HOL_NB_` roles.
  - To test, set `NOTEBOOK_POOL_SIZE` to `2`, re-add the attendees, then delete the key. ylflhs keeps pools 2–4 from the 30 Nov test.
- **Lab search and Ask** (the search box, `/` or Cmd/Ctrl+K):
  - Search is Cortex Search on `BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH`, with filters on module, pathway (persona) and use case.
  - **Ask** (`/api/search/answer`, `lib/content-answer.ts`) is one `AI_COMPLETE` call grounded in a catalogue of every module, pathway and use case (so counts are exact) plus the top 8 search hits, cited as [n].
  - The model is `SETUP_CONFIG` `CONTENT_ANSWER_MODEL` (default `claude-sonnet-4-6`, falling back to `llama3.3-70b`). The model name can't be a bind variable, so it's checked against a pattern and put into the SQL.
  - Attendees' answers never see answer keys or catch-ups (the same `AUDIENCE` filter as search).
- **DE1 has no Fast-forward:** the core analytics catch-up on DA1 builds STG_PAYMENTS and MART_PAYMENT_KPIS only; MART_RM_PERFORMANCE, the nightly task and the Iceberg table are the attendee's Cortex Code work.
- **Shell heredocs in this IDE get mangled:** write SQL and scripts with the file-writing tool, then run them.

## Stopping points

- Before connecting, ask which account to use and confirm it from `snow connection test` (step 1). Never use a default connection.
- Before provisioning, get explicit approval after showing what gets installed (step 2).
- Before creating the test user, confirm the first name and email (step 2).
- Before redeploying the app, confirm the connection.
- Teardown is not covered by this skill.

## Output

Report the Lab Companion URL, the `SETUP_SUMMARY` value and the test user's name, plus any step that failed and how it was handled.
