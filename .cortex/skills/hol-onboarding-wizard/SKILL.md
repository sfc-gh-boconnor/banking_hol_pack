---
name: hol-onboarding-wizard
description: "Run, support, recover or extend the Lab Companion's facilitator onboarding wizard (/facilitator/onboarding): register the facilitator's own lab, choose the lab type, make the TinyURL short link, provision attendee seats in resumable batches, save sign-in cards, skip MFA for the lab day, add helpers and reach ready to welcome attendees. Use when a facilitator is setting up an event, when provisioning stalled or partly failed, when cards or passwords were lost, or when adding or changing a wizard step."
---

# Banking HOL: facilitator onboarding wizard

Takes a facilitator in an **already-provisioned** event account from first sign-in to ready, without an engineer. Facilitator-only (`HOL_ADMIN`); attendee and helper pages are untouched. Requesting or creating the event account is out of scope (see `banking-hol-event`).

## Where things live

| What | Where |
|---|---|
| Page and steps | `lab-companion/app/facilitator/onboarding/page.tsx`, `components/lab/onboarding-wizard.tsx` |
| Entry card on Facilitator home, first-run redirect | `OnboardingEntry` in the same file; `FirstRunRedirect` in `components/lab/lab-mode-gate.tsx` |
| Step list and status rules (pure, tested) | `lib/onboarding.ts` (`STEPS`, `deriveSteps`, `currentStep`, `batchesToRun`, `SETTABLE`) |
| Server reads and writes | `lib/onboarding-store.ts` |
| API | `app/api/onboarding/route.ts`: GET; POST `REGISTER`, `SET_STEP`, `START_JOB`, `RUN_BATCH`, `JOB` |
| Snowflake | `setup/21_onboarding.sql`: `LAB.ONBOARDING_STATE`, `LAB.PROVISION_JOBS`, `LAB.FACILITATOR_LABS`, `LAB.REGISTER_FACILITATOR(USER_NAME)` |
| Tests | `__tests__/lib/onboarding.test.ts`, `__tests__/api/onboarding.test.ts` |

## The steps

1. **Create your own lab**: profile (name, job title, photo), then **Create my lab** makes `LAB_<USER>` and `HOL_U_<USER>` like an attendee's. The facilitator's own role and namespace are not changed. A welcome dialog then lists the rest.
2. **Choose the lab type**: Multi-user or Standalone. Changing it later is in Admin.
3. **Make a short link** (optional): tinyurl.com/app, Settings then API for a token, paste, **Save token**, **Make the link**. The token goes into secret `LAB.TINYURL_TOKEN` (HOL_ADMIN only) and is never shown again.
4. **Add your attendees**: by number (spare seats `ATTENDEE_nnn`, attendees enter their own name when they sign in) or CSV. A live panel says what is made for each.
5. **Save the sign-in cards**: PDF, CSV or print. Passwords are shown once.
6. **Make sign-in easier** (optional): MFA bypass for attendees and helpers, 24 hours at most. Anyone holding ACCOUNTADMIN, including the facilitator, is always left out by `LAB.EASY_SIGN_IN`.
7. **Add your helpers** (optional): Team card (user name, **Helper (creates a login and lab)**, **Add person**, profile, **Save**), their card PDF to share privately, and how **Raise hand**, **Hands up**, **I'll take it**, **Mark resolved** and messages work.
8. **Plan your Snowday** (optional): opens the Snowday builder (`/facilitator/snowday`, see `hol-snowday`) for the event's timed agenda; done once a Snowday is published.
9. **Ready to welcome attendees**: checklist with **Open** links, projector QR, **Start presenting**.

Status comes from the account first (attendee and helper counts, `SHORT_URL`, `LAB_MODE`, `FACILITATOR_LABS`), then `ONBOARDING_STATE`, so work done in Admin counts.

## Design rules (keep them when changing it)

- **Passwords are never stored.** Lost cards are recovered by re-issuing passwords for unclaimed spare seats (`RESET_PASSWORDS`), which invalidates their old cards.
- **The one exception: the room password** (optional, step 4 and Admin, `LAB.ROOM_PASSWORD` in `setup/17`).
  - **What it does:** every attendee seat gets the same password, so cards survive a re-issue and **Print cards for every seat** works at any time. Helpers and the facilitator keep their own passwords.
  - **Where it's kept:** in `BANKING_HOL.LAB.ROOM_PASSWORD`, owned by `HOL_LAB_OPS` with no grants, so only the procedures read it. The API never returns it for `STATUS` or `OFF`.
  - **Re-issue:** Snowflake refuses a recently used password (`PRIOR_USE`), so re-issuing an attendee seat unlocks and re-enables it rather than setting the password again.
  - **On the screen:** **Show on projector** fetches it live and shows **Password: ...**. Cards can print "on the screen" instead, so they never go out of date. It is never put in the slide deck.
  - **After the event:** the sleep task (`SLEEP_LAB`, `setup/05`) calls `ROOM_PASSWORD('AFTER_EVENT')`. Once no session is left, attendee seats are disabled and the password forgotten.
  - **Testing:** never test it on an account with real attendees, because `SET` changes every attendee seat's password.
