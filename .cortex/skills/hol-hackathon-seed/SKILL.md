---
name: hol-hackathon-seed
description: "Create hackathon people for the Banking HOL: real teams, leaders, members and judges from a list (users with one-time passwords, team databases and mentor agents), or a complete demo event to show off (four teams, three judges, built work, submissions and scores). Also removes them again. Use when someone wants to set up teams or judges, add a judge, load the attendee list for a hackathon, seed or reset a demo hackathon, or clean up test users. Triggers: seed hackathon, demo hackathon, add judges, create teams, load hackathon people, test judges, reset demo."
---

# Banking HOL: seed hackathon people

One script does all of it: `setup/tools/seed_demo_hackathon.py`. It needs an account where the lab is installed with the hackathon setup (`setup/18`, `18b`, `18c`, which `INSTALL.sql` and `setup/provision_account.sh` run) and the lab in **multi-user** mode. It switches the lab to hackathon mode itself.

Every person it makes is a **real Snowflake user** with a one-time password, their own lab database and a notebook pool place, so it takes about a minute a person and uses warehouse credits.

## Rules

- Ask which Snowflake connection to use. Never assume a default, and never use a customer's production account.
- **Never put a password in the chat.** The script writes them to a file (mode 600) and prints only the file path.
- Get the user's go-ahead before creating or removing people: say how many users it will create or drop, and on which account.
- `--cleanup` and `--reset` only touch the teams and people named in the demo or the config file. Never run `CALL BANKING_HOL.LAB.RESET_HACKATHON(FALSE)` for this: it removes every team, including real ones.

## Workflow

### 1. Choose what to seed

Ask, with `ask_user_question`:
- **Demo event** (to show the hackathon): four teams of three (Scam Stoppers, Client Compass, Branch Wise, Retention Rangers), three judges (Rachel Hughes and Daniel Kerr have scored, Sara Ahmed has not), real work in each team database, three submissions, leaderboard not released. All users are `DEMO.<FIRST>.<LAST>`. About 25 minutes.
- **Real people** (for an event): teams, leaders, members and judges from a list. No fake work, scores or progress, and the facilitator's settings are left alone.
- **Remove** the demo, or the people in a list.

### 2. Real people: build the list

Write a JSON file, shaped like [`hackathon/people.example.json`](../../../hackathon/people.example.json):

```json
{
  "teams": [
    { "name": "Blue Herons", "brief": "APP_SCAM",
      "members": [
        { "first_name": "Ada", "last_name": "Lovelace", "email": "ada@bank.com", "leader": true, "skills": "SQL", "role": "Planner" },
        { "first_name": "Alan", "last_name": "Turing", "email": "alan@bank.com" } ] }
  ],
  "judges": [ { "first_name": "Joan", "last_name": "Clarke", "email": "joan@bank.com" } ]
}
```

- Every team needs exactly one member with `"leader": true`.
- `brief` is optional, and must be a library brief id: `APP_SCAM`, `VULNERABLE`, `PAYMENTS_SLA`, `RM_COPILOT`, `SAR_DRAFTER`, `ATTRITION_RESCUE`, `BRANCH_NETWORK`, `MODEL_RISK` (or one the facilitator added). Without one, the leader picks it in the app.
- `username` is optional: the email's local part otherwise, in upper case. An existing user keeps their password and gets the team.
- `skills`, `superpower` and `role` are optional; the mentor uses them. Members can add them in the app instead.
- Only judges: leave `teams` empty.
- Keep the file out of the repo: it holds real names and emails.

### 3. Run it

```bash
python3 -u setup/tools/seed_demo_hackathon.py <connection>                              # demo (clears its own demo data first)
python3 -u setup/tools/seed_demo_hackathon.py <connection> --config people.json         # real people, added to what is there
python3 -u setup/tools/seed_demo_hackathon.py <connection> --config people.json --reset # remove those people first, then add
python3 -u setup/tools/seed_demo_hackathon.py <connection> --cleanup                    # remove the demo
python3 -u setup/tools/seed_demo_hackathon.py <connection> --config people.json --cleanup
```

Run it in the background for more than a few people (`nohup ... > /tmp/seed.log 2>&1 &`) and check the log, because a long run can outlast the shell. It prints a line per stage, and the leaderboard at the end of a demo.

### 4. Check and report

```sql
USE ROLE HOL_ADMIN;
SELECT t.TEAM_NAME, t.BRIEF_ID, t.MENTOR_AGENT IS NOT NULL AS HAS_MENTOR, COUNT(m.USER_NAME) AS PEOPLE
FROM BANKING_HOL.LAB.HACK_TEAMS t LEFT JOIN BANKING_HOL.LAB.HACK_MEMBERS m ON m.TEAM_KEY = t.TEAM_KEY GROUP BY 1, 2, 3;
SELECT USER_NAME FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE IS_JUDGE;
```

Tell the user:
- the teams, leaders and judges created, and whether each team has a mentor
- where the passwords are: `~/.snowflake/hol_demo_hackathon_passwords.txt` for the demo, `~/.snowflake/hol_hackathon_passwords_<connection>.txt` for real people (appended to on each run)
- that each person signs in to Snowsight, must change the password, and may be asked to set up MFA, so judges and demo users should sign in once before the event
- judges land on **Judging** in the Lab Companion; leaders and members on **Hackathon**

## Stopping points

- Which connection (step 1)
- Before creating or removing people (step 3)

## Output

Teams and people created or removed, mentors present, the passwords file path (never the passwords), and anything that failed with its message.
