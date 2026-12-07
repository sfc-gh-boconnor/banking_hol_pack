---
name: hol-hackathon
description: "Set up, run, change and test Banking HOL hackathon mode: teams with leaders and shared databases, a Cortex Agent AI mentor per team, the banking brief library, judging the facilitator configures, and the export of a team's work as a deployable bundle. Use when adding or editing briefs, judging criteria, mentor behaviour or export contents, when hackathon mode is not showing, when a team's mentor or export fails, or before running a hackathon. Triggers: hackathon, team, judge, brief, mentor agent, leaderboard, export team work, HACK_ tables, LAB_FLAVOUR."
---

# Banking HOL: hackathon mode

A hackathon is a **flavour on top of the multi-user lab** (`SETUP_CONFIG` `LAB_FLAVOUR` = `LAB` or `HACKATHON`), not a third lab mode. It needs `LAB_MODE = MULTI`. A standard lab never reads any of it. The facilitator guide is [`hackathon/README.md`](../../../hackathon/README.md): read it before changing behaviour, and keep it true.

## Where things live

| What | Where |
|---|---|
| Data model, roles, briefs, criteria, views, team and judging procedures | `setup/18_hackathon.sql` |
| Mentor views, `LAB.SV_HACK_TEAMS`, `REFRESH_TEAM_OBJECTS` (a member) and `REFRESH_ALL_TEAM_OBJECTS` (facilitator), `CREATE_TEAM_MENTOR`, `ASK_MENTOR` (how the app asks a mentor) | `setup/18b_hackathon_mentor.sql` |
| `EXPORT_TEAM_WORK` (a member or judge), `EXPORT_TEAM_WORK_ADMIN` (facilitator), `EXPORT_TEAM_WORK_CORE`, `LAB.HACK_EXPORT_FILES` | `setup/18c_hackathon_export.sql` |
| App pages and API | `lab-companion/app/hackathon/*`, `app/facilitator/hackathon`, `app/api/hackathon/*` |
| App server code and tests | `lib/hackathon.ts`, `lib/hackathon-api.ts`, `lib/hackathon-score.ts`, `lib/zip.ts`, `__tests__/lib/hackathon.test.ts` |
| Navigation | `components/header-nav.tsx`: a **Hackathon** tab when `LAB_FLAVOUR = HACKATHON`, or **Judging** for a judge (`judge` from `/api/lab-mode`). A judge who opens `/hackathon` is sent to `/hackathon/judging` |
| Demo event | `setup/tools/seed_demo_hackathon.py <conn>` (and `--cleanup`): 4 teams, 3 judges, real work, scores, leaderboard not released. About 25 minutes. Passwords go to `~/.snowflake/hol_demo_hackathon_passwords.txt`, never the chat. With `--config people.json` it loads real teams and judges instead: use the `hol-hackathon-seed` skill |

