---
name: banking-hol-event
description: "Create, check, fix and end a DataOps.live event for the Payments Operations hands-on lab (Lab Companion + banking-hol-pack Workspace). Use when the HOL team needs a new lab event, wants to know if attendee accounts are ready, or needs to re-run or decommission an event. Triggers: create HOL event, new payments lab event, set up DataOps event, event accounts ready, decommission event, end event."
---

# Payments HOL: DataOps event

Creates a DataOps.live event that provisions attendee accounts with the full lab: Iceberg sources, HOL roles, dbt project, **Lab Companion** app and the **banking-hol-pack** Workspace. Every action goes through `dataops-integration/hol_event.py` (stdlib Python), which wraps the DataOps admin API with the settings tested on the reference events.

## How the event works (read once)

- **Configure project:** the project in `HOL_DATAOPS_PROJECT` (DataOps GitLab). It holds no account setup of its own: each account's pipeline is three jobs, *Initialise Pipeline*, *Download Repo* (clones `REMOTE_REPO_URL`, the public pack https://github.com/sfc-gh-boconnor/banking_hol_pack, default branch `main`), then *Configure Attendee Account*. Configure runs `deploy_banking_hol.sh`, a thin wrapper that opens a snow connection with the runner's key pair and runs this repo's `dataops-integration/configure_event_account.sh`. So every change to account setup goes in this repo, and is live for every account configured or rerun after it reaches the public pack's `main`. That script does:
  1. the bare account: event warehouse, attendee role and its grants, event database (`IF NOT EXISTS`, so reruns keep the Workspace);
  2. the event login `FACILITATOR`, the MFA policy and bypass task, Cortex settings;
  3. `setup/provision_account.sh`: about a minute of setup SQL, then the lab setup started as a background task (`LAB.PROVISION_LAB`), with the Lab Companion built inside Snowflake alongside it (`LAB.DEPLOY_LAB_COMPANION`, on `BANKING_SETUP_WH`);
  4. the attendee grants, lab mode, `LAB_COMPANION_URL` and password export, the event's instructions page and the banking-hol-pack Workspace.
- **Which repo an event installs:** `dataops/event/event_repos.txt` in the DataOps project maps event slug to repo (written by `create --repo` or `set-repo <slug> <url>`); events not listed use `REMOTE_REPO_URL`. The Workspace comes from the same repo. Team copies don't get pack fixes until they pull them.
- **Instructor access (key pair per event):** every email in the event's **Instructors** field that has a public key at `dataops-integration/instructor_keys/<slug>/<email>.pub` gets a service user `HOL_INSTRUCTOR_<NAME>` with `ACCOUNTADMIN` in every account, on each Configure run. Instructors removed from the event lose theirs on the next run. Steps:
  1. The instructor runs the `hol-instructor-key` skill in the event's repo, or `python3 dataops-integration/hol_event.py keygen <slug> <email>`: the private key goes to `~/pems/<slug>/<email>.pem` (mode 600) and must never be committed, sent or pasted; the public key is written into the repo.
  2. Commit the `.pub`, publish to the public pack, add the email as an instructor on the event, then `hol_event.py rerun <slug>` (or wait for the next Configure).
  3. Connect: snow connection with `authenticator = SNOWFLAKE_JWT`, user `HOL_INSTRUCTOR_<NAME>`, `private_key_file = ~/pems/<slug>/<email>.pem`.
  Needs `HOL_EVENT_ADMIN_TOKEN_B64` (it reads the Instructors field from the event API); without it the step is skipped.
