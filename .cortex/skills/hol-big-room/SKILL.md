---
name: hol-big-room
description: "Run and troubleshoot a large multi-user Banking HOL lab (100 to 500 attendees in one account): provisioning seats in batches without timeouts, dbt project failures under load, compute sizing with APPLY_CAPACITY and notebook pools, app instances, warm-up and settle for a session, MFA and password load, a login load test, and what to query when the progress bar and the database disagree. Use before or during a big event, when attendee creation stalls or reports failures, when the app or notebooks are slow with a full room, or when sizing an account."
---

# Banking HOL: a big room in one account

Everything here was learned on real runs (150 attendees on ylflhs, 8 Dec 2026; the onboarding wizard on UXGBAM, 9 Dec). The account is multi-user (`SETUP_CONFIG LAB_MODE = MULTI`): each attendee has their own user, role `HOL_U_<USER>`, database `LAB_<USER>`, restricted role and notebook pool place (`setup/17_multi_user.sql`).

## Before the day (sizing)

| Workload | Limit to watch | Who sets it |
|---|---|---|
| Notebook pools | one node per running notebook; pools of 100 attendees (`NOTEBOOK_POOL`, `_2`, ...); 750 nodes per account, 500 per instance family | `LAB.APPLY_CAPACITY(n)` after every add |
| Lab Companion | ceil(n/40) instances, at most 10 | `lib/capacity.ts` as HOL_ADMIN (`SETUP_CONFIG APP_INSTANCES`) |
| `BANKING_WH` | ceil(n/30) clusters, at most 10 | `APPLY_CAPACITY` |
| ML training pool | ceil(n/4) | `APPLY_CAPACITY` |

- More than about 450 attendees: ask the account team to raise the node limit first.
- Ceilings only go up while multi-user (lowering them can stop a notebook). Resizing the app service restarts instances: never resize per batch (see below).
- Check with `CALL BANKING_HOL.LAB.APPLY_CAPACITY(<n>)` (returns warnings at 90% of a limit) and Facilitator > Admin > **Compute**.

## Making the seats

- **Use the onboarding wizard (step 4) or Admin > Quick add by number.** Seats are `ATTENDEE_001...`; numbering carries on; `ADD_ATTENDEES` never makes a user twice (an existing seat keeps its password and returns none).
- **Speed:** about 3.5-7 seconds per seat; four batches run at once. 150 seats is about 15-20 minutes.
- **Request limit:** each batch is one app request that waits for `ADD_ATTENDEES`. A batch must finish in about a minute or the browser's request is cut off while Snowflake carries on. The wizard uses **2 seats per batch** and, when a request is dropped, waits for the batch's real result in `LAB.PROVISION_JOBS` (`lib/onboarding.ts`, `app/api/onboarding`). **Known issue:** Admin's Quick add still uses 5 per batch (`SEAT_BATCH` in `lib/spare-seats.ts`) and can show false failures in a big run; prefer the wizard for large numbers until it is changed.
- **dbt projects** (one per attendee, for DE1/DE2) fail under concurrency ("Failed to upload file"): `ensure_dbt_all` retries failures one at a time and reports seats still without one. Re-adding the same seats retries them.
- **Own Workspaces** (`ensure_workspace_all`, `LAB_<USER>.PUBLIC."banking-hol-pack"`): each step runs for the whole batch at once (about 16 seconds a seat one at a time; 4 seats in one batch, account work included, took 76 seconds). Seats still without one are named in the result; **Admin > Give everyone their own Workspace** (`ADD_ATTENDEES('{"workspaces":"ALL"}')`) fills the gaps and never overwrites a seat's existing one. Reset rebuilds it fresh; remove drops it with the database.
- **Compute is sized once at the end** (`skipCapacity` per batch, one `/api/lab-mode` MULTI call). Resizing per batch restarted the app and dropped later batches (only 25 of 150 made, 8 Dec).
- **Room password (optional):** for big rooms, one password for every attendee seat (wizard step 4 or Admin), shown on the projector. A re-issue no longer breaks printed cards. See `hol-onboarding-wizard`.
- **Passwords** are shown once. Seats made while the page lost touch need **Re-issue** (wizard step 5, or Admin > select > New passwords for selected: `LAB.RESET_PASSWORDS`, 25 at a time).

