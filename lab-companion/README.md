# Lab Companion

A React (Next.js) app on **Snowflake App Runtime** that is installed in every lab account. It gives attendees:

- **Pathways:** choose a persona, and the app orders the modules for it.
- **Instructions:** each module's steps, Cortex Code prompts and SQL with a copy button. This is generated from the repo's vignette READMEs and `.sql` files, so it always matches the tested code.
- **Check my work:** live validation queries against the account, with a pass or fail result and a hint for each check.
- **Progress saved in Snowflake:** results land in `BANKING_HOL.LAB.LAB_PROGRESS`, so they survive refreshes and browser changes.
- **Facilitator view** (HOL_ADMIN and HOL_HELPER only; the **Facilitator** tab in the top bar):
  - `/facilitator`: the helper console. Who is on which step, who is stuck or idle, raised hands to claim and resolve, messages to one attendee or everyone (attendee replies sit at the top with a "new" badge, each attendee's panel shows the whole conversation, and the Facilitator tab shows an unread count on every page), and each attendee's checks, Fast-forwards and recent queries. The progress board is below it.
  - `/facilitator/admin` (HOL_ADMIN): lab mode (standalone or multi-user), add attendees from a CSV with one-time passwords, spare seats for walk-ins (printed QR code cards) or a walk-in added on the spot, and welcome emails sent from the facilitator's own mailbox (per-person links or a mail-merge template), make helpers, reset an attendee's work, disable a sign-in and resize compute.
- **Multi-user labs:** each attendee builds in their own `LAB_<USER>` database. `lib/lab-scope.ts` rewrites the steps, prompts, checks and catch-ups for it when they're shown or run, so the source READMEs stay in standalone form. Attendees get **Raise hand** and **Messages** buttons.

## How it works

| Piece | Where |
|---|---|
| Content | Not bundled. `npm run sync-content` builds `../content/lab-content.json` (modules, checks, pathways, use cases, catch-ups, architecture) from `../core`, `../vignettes`, `../setup/catchup` and `lib/checks.ts`; `../setup/16_content.sql` loads it and the clips in `../media/clips` into `BANKING_HOL.CONTENT`; `lib/live-content.ts` reads it |
| Checks | written in `lib/checks.ts` (one read-only SQL statement per check, returning `OK` and `DETAIL`), served from `BANKING_HOL.CONTENT.CHECKS` |
| Pathways | `../core/pathways.json`, matching `../pathways/README.md` |
| Identity and progress | `lib/lab.ts` |
| API | `app/api/checks/[code]` (run checks / latest results), `app/api/progress`, `app/api/facilitator` |

The app is owned by `HOL_ADMIN`. Checks run with the app's own rights, so they can see everything attendees build, and they only read. The attendee's user name is recorded with each result. Attendees reach the app through `USAGE` granted to `HOL_PARTICIPANT`.

## Updating content or checks

```bash
npm run sync-content        # after editing any vignette README or .sql in the repo
npm run build               # local sanity check
```

Commit `../content/lab-content.json` and publish it to the public repo, then press **Reload lab content** on the Facilitator page (or wait for the 5am refresh). No redeploy is needed for content, checks, pathways, use cases or clips.

When you add a check, test its SQL as `HOL_ADMIN` against a fully built account first. Every check in `lib/checks.ts` was validated that way in the reference account.

## Deploy

`setup/provision_account.sh` does this for each lab account. To deploy by hand:

```bash
snow sql -c <conn> -f ../setup/04_lab_companion.sql
snow app deploy --connection <conn> --role HOL_ADMIN
snow sql -c <conn> --role HOL_ADMIN -q "GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION TO ROLE HOL_PARTICIPANT"
```

The first deploy takes about 5 minutes: compute provisioning, an in-Snowflake `npm` build, then the endpoint. Remove it with `snow app teardown --force --connection <conn> --role HOL_ADMIN`.

## Local development

```bash
npm ci
SNOWFLAKE_CONNECTION_NAME=<conn> SNOWFLAKE_ROLE=HOL_ADMIN SNOWFLAKE_WAREHOUSE=BANKING_WH npm run dev
```

Locally, progress is recorded against your own Snowflake user.