- **Cortex Code admin (before provisioning):** `FACILITATOR` has no ACCOUNTADMIN. Make the event's `HOL_COCO_ADMIN` key pair first (`hol-coco-admin-key`: `setup/tools/service_key.py keygen <slug>`, commit `dataops-integration/service_keys/<slug>.pub`). Configure then creates the key-pair user as its first step.
- **Service user:** DataOps creates `EMERGENCY_SERVICE_USER` itself, with the public key matching the local `~/pems/EMERGENCY_SERVICE_USER.pem`; the pipeline gets the private key at run time (`DATAOPS_SNOWFLAKE_KEY_PAIR`). The DataOps SQL template's `CREATE USER IF NOT EXISTS` for it is a no-op. Never set `DATAOPS_DEBUG=1` without deleting those pipelines afterwards: it prints secrets.
- **`ready` doesn't mean the lab data has loaded.** The background task graph loads it inside the account (about 4 minutes), then builds the executive demo and the DS1/DS4 reference models side by side (about 10 minutes more). The app shows **Setting up your lab** until the lab data is in, then a *Still building in the background* bar until the demo and models are done; progress is in `SELECT * FROM BANKING_HOL.LAB.SETUP_STATUS` (or `SETUP_SUMMARY`). Restart a failed setup with `EXECUTE TASK BANKING_HOL.LAB.PROVISION_LAB`.
- **Instructions page** (`go.dataops.live/<slug>/instructions`) comes from `dataops-integration/event_instructions.md`. It is stored **per event**: `create` applies it, and every Configure run re-applies it if it differs (masked project variable `HOL_EVENT_ADMIN_TOKEN_B64`, a base64-encoded DataOps token). So edit the file and push, not the page in the DataOps UI. It shows the login and two buttons, **Open Lab Companion** and **Open Snowflake**, and only reads variables from the *Configure Attendee Account* job, captured when an account is **allocated** to an attendee.
- There is **no Open Instructions box**, because the project has no Build Homepage job. Don't add that job back.
- A brand-new account takes about **20-25 minutes** to reach `ready`: about 6 creating the account, then Configure, where the first app build waits about 8 minutes for Snowflake's build compute. A rerun takes about 5 minutes.
- **Adding accounts:** `PATCH .../event_management/<slug>` with `{"pool_size": n}`. Decommissioned accounts still count towards the pool, so add the number you want to the current pool size.
- **Event login (`FACILITATOR`):** `configure_event_account.sh` creates it (`IF NOT EXISTS`) and sets a new random 20-character password on **every** Configure run, exported as `SNOWFLAKE_PASSWORD` to the instructions page and never written to the log. No password is stored in either repo. A rerun changes the password; only attendees allocated after the rerun see the new one on their page.
  - **MFA:** the script sets the account policy `POLICY_DB.POLICIES.EVENT_AUTHENTICATION_POLICY` (`MFA_ENROLLMENT = OPTIONAL`) and a task `MFA_USERS_BYPASS` (every 23 hours) that gives person users 24 hours' MFA bypass, **except users who hold `ACCOUNTADMIN`**: they keep MFA (the lab's own `LAB.EASY_SIGN_IN` refuses them too). Those users must enrol MFA themselves; an `ACCOUNTADMIN` with no MFA enrolled can't be fixed by a bypass, so tell them before the day. If a sign-in "fails" with the right password, check `SNOWFLAKE.ACCOUNT_USAGE.LOGIN_HISTORY` for `FACILITATOR`: `SECOND_FACTOR_AUTHENTICATION_REQUIRED` means MFA, not the password.
  - **Never set a one-time password (`MUST_CHANGE_PASSWORD = TRUE`) on `FACILITATOR`.** The new password chosen at the prompt no longer matches the instructions page. For a lost `FACILITATOR` login, rerun Configure for that account, or set a random password of 14 or more characters with `MUST_CHANGE_PASSWORD = FALSE`, store it in the keychain (`security add-generic-password -U -s hol-<account>-user -a USER -w`), and tell the user the instructions page is out of date for that account. Use a separate test user for first-sign-in testing.
- **Lab mode** (DataOps project variable `HOL_LAB_MODE`, read by `configure_event_account.sh`):
  - `SINGLE` (default): one attendee per account. Configure sets `LAB_MODE = SINGLE`, so the Lab Companion never asks.
  - `MULTI`: one account for a room or a hackathon (pool 1, or one per team). Configure grants `HOL_ADMIN` to `FACILITATOR`, which makes the event login the facilitator. On first sign-in the Lab Companion opens the facilitator onboarding wizard (`/facilitator/onboarding`, `setup/21_onboarding.sql`, see `hol-onboarding-wizard`): their own lab, lab type, short link, attendees in resumable batches, cards, MFA bypass, helpers, ready checklist. Attendees then sign in to Snowsight with their own user names and one-time passwords, not through DataOps. That login is now an admin, so tell the facilitator not to share its password. For walk-ins, the facilitator uses **Quick add by number** (any number from 1 to 500, printed QR cards) in Facilitator > Admin, **Add from CSV** for a named list, and can put a QR code on the projector. Helpers are added in **Facilitator > Admin > Team**: adding a helper there also creates their Snowflake login and `LAB_<USER>` database (they are a lab user as well as a helper), with a one-time password card shown once. Attendees sign in on their laptop and choose an authenticator app for MFA.
    - Large rooms: the Lab Companion makes a notebook pool per 100 attendees (`NOTEBOOK_POOL_2`, ...) by itself. For more than about 450 attendees in one account, ask the account team to raise the account's compute pool node limit (750) before build day.
    - **The facilitator login must sign in with HOL_ADMIN:** Configure sets `DEFAULT_ROLE = HOL_ADMIN` and `DEFAULT_SECONDARY_ROLES = ('ALL')` for MULTI. Accounts configured before 10 Dec 2026 (UXGBAM, the 5 Barclays accounts, fixed by hand) had a `HOL_PARTICIPANT` default, which locks the console.
    - **Arrive ready (optional):** `HOL_PRESEED_ATTENDEES=<n>` (MULTI only) makes the lab multi-user, sizes it for n and queues n seats `ATTENDEE_001...` for the background runner, about 10 minutes for 150. `HOL_ROOM_PASSWORD=on` gives them one generated room password, so the facilitator just prints cards; without it they issue passwords in the wizard's step 5. Like `HOL_LAB_MODE` these are project variables, so set them per event or in a project used only for such events. Barclays Tech Directors Lab (10 Dec 2026) was pre-seeded with 150 per account by hand the same way.
    - Opening slides: the facilitator's deck (**Facilitator > Slides**, edited by chat in **Slides > Edit**, and with a funny **Team poster** from **Admin > Team**) lives in Snowflake, so it can be changed on the day with no redeploy. An SE who wants to work on it locally with CoCo Desktop, including their own images and videos, uses the `hol-slides` skill. Ask the facilitator to add their photo and job title (first sign-in asks once) and tick **Show on slides**, so attendees see who is helping.
    - Hackathon: after multi-user is chosen, the facilitator switches on **Facilitator > Hackathon** (teams, judges, mentors, judging). Setup is already in the build (`setup/18*`). See the `hol-hackathon` skill.