## When the screen and the database disagree

Read-only, as ACCOUNTADMIN or HOL_ADMIN:

```sql
-- the wizard's latest job, batch by batch (RUNNING and recently updated = still going on the server)
SELECT BATCH_NO, STATUS, MADE, LEFT(ERROR, 150) AS ERROR, UPDATED_AT FROM BANKING_HOL.LAB.PROVISION_JOBS
 WHERE JOB_ID = (SELECT MAX_BY(JOB_ID, CREATED_AT) FROM BANKING_HOL.LAB.PROVISION_JOBS) ORDER BY BATCH_NO;
-- seats actually made, and the newest
SELECT COUNT(*) AS SEATS, COUNT_IF(IS_SPARE) AS UNCLAIMED, MAX(CREATED_AT) AS LAST_MADE FROM BANKING_HOL.LAB.ATTENDEES;
-- ADD_ATTENDEES calls still running
SELECT QUERY_TEXT, EXECUTION_STATUS, START_TIME FROM TABLE(BANKING_HOL.INFORMATION_SCHEMA.QUERY_HISTORY(RESULT_LIMIT => 500))
 WHERE QUERY_TEXT ILIKE 'CALL BANKING_HOL.LAB.ADD_ATTENDEES%' ORDER BY START_TIME DESC LIMIT 10;
```

- Batches still `RUNNING` and updated in the last 10 minutes: wait; don't press Resume or Retry yet (the wizard won't start a busy batch twice).
- All `DONE` but the page said failed: the requests timed out; reload the step, then Re-issue passwords for those seats.
- `FAILED` with an error: read it (pool quota, dbt upload, a name clash), fix, then Retry.

## Sign-in at scale

- Snowflake requires MFA for password sign-ins; a room enrolling MFA takes long. `LAB.EASY_SIGN_IN` (wizard step 6 or Admin) sets `MINS_TO_BYPASS_MFA` up to 1440 for attendees and helpers only, never anyone holding ACCOUNTADMIN. Run it the morning of each day.
- No forced password change (`MUST_CHANGE_PASSWORD = FALSE`): the card's password is the password.
- Browsers check in half as often from 100 attendees (`pollSeconds` 30 from `/api/lab-mode`).

## Load test (before the event, with the user's OK)