- **Background creation (step 4 default):** `START_JOB {background: true}` records batches of 25 with `BACKGROUND = TRUE` and calls `LAB.START_BACKGROUND_JOB()`, which runs task `PROVISION_RUNNER` (`LAB.RUN_PROVISION_JOB`, four batches at a time, one retry of failures, then `APPLY_CAPACITY`). The tab can be closed; step 4 and Admin poll `PROVISION_JOBS`. Passwords are dropped: cards come from the room password, or step 5 **Issue passwords for N new seats** (`RESET_PASSWORDS`). **The runner only takes `BACKGROUND` batches and only updates the step for its own job**: a browser-run job may be going at the same time (an early version took a live 150-seat run's batches on UXGBAM).
- **The facilitator's session must carry HOL_ADMIN:** the app checks `CURRENT_AVAILABLE_ROLES()`. An event login with `DEFAULT_ROLE = HOL_PARTICIPANT` and `DEFAULT_SECONDARY_ROLES = ()` can't open the console even with HOL_ADMIN granted. Fix: `ALTER USER <u> SET DEFAULT_ROLE = HOL_ADMIN DEFAULT_SECONDARY_ROLES = ('ALL')`, then sign out and back in. `configure_event_account.sh` sets this for MULTI events.
- **Batches are recorded before they run** (`PROVISION_JOBS`). `RUN_BATCH` reads the names from the job, never from the browser, skips a batch already `DONE`, and marks it `FAILED` if any seat failed. `ADD_ATTENDEES` never makes a user twice, so Resume and Retry are safe.
- **The facilitator's lab is not in `LAB.ATTENDEES`.** Deleting attendees drops their users and Standalone disables them, so the facilitator must never be on that list. `namespaceOf` (`lib/lab-mode.ts`) and `RUN_CATCHUP` (`setup/11b`) fall back to `FACILITATOR_LABS`.
- **`REGISTER` always uses the signed-in user**; the procedure also refuses anyone without HOL_ADMIN.
- `SET_STEP` only accepts the statuses in `SETTABLE` and drops detail keys that look like passwords, tokens or secrets.

## Support runbook (read-only first)

```sql
-- where each step stands
SELECT STEP_ID, STATUS, DETAIL, UPDATED_BY, UPDATED_AT FROM BANKING_HOL.LAB.ONBOARDING_STATE ORDER BY UPDATED_AT;
-- the latest provisioning job
SELECT BATCH_NO, STATUS, MADE, ERROR, UPDATED_AT FROM BANKING_HOL.LAB.PROVISION_JOBS
 WHERE JOB_ID = (SELECT MAX_BY(JOB_ID, CREATED_AT) FROM BANKING_HOL.LAB.PROVISION_JOBS) ORDER BY BATCH_NO;
-- seats made
SELECT COUNT_IF(NOT IS_HELPER) AS ATTENDEES, COUNT_IF(IS_HELPER) AS HELPERS, COUNT_IF(IS_SPARE) AS UNCLAIMED FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE';
```

- **Stalled or failed batches:** ask the facilitator to open step 4 and select **Resume** or **Retry the unfinished batches**. Read `ERROR` for the cause (compute pool quota, dbt project upload) before retrying many times.
- **Batches stuck `RUNNING`** after a closed tab are re-run by Resume; that is safe.
- **Cards lost:** step 5, **Re-issue**. Never read or reset passwords for them by SQL.
- **"isn't a facilitator (HOL_ADMIN)" on register:** grant `HOL_ADMIN` to that user (needs ACCOUNTADMIN, confirm first).
- **Wizard says not set up:** run `setup/21_onboarding.sql` and reinstall `setup/11b_catchup_runner.sql` as ACCOUNTADMIN on that account (confirm the connection first).

## Adding or changing a step

1. Add the id to `STEP_IDS` and `STEPS` (title outcome-led, UK spelling), and its rule in `deriveSteps`. Prefer a fact read from the account over a stored flag.
2. If the wizard records it, add allowed statuses to `SETTABLE`.
3. Add the panel in `onboarding-wizard.tsx`, reusing an existing Admin component where one exists. Match UI labels exactly.
4. Add tests for first-time, returning and partly set-up cases.
5. `cd lab-companion && npx vitest run __tests__/lib/onboarding.test.ts __tests__/api/onboarding.test.ts && npx tsc --noEmit`
6. **STOP:** confirm the connection before any SQL install or `snow app deploy --role HOL_ADMIN`. Do not commit unless asked.

## Test plan for a release

- **First-time:** clean account, run all steps with a few seats, then sign in as one attendee in a private window as `HOL_PARTICIPANT`.
- **Returning:** close the tab mid step 4, reopen, Resume; confirm no duplicate users and that lost cards can be re-issued.
- **Partly set up:** add attendees and a helper in Admin first; confirm the wizard credits them and offers only the rest.