## Prerequisites

1. A DataOps personal access token with `api` scope, from app.dataops.live (**User settings > Access tokens**). The script reads `DATAOPS_TOKEN`, or the macOS keychain item `dataops-token`. To store it without echoing:
   `security add-generic-password -U -s dataops-token -a "$USER" -w`
2. Run from the repo root (the script resolves `event_instructions.md` next to itself).

Check the token works before anything else: `python3 dataops-integration/hol_event.py status <event-slug>`. A 401 error means the token is missing or expired.

## Workflow

### 1. Gather event details

Ask the user, with `ask_user_question`, for:
- **slug**: the URL name (`go.dataops.live/<slug>`). Lowercase and hyphens. It must be new, because creating with an existing slug fails.
- **name**: the display name.
- **repo**: which public GitHub repo this event installs. The team running the event may have their own copy of the pack (it holds their instructor keys, see the `hol-instructor-key` skill); default is the shared pack. Passed as `--repo`, which records it in the DataOps project's `dataops/event/event_repos.txt` and checks the repo is public and has `dataops-integration/configure_event_account.sh`.
- **instructors**: their emails go in the event's **Instructors** field; each needs a key in that repo to get access.
- **pool**: the number of attendee accounts. Expected attendees plus about 10% spare, because a failed account can be rerun but allocations can't be moved.
- **start / end**: UTC, or ISO with an offset.
- Optional: **domains** (allowed attendee email domains, e.g. `examplebank.co.uk snowflake.com`), **region** (default `aws_us_west_2`), **build** time (default 24 h before start).
- **Don't use passwordless** (`--passwordless`) for real events yet. DataOps creates the SSO user when the attendee registers (64-character hex name, default role ACCOUNTADMIN, no warehouse), seconds before their first sign-in, so the lab defaults can't be guaranteed. Setup 00's `ADOPT_SSO_ATTENDEES_TASK` fixes it within 2 minutes, which is too late. Use the default password events, where configure sets up `FACILITATOR` before registration. Tested 24 Nov 2026.

### 2. Dry run and confirm

```bash
python3 dataops-integration/hol_event.py create <slug> --name "<name>" --pool <n> \
  --start <start> --end <end> [--repo <github url>] [--domains ...] [--region ...] --dry-run
```

Show the printed settings and **stop for confirmation**. Creating an event provisions Snowflake accounts, which cost money, and they can't be deleted, only decommissioned.

### 3. Create

Run the same command without `--dry-run`. Add `--wait` if the build time is now, so the script polls until every account is `ready`. The script approves the event too; if approval is refused, tell the user a DataOps admin must approve it.

Give the user the registration link, `https://go.dataops.live/<slug>`.

### 4. Check readiness before attendees register

```bash
python3 dataops-integration/hol_event.py status <slug>
```

Every account should be `ready` with a `LAB_COMPANION_URL`. Don't open registration until they are: an attendee allocated to an unfinished account gets an instructions page with an empty Lab Companion link, and that never refreshes.

If an account is in `error`:
1. Open its `latest_pipeline_url` (shown by `status`) and read the failed job's log. Each provisioning step line is timestamped (`==> [hh:mm:ss UTC] ...`), and the log ends with the failing step and its SQL error.
2. Fix the cause in the lab repo: commit to `origin` and publish to the public pack (`git archive` into the `/tmp/banking_hol_pack` clone, commit, push), because the pipeline downloads the public pack's `main`. Account setup no longer lives in the DataOps project.
3. `python3 dataops-integration/hol_event.py rerun <slug>`