- `node setup/tools/multi_user_load_test.mjs <conn> --users 3 --catchup <name> --cleanup`: scripted attendees run a Fast-forward at once; reports run time, queueing and anything built outside each attendee's database.
- `loadtest/login_load_test.py` (local only, gitignored): signs every seat in with a temporary `RSA_PUBLIC_KEY_2`, restores everything afterwards (`--cleanup-only` if interrupted). It creates load and spends credits: confirm first.
- `node setup/tools/demo_load_test.mjs --account <ACCOUNT> --key <HOL_COCO_ADMIN pem> --users 50`: the executive demo with the room (below). Same temporary-key method; `--cleanup-only` if interrupted. Confirm first. More sessions than seats is fine (seats get two browsers).
- `python3 setup/tools/room_load_test.py --account <ACCOUNT> --key <pem> --password-file ~/.room_pw --users 150 --parallel 45`: the room-password work: every attendee signs in with the room password (one `snow sql -x` process each, password only in that process's environment) and runs the DE1 Fast-forward, DA1, GOV1, DS1's view and DS1's training (as a warehouse procedure, not the ML Job on `DS_TRAINING_POOL`), each scoped to their own `LAB_<USER>`. Calls `EASY_SIGN_IN` first. Report: per-step p50/p95, queueing, errors. Keep the password file outside the repo, mode 600, and delete it afterwards. A snow process is about 230 MB: keep `--parallel` to 45 on a 16 GB laptop.
- **After any test on an event account:** `setup/tools/demo_clear_live.sql` (as HOL_ADMIN), then `CALL BANKING_HOL.LAB.LOAD_LAB_DATA('RESET')` (takes about an hour at 150 attendees; it keeps seats and databases but removes their work). Check the temporary keys are gone.
- **Measured on 10 Dec (ZTGETH, 150 attendees, 45 at once):** 0 errors; sign-in about 1 s; GOV1 22 s; DS1 view 2 s; DS1 training 72 s (p50). The AI SQL steps (core Fast-forward and DA1's `FEEDBACK_ENRICHED`) were 23 s p50 but over 1,000 s p95: Cortex AI throttling under 150 simultaneous callers, not warehouse queueing. The whole run took 46 minutes. Plan for it: start DA1 and the DE1 Fast-forward in waves, or have attendees do GOV1 and the demo while it runs.

## The executive demo with the whole room

Everyone opens the same stops and presses the same buttons at the same moment. What holds it up:

- **One live payment for the room.** "Send the payment" calls `DEMO_SEND_LIVE_PAYMENT` (12f). A send within 5 minutes of the last one, before its email has arrived, joins it, and the screen says "Joined the payment sent 40 s ago". `DEMO_LIVE_SEND` holds the payment in flight; a conditional UPDATE means only one of many racing senders inserts. Result: one payment, one AI call, one email per window. Older apps call `DEMO_SEND_LATE_PAYMENT`, which now returns the shared id too.
- **The alert can't strand a payment.** `DEMO_RAISE_PAYMENT_ALERT` suspends the alert only when `DEMO_V_PAYMENTS_WAITING` is empty. The alert also fires when nothing is waiting, so it suspends itself and costs nothing idle. The AI call is capped at 150 tokens, and after 30 s in a run the fixed words are used.
- **Shared reads per instance** (`lib/server-cache.ts`):
  - every stop 30 s (the live stop 10 s), the inbox 10 s, What-if 60 s per position;
  - one in-flight load per key, and failures are never cached;
  - a facilitator's Rebuild shows within 30 s.
- **Polling:** the live stop's journey every 5 s by payment id (shared for 3 s), its charts every 10 s, the inbox every 15 s and only while visible.
- **The assistant:**
  - at most 6 agent calls at once per instance (`lib/ask-guard.ts`);
  - a seventh waits up to 20 s, then gets a polite 429 shown in the chat;
  - a suggested question is answered once and shared for 10 minutes, so typed questions are what use the 6 places.
- **Connections:** 25 per instance (`lib/sar-sdk/index.ts`).
- **Sizing for 150, the day before:** app `MAX_INSTANCES` 6, `BANKING_WH` up to 8 clusters, `LAB.SET_POOL_WARMTH('WARM', 0.6)`.
- **Clean up after a rehearsal:** `setup/tools/demo_clear_live.sql` as HOL_ADMIN removes every LIVE- payment, its alert and email (a Rebuild does too, in about 10 minutes).
- **Pass criteria for the load test:**
  - every live screen sees the email within 3 minutes;
  - 1 payment and 1 email per window;
  - stop p95 under 3 s;
  - no 5xx;
  - 429s on Ask at most 10%;
  - the investment banking stops all render.

## On the day

- Before the start (the session's lead, 60 minutes for a big room): the session's wake task (`LAB_WAKE_TASK_<date>`) resumes the app and warehouse, warms notebook pools (`LAB.SET_POOL_WARMTH('WARM', fraction)`, default 33%), and starts every app instance and holds warehouse clusters (`LAB.ROOM_WARMTH`, see `hol-warm-room` and `setup/tools/warm_room.sh`). Check Admin > Compute > Sessions the day before; the DataOps event dates can create a session for every day of the booking window (`hol-update-accounts`, traps).
- An hour in: the settle task drops pools back to 1 node (running notebooks keep theirs).
- After: the sleep task restores auto-suspend and suspends attendees' APP1 apps (`LAB.ATTENDEE_APPS('SUSPEND')`).
- Slow notebooks: check pool nodes (`SHOW COMPUTE POOLS LIKE 'NOTEBOOK_POOL%'`) against the room; warm more with `SET_POOL_WARMTH('WARM', 0.6)`.

## Stopping points

- Before a load test or anything that creates users or spends credits.
- Before resizing compute or the app during a session.
- Before re-issuing passwords (old cards stop working).

## Output

Seats made versus planned, capacity warnings, anything that failed and its cause, and what the facilitator should do next.
