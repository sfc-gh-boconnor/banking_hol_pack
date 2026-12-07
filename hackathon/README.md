# Hackathon mode

Run the Banking HOL as a team event. Teams of attendees take a banking brief, build on the lab's governed data with their own AI mentor, submit a project, and judges score it. It sits on top of the multi-user lab, so everyone still has their own database and the same Lab Companion.

- **For attendees:** the **Hackathon** tab in the Lab Companion. [Quick start](#for-attendees).
- **For the facilitator:** **Facilitator > Hackathon**. [Run of show](#running-the-event).
- **For maintainers:** `setup/18_hackathon.sql`, `18b_hackathon_mentor.sql`, `18c_hackathon_export.sql` and `.cortex/skills/hol-hackathon/`.

## What you get

| Piece | What it does |
|---|---|
| Teams | Each team has a leader, a shared database `TEAM_<TEAM>` and a role `HOL_T_<TEAM>`. Every member keeps their own `LAB_<USER>` database too. Teams cannot read each other's databases. |
| Briefs | Eight banking briefs built on objects this lab creates: APP scams, vulnerable customers, payments SLA breaches, an RM co-pilot, SAR drafting, attrition rescue, the branch network and model risk. Teams choose one or write their own. The **Ideas** page lets anyone browse them. |
| AI mentor | Each team gets a Cortex Agent, `HACK_MENTOR_<TEAM>`, in `SNOWFLAKE_INTELLIGENCE.AGENTS` (so it also appears in CoWork). It knows the team's brief, members and the skills they shared, lab progress and what has been built in the team database. It knows the other teams at summary level only (brief and track). It gives tips, not answers, and points to the right lab module. |
| Judging | You choose the criteria, their weights and the maximum score, plus a deadline, blind judging, who sees comments, and when the leaderboard is released. Judges can read every team database and cannot change anything. |
| Export | A team downloads a zip of its work: a script that recreates it in its own Snowflake account, a sample of its data, a README and a manifest of anything to do by hand. |

Nothing changes for a standard lab: hackathon mode is a flag (`LAB_FLAVOUR`) in `BANKING_HOL.LAB.SETUP_CONFIG`.

## Try it with a demo event

To show hackathon mode without a room of people, seed a demo event:

```bash
python3 setup/tools/seed_demo_hackathon.py <snow-connection>            # seed it (about 25 minutes: it makes 14 real users)
python3 setup/tools/seed_demo_hackathon.py <snow-connection> --cleanup  # remove only what it made
```

It switches the lab to hackathon mode and makes four teams of three (Scam Stoppers, Client Compass, Branch Wise and Retention Rangers) and three judges. Each team has a brief, member profiles, a mentor, and real work in its team database built from the lab's own data. Three teams have submitted. Rachel Hughes and Daniel Kerr have scored them; Sara Ahmed has not, so you can score live as her. Retention Rangers has not submitted, and the leaderboard is not released, so you can show both. Everyone is named `DEMO.<FIRST>.<LAST>`. The one-time passwords are written to `~/.snowflake/hol_demo_hackathon_passwords.txt` (mode 600) and never printed. Run it again to start over: it clears its own data first and touches nothing else.

To see the team view yourself, sign in as a demo leader such as `DEMO.PRIYA.NAIR` (password from that file; Snowflake asks for a new one at first sign-in, and may ask for MFA). The facilitator and judging pages work from your own facilitator sign-in.

The same script loads real teams, leaders and judges from a JSON file, with no fake work or scores: `--config people.json` (shaped like [`people.example.json`](people.example.json)). In Cortex Code, the `hol-hackathon-seed` skill walks through it.

## Before the event

1. Install the lab as usual. `INSTALL.sql` and `setup/provision_account.sh` run the three hackathon scripts after step 17. On an account that already has the lab, run them as ACCOUNTADMIN, in order: `18_hackathon.sql`, `18b_hackathon_mentor.sql`, `18c_hackathon_export.sql`. They are safe to re-run.
2. Choose **multi-user** in **Facilitator > Admin**. Hackathon mode needs it.
3. In **Facilitator > Hackathon**, press **Switch to hackathon mode**. A **Hackathon** tab appears for everyone.
4. Set up judging: check the criteria and weights, set a deadline, decide on blind judging.
5. Add teams and judges. Paste one person per line: `first name, last name, email, team, role`, where the role is `leader`, `judge` or blank. Copy the one-time passwords as they appear: they are never shown again.
6. Check each team has a mentor. The teams table shows the briefs, what each team has built and a **Refresh mentor** button.

Team size is limited by the **Team size limit** setting (6 by default). A team leader can add members until then.

## Running the event

| When | What |
|---|---|
| Kick-off | Show **Ideas**. Leaders pick a brief (or write their own) on their team page. |
| Build | Teams use the briefs' starter modules (and their **Fast-forward** buttons) for foundations, build in `TEAM_<TEAM>`, and ask their mentor for tips. Run `USE ROLE HOL_T_<TEAM>;` so teammates can use what you create. |
| Stuck | The existing helper console and **raise a hand** still work. |
| Deadline | Submissions close at the deadline, or when you switch **Submissions are open** off. |
| Judging | Judges open **Hackathon > Judging**. You see the leaderboard as it builds. |
| Results | Switch on **Show the leaderboard to teams**. Optionally also **Show judges' comments to teams**. |
| After | Teams press **Export my team's work**. You can export any team from **Facilitator > Hackathon**. |

To start again, use **Start again** at the bottom of **Facilitator > Hackathon**. It lists what it will remove first. It clears teams, team databases, mentor agents, scores, submissions and exports. People and their personal databases stay; reset those from **Facilitator > Admin**.

## For attendees

1. Open the **Hackathon** tab. Your team leader chooses the brief; everyone can read it.
2. Tell your mentor what you bring, in **About you**. It uses this to suggest who takes what.
3. Press a module code in the **Starter kit**, then **Fast-forward** to get the foundations for your brief.
4. Build in your team database. Run `USE ROLE HOL_T_<TEAM>;` first so teammates can use what you create.
5. Ask the mentor: "What should we build first?" It gives hints. Ask again for more.
6. Submit before the deadline. Any team member can.
7. After the event, press **Export my team's work** and keep the zip.

All data is synthetic. Never put real customer data through the lab.

## What the export contains

| File | What it is |
|---|---|
| `README.md` | What was built, how to deploy, what it needs. A short summary is written by Cortex AI from the object names and is marked as such. |
| `deploy.sql` | Creates a database, schemas, tables, views, semantic views, search services, functions, procedures and agents. Schemas and tables are created only if missing, so running it again never wipes data. Everything else is `CREATE OR REPLACE`. |
| `data/<SCHEMA>.<TABLE>.sql` | A sample of each table as `INSERT` statements (the first 10,000 rows by default, up to about 2.5 MB). Each file replaces the table's contents, so load it once. |
| `deploy_all.sql` | `deploy.sql` plus the data, when it is small enough to run as one file. |
| `manifest.json` | Every object and what happened to it. |

Not included: users, roles and grants, passwords and secrets (a value that looks like one is redacted), the team's mentor, and judges' scores. Objects that cannot be written as SQL are listed with how to recreate them: Streamlit apps, models, notebooks, and Iceberg or external tables. Columns of types the export cannot carry (binary, vector) are left empty and named.

The objects read from the lab's source data (`BANKING_HOL`). The bundle does not copy it: install it first from this repository, or export with the name of your own database as the source database.

## How it is built

| File | What it holds |
|---|---|
| `setup/18_hackathon.sql` | Tables, role `HOL_JUDGE`, briefs and criteria (seeded once, never overwritten), role-filtered views, and the procedures: `SET_FLAVOUR`, `SET_HACK_SETTING`, `CREATE_HACK_TEAMS`, `ADD_TEAM_MEMBERS`, `PICK_BRIEF`, `SAVE_MEMBER_PROFILE`, `SUBMIT_PROJECT`, `SCORE_TEAM`, `SYNC_JUDGE_ACCESS`, `RESET_HACKATHON`. |
| `setup/18b_hackathon_mentor.sql` | The views and the semantic view `LAB.SV_HACK_TEAMS` the mentor reads, `REFRESH_TEAM_OBJECTS`, `CREATE_TEAM_MENTOR` and `ASK_MENTOR` (how the app asks a team's mentor). |
| `setup/18c_hackathon_export.sql` | `EXPORT_TEAM_WORK` and the table the files land in. |
| `lab-companion/` | `/hackathon`, `/hackathon/ideas`, `/hackathon/judging`, `/facilitator/hackathon`, `app/api/hackathon/*`, `lib/hackathon*.ts`, `lib/zip.ts`. |

People only call procedures. The views filter on `CURRENT_USER()`, so a team sees its own rows and judges, helpers and the facilitator see every team. The app runs a person's queries with their own rights; the facilitator pages run as the app after checking `HOL_ADMIN`.

## Known limits

- The mentor sees a team's objects as at the last refresh (every question to it refreshes them, at most once a minute).
- Several teams asking their mentor at once each start an agent run; budget for it like any other Cortex Agent use.
- A judge scores in the app only. Scoring from SQL is `CALL BANKING_HOL.LAB.SCORE_TEAM(...)` as a judge.
- Teams can only be created in the app or with `CREATE_HACK_TEAMS`. Moving a person to another team is not supported: remove them in **Facilitator > Admin** and add them again.