If an account is in `error` with **no** `latest_pipeline_url`, DataOps created the account but couldn't create its pipeline. This only happens after someone edits the DataOps project's job files (`pipelines/includes/...`), never from a lab repo change:
1. `hol_event.py rerun <slug> --account <SLUG>` for one of them. The answer says why, e.g. `ERR_PIPELINE_CREATE_FAILED ... jobs:download repo:script config should be a string`.
2. Fix the job file in the DataOps project. That example was an unquoted `: ` in a `script:` line (`- echo "repo: $URL"` is read as a key and value): reword it or quote the whole line.
3. Rerun all the errored accounts.
Before committing a change to those job files, check every `script:` line has no unquoted `: `, and rerun one test account straight after.

### 5. On the day

In each account, the facilitator can run `CALL BANKING_HOL.LAB.WAKE_LAB();`, so the Lab Companion is warm before the start. The pipeline also stores the event times (`BANKING_HOL.LAB.SETUP_CONFIG`), and the background setup's last step makes one session per day from them, each with a wake (20 minutes before; in a multi-user lab it also warms the notebook pools), a settle (an hour in) and a sleep (30 minutes after; suspends attendees' apps). For a MULTI event, check **Facilitator > Admin > Compute > Sessions** the day before.

### Make a single-user event multi-user by hand

The DataOps project's `HOL_LAB_MODE` is project-wide, so a room event in a SINGLE project arrives with `FACILITATOR` as a plain attendee (HOL_PARTICIPANT, no HOL_ADMIN): it **can't open the facilitator console**, and the app's **Switch to multi-user** is out of its reach. Fix each account with its `HOL_COCO_ADMIN` key (`.keys/<slug>/hol_coco_admin.pem`, account names from `service_key.py connections <slug> --dry-run`), **after `SETUP_SUMMARY.ALL_READY`** (setup's last step makes the sessions):

1. Check it is empty: `BANKING_HOL.LAB.ATTENDEES` and `PROVISION_JOBS` have no rows. Accounts built before 10 Dec 2026 also need `17`, `05`, `21` installed and the app redeployed (`hol-update-accounts`).
2. As ACCOUNTADMIN: `GRANT ROLE HOL_ADMIN TO USER FACILITATOR; ALTER USER FACILITATOR SET DEFAULT_ROLE = HOL_ADMIN DEFAULT_SECONDARY_ROLES = ('ALL');`
3. As HOL_ADMIN: `SETUP_CONFIG` `LAB_MODE = MULTI` and `APP_INSTANCES` (`1,1` under 40 seats, `2,4` for 150), then `CALL LAB.APPLY_CAPACITY(<n>)` (its "Application Service does not exist" item is normal: set instances with `ALTER APPLICATION SERVICE ... SET MIN_INSTANCES/MAX_INSTANCES` as HOL_ADMIN).
4. Optional room password: `CALL LAB.ROOM_PASSWORD('SET', '')` generates one; you never see it (Admin and the projector show it).
5. Seats: insert batches of 25 into `PROVISION_JOBS` with `BACKGROUND = TRUE` (`ATTENDEE_001...`; `SET JOB = (SELECT UUID_STRING())`, a bare `UUID_STRING()` is refused), set `ONBOARDING_STATE` `attendees` to `IN_PROGRESS` with that `jobId`, then `CALL LAB.START_BACKGROUND_JOB()`. About 12 minutes for 150; check each seat got its Workspace and dbt project.
6. A long event window (booking a month to cover an unknown day) makes a session every day: `DELETE FROM LAB.LAB_SESSIONS; CALL LAB.SCHEDULE_SESSIONS(20);` drops their tasks, and the facilitator adds the real day(s) in Admin > Compute > Sessions.
7. Anyone already signed in as `FACILITATOR` signs out and in again.

Done this way: Barclays Tech Directors Lab (150 per account) and Barclays Snowcamp (10 per account), 10 Dec 2026. For a future event, `HOL_PRESEED_ATTENDEES` and `HOL_ROOM_PASSWORD` in Configure do steps 3-5 at build time, but only where the project is MULTI.

### 6. End the event

```bash
python3 dataops-integration/hol_event.py end <slug>          # shows what will be decommissioned
python3 dataops-integration/hol_event.py end <slug> --yes    # decommissions (irreversible)
```

**Stop for explicit confirmation** before `--yes`. There is no delete endpoint: the script decommissions every account and moves the end and decommission dates to now. The API can return 500 even when decommissioning started. Trust the final status table.

## Other commands

- `instructions <slug>`: re-apply `event_instructions.md` now, instead of waiting for the next Configure run (it affects new allocations only).
- `rerun <slug>`: re-run the configure pipeline for every live account.

## Stopping points

- After the dry run in step 2: before creating anything.
- Before `end --yes`.

## Output

The event slug and registration URL, the account readiness table (each account's status and Lab Companion URL), and any accounts that need a rerun.
