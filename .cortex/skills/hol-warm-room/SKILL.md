---
name: hol-warm-room
description: "Warm a Banking HOL lab account before a big room arrives, on a schedule or by hand: every Lab Companion instance started (each warms the executive demo as it starts), BANKING_WH holding clusters for the login rush, notebook pools warmed, then settled and cooled after. Use the day before or the morning of an event, when the wake time doesn't match the real start, after a last-minute app deploy (which resets instances), or to check an account is warm."
---

# Banking HOL: warm the room before it arrives

Each new Lab Companion instance takes about a minute to start, and then about 30 s to warm the demo stops (`instrumentation.ts` → `warmDemo`, logged as `[demo] warmed 20 stops`). An app left to autoscale starts at its minimum (2) and adds instances only once a room is already logging in, so the first wave meets cold instances. The warehouse behaves the same way: it holds 1 cluster until queries queue. Warming does that work before the doors open.

## What runs, and when

Each session in `BANKING_HOL.LAB.LAB_SESSIONS` gets three one-shot serverless tasks (`setup/05_wake_schedule.sql`, made by `SCHEDULE_SESSIONS(lead)`):

| Task | When | What it does |
|---|---|---|
| `LAB_WAKE_TASK_<date>` | start − lead | `WAKE_LAB`: app resumed, auto-suspend off, notebook pools warmed, then `ROOM_WARMTH('WARM')`: app MIN = MAX instances (from `SETUP_CONFIG APP_INSTANCES`, e.g. `2,6` → 6), `BANKING_WH` MIN_CLUSTER_COUNT = `ROOM_WH_CLUSTERS` (default 1 per 50 of `CAPACITY_ATTENDEES`, at most 8) |
| `LAB_SETTLE_TASK_<date>` | start + 60 min | pools to 1 node; `ROOM_WARMTH('SETTLE')`: warehouse back to 1..max (the app keeps all its instances) |
| `LAB_SLEEP_TASK_<date>` | end + 30 min | `SLEEP_LAB`: auto-suspend back on, `ROOM_WARMTH('SLEEP')` (app back to its range), attendee apps suspended, **room password retired and attendee seats disabled after the last session**, unless `SETUP_CONFIG SEATS_OPEN_UNTIL` is still in the future |

Measured on UXGBAM (11 Dec 2026): after WARM, 4 of 4 instances were running within 1 minute, both new instances logged `warmed 20 stops` within 35 s, and 3 clusters were running. Raising the minimum doesn't restart the running instances: only the new ones logged a warm-up.

## The tool

```bash
K=.keys/<event>/hol_coco_admin.pem; A=SFSEHOL-<ACCOUNT>
bash setup/tools/warm_room.sh $A $K status     # app current of min..max, warehouse clusters, the tasks, the sessions
bash setup/tools/warm_room.sh $A $K install    # (re)create the procedures from 05 (tasks keep their times)
bash setup/tools/warm_room.sh $A $K schedule   # rebuild the tasks from LAB_SESSIONS with WAKE_LEAD_MINUTES (default 60)
bash setup/tools/warm_room.sh $A $K warm       # WAKE_LAB now, then wait until every instance is RUNNING
bash setup/tools/warm_room.sh $A $K cool       # ROOM_WARMTH('SLEEP') only: safe before the event
```

Use the HOL_COCO_ADMIN key, never a default connection. Changing a Barclays or other customer account (`install`, `schedule`, `warm`) needs the facilitator's OK first.

## Before the day (checklist)

1. **The session times are the room's real times.** Doors at 13:00 means `START_AT` 13:00, not the agenda's first talk. Check with `status`. DataOps event dates can make a session for every day of the booking window, so delete the ones you don't want in Admin > Compute > Sessions.
2. **The lead covers the arrival.** Set `WAKE_LEAD_MINUTES` to 60 for a big room (`INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('WAKE_LEAD_MINUTES', '60')`, after deleting the old row), then run `schedule`. The cost is the extra instances and clusters for that hour.
3. **`install` after the procedures change** (any account set up before ROOM_WARMTH existed). Existing tasks keep their times; they call `RUN_SCHEDULED`, which calls the new procedures.
4. **No app deploy after the wake.** `snow app deploy` resets MIN/MAX_INSTANCES to `app.yml`. If you must deploy on the day, run `warm` again afterwards.
5. **Access after the event.** If attendees keep the account afterwards (e.g. a week for the SE), set `SEATS_OPEN_UNTIL`, or the sleep task disables every seat once a room password is set: `INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('SEATS_OPEN_UNTIL', '2026-12-22 17:00:00 +00:00')`. Disable the seats yourself when that date passes (`ROOM_PASSWORD('AFTER_EVENT', '')` once no session is left), because no task does it then.
6. **Freeze the content once it's tested.** The 05:00 `REFRESH_LAB_CONTENT_TASK` replaces modules, steps and every check with GitHub `main`. A module pushed for another event would then show up for the whole room without its data or grants. Freeze with `INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('CONTENT_REFRESH', 'FALSE')`, after deleting the old row. Only the 05:00 task reads the flag, so the facilitator's Reload lab content button still works. Set it back to `TRUE` after the event.

## On the morning

- About 70 minutes before the doors, run `status`: the app should be RUNNING and the WAKE task `started` with the right cron (UTC; London is UTC in winter and UTC+1 in summer).
- After the wake time, run `status` again. You should see `RUNNING 6 of 6..6` and `clusters 3 running` for 150 seats. If the task didn't fire, run `warm` by hand. It's idempotent.
- To prove the demo is warm, look for `[demo] warmed` in the event table:
  `SELECT TIMESTAMP, VALUE FROM SNOWFLAKE.TELEMETRY.EVENTS WHERE TIMESTAMP > DATEADD('hour', -2, CURRENT_TIMESTAMP()) AND VALUE::STRING ILIKE '%[demo] warm%'`. Expect one row per instance.

## Traps

- `cool` vs `SLEEP_LAB`: never call `SLEEP_LAB` by hand before the event. It suspends attendee apps and, without `SEATS_OPEN_UNTIL`, retires the room password and disables seats. `cool` only resizes.
- WARM sets the warehouse's *minimum*: clusters run (and bill) only while the warehouse runs. Its 60 s auto-suspend still applies when the room is idle.
- `ROOM_WARMTH` never fails the step that calls it: problems come back as `room not changed: <error>` in the task's return value (`TASK_HISTORY`).
- Related: sizing ceilings and pools → `hol-big-room`; deploying and instances per account → `hol-update-accounts`.