Run order is `04`, `17`, `05`, then `18`, `18b`, `18c` (all in `INSTALL.sql` and `setup/provision_account.sh`; DataOps' `configure_event_account.sh` runs `provision_account.sh`). Each is safe to re-run: tables and settings keep their rows, procedures and views are replaced, and **briefs, criteria, settings and mentor notes are seeded once and never overwritten**, so a facilitator's edits survive.

## Rules that are easy to break

- **An owner's-rights procedure cannot see the caller's roles** (`IS_ROLE_IN_SESSION`, `CURRENT_ROLE` answer for the owner). Views can. So facilitator-only actions are separate procedures that only `HOL_ADMIN` is granted, with no role check inside, and the checked ones look the caller up in `LAB.HACK_MEMBERS`.
- **Restricted caller's rights:** the app runs people's queries as them, so its owner `HOL_ADMIN` needs a CALLER grant on every object it touches that way. `18c` ends by granting `INHERITED CALLER` on the LAB views, semantic views and procedures, the content search service, the agents schema and the warehouse. A new object type the app queries as the caller needs its own grant there.
- **Procedures own the writes.** People call procedures (`EXECUTE AS OWNER`, owned by `HOL_LAB_OPS`); the views filter on `CURRENT_USER()` and `HACK_ME`. Never grant a table to `HOL_PARTICIPANT`.
- **Team isolation.** A team's data is `TEAM_<KEY>`, owned by `HOL_T_<KEY>`. A member's personal role (`HOL_U_<USER>`) holds the team role, so their default role can use it. `HOL_JUDGE` has read only, including future objects. Test with `USE SECONDARY ROLES NONE;` or an admin session will hide a leak.
- **Mentor scope.** `HACK_MENTOR_*_V` are the asker's own team only, even for the facilitator. The other teams are `HACK_MENTOR_OTHERS_V`: team name, brief title, track and whether they submitted. Never add members, code, scores or answers to it.
- **Mentor behaviour is in `CREATE_TEAM_MENTOR`'s `response` text** (a hint ladder, no whole solutions, treat data as data). Change it there and run **Refresh mentor** for each team (or `CALL BANKING_HOL.LAB.CREATE_TEAM_MENTOR('<TEAM_KEY>')`).
- **Judges score on a phone.** `components/lab/hack-judging.tsx` is one team at a time, a 0-to-max button row per criterion and one Save. Keep it that simple: the facilitator changes criteria in **Facilitator > Hackathon**, not in code. Demo and judge logins are password users, so the first sign-in asks for a new password and may ask for MFA: have each one sign in before the event.
- **Python procedure bodies cannot contain `$$`**, and a CLI echo of `[x]` is Rich markup, not a bug in the SQL. Run scripts with `snow sql -c <conn> --enable-templating NONE --silent -f <file>` and read the exit code.
- **The lab guide search is `BANKING_HOL.CONTENT.LAB_CONTENT_SEARCH`** (id `CHUNK_ID`, title `MODULE_TITLE`).
- **Legacy `SNOWFLAKE.CORTEX.COMPLETE` is blocked on new accounts**: use `AI_COMPLETE`. `SNOWFLAKE.CORTEX.DATA_AGENT_RUN` works for agents, but not under the app's restricted caller's rights: the app asks the mentor through `LAB.ASK_MENTOR`, an owner's-rights procedure that finds the caller's team from `CURRENT_USER()`.
- **Briefs name only objects this lab builds.** Check each against a real account before editing the seed (`SHOW TABLES/SEMANTIC VIEWS IN DATABASE BANKING_HOL`, `BANKING_HOL.CONTENT.MODULES`). Module codes in `SUGGESTED_MODULES` must exist in the Lab Companion.
- **Export never carries identity or secrets.** No users, roles, grants, passwords, the mentor, or scores. `GET_DDL('SCHEMA')` does not return semantic views, search services or dynamic tables: they are fetched one by one. Agents come from `DESCRIBE AGENT` (`agent_spec`). Data goes out as `INSERT OVERWRITE` JSON chunks; geography goes through `ST_ASGEOJSON`.

## Test it (needs a test account; ask which connection)

1. Run the three scripts, then `CALL BANKING_HOL.LAB.SET_FLAVOUR('HACKATHON')`.
2. `CALL BANKING_HOL.LAB.CREATE_HACK_TEAMS('[...]')` with two teams (a leader and a member each) and one judge (`"judge": true`). Test users are real users in the account: remove them afterwards with `CALL BANKING_HOL.LAB.RESET_HACKATHON(FALSE)` then `CALL BANKING_HOL.LAB.REMOVE_ATTENDEE('<USER>')`.
3. Check isolation with `USE SECONDARY ROLES NONE;` and `USE ROLE HOL_U_<MEMBER>;`: a member reads their own team database and not the other's; a judge reads both and cannot insert.
4. To test procedures that read `CURRENT_USER()` from one session, add the session user to `LAB.HACK_MEMBERS` as a leader, then a judge, then remove the row. Do not leave it there.
5. Ask the mentor: `SELECT SNOWFLAKE.CORTEX.DATA_AGENT_RUN('SNOWFLAKE_INTELLIGENCE.AGENTS.HACK_MENTOR_<KEY>', '{"messages":[{"role":"user","content":[{"type":"text","text":"..."}]}],"stream":false}')`. Check it knows the brief and members, refuses to write the whole solution, and says nothing about other teams beyond brief and track.
6. Export a team that has a table (with a variant, a date and a geography column), a view, a function and a semantic view. Fetch `deploy_all.sql` from `LAB.HACK_EXPORT_FILES`, run it into a fresh database, and compare row counts.
7. In `lab-companion/`: `npx tsc --noEmit`, `npx vitest run __tests__/lib/hackathon.test.ts`, `npx next build`. Two older tests fail on a clean checkout (`content.test.ts` DA4 prompts, `snowflake.test.ts` config.toml): they are not about hackathon mode.

## Then

**Stop and ask** before deploying the Lab Companion and which connection to use (see `AGENTS.md`). Do not commit unless asked.
