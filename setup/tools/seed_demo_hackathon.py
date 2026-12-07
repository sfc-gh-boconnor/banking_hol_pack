#!/usr/bin/env python3
"""Seed (or remove) a demo hackathon so the whole thing can be shown without a room of people.

  python3 setup/tools/seed_demo_hackathon.py <snow-connection>            seed the demo event
  python3 setup/tools/seed_demo_hackathon.py <snow-connection> --cleanup  remove only what the demo made

  python3 setup/tools/seed_demo_hackathon.py <snow-connection> --config people.json [--reset]
        real teams, leaders and judges from a JSON file (no fake work or scores); adds to what is there,
        or with --reset first removes those teams and people. --cleanup with --config removes them.
        Passwords go to ~/.snowflake/hol_hackathon_passwords_<connection>.txt (appended, mode 600).

What it makes, on top of an account where setup/18, 18b and 18c have run:
  * the lab in hackathon mode, four teams of three (a leader each), two judges, all with real users
  * a brief for every team, a profile for every member, and each team's mentor agent
  * work in each team database (tables, views, a function, a semantic view) built from the lab's own data
  * three submissions (one team has not submitted), scores from both judges, and some lab progress
  * the leaderboard is NOT released, so you can release it live

The demo users are real users with one-time passwords, written to ~/.snowflake/hol_demo_hackathon_passwords.txt
(mode 600) and never printed. Everything is named DEMO.<FIRST>.<LAST> or belongs to one of the four demo teams, so
--cleanup never touches anything else. Safe to run again: it clears the demo data first.
"""
import json
import os
import subprocess
import sys

CONN = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else None
CLEANUP = "--cleanup" in sys.argv
RESET = "--reset" in sys.argv
CONFIG = sys.argv[sys.argv.index("--config") + 1] if "--config" in sys.argv and sys.argv.index("--config") + 1 < len(sys.argv) else None
DEMO = CONFIG is None
PASSWORDS = os.path.expanduser("~/.snowflake/hol_demo_hackathon_passwords.txt" if DEMO else f"~/.snowflake/hol_hackathon_passwords_{CONN}.txt")

TEAMS = {
    "Scam Stoppers": dict(brief="APP_SCAM", members=[("Priya", "Nair", True), ("Tom", "Becker", False), ("Aisha", "Khan", False)]),
    "Client Compass": dict(brief="RM_COPILOT", members=[("Marcus", "Doyle", True), ("Elena", "Rossi", False), ("Sam", "Okafor", False)]),
    "Branch Wise": dict(brief="BRANCH_NETWORK", members=[("Hannah", "Cole", True), ("Dev", "Patel", False), ("Lucy", "Marsh", False)]),
    "Retention Rangers": dict(brief="ATTRITION_RESCUE", members=[("Oliver", "Grant", True), ("Mei", "Lin", False), ("Jack", "Turner", False)]),
}
JUDGES = [("Rachel", "Hughes"), ("Daniel", "Kerr"), ("Sara", "Ahmed")]   # Sara has not scored: score live in the demo

PROFILES = {
    ("Priya", "Nair"): ("Fraud rules, SQL, case investigation", "Spots the odd one out in a pile of cases", "Planner"),
    ("Tom", "Becker"): ("Python, feature engineering", "Turns messy data into signals", "Data wrangler"),
    ("Aisha", "Khan"): ("Prompting, agents, UX writing", "Explains a decision in plain English", "Presenter"),
    ("Marcus", "Doyle"): ("Relationship management, payments", "Knows what an RM asks before a call", "Planner"),
    ("Elena", "Rossi"): ("Semantic models, Cortex Analyst", "Makes a metric mean one thing", "Agent builder"),
    ("Sam", "Okafor"): ("React, APIs", "Ships a working demo", "App builder"),
    ("Hannah", "Cole"): ("Retail distribution strategy", "Asks what a closure costs the customer", "Planner"),
    ("Dev", "Patel"): ("Geospatial, SQL", "Draws the map that makes the point", "Data wrangler"),
    ("Lucy", "Marsh"): ("Finance, storytelling", "Turns numbers into a decision", "Presenter"),
    ("Oliver", "Grant"): ("Data science, model risk", "Questions every model's evidence", "Planner"),
    ("Mei", "Lin"): ("ML, Snowpark", "Gets a model into the registry", "Data wrangler"),
    ("Jack", "Turner"): ("Marketing analytics", "Knows which offer a customer will take", "Presenter"),
}

SUBMISSIONS = {
    "Scam Stoppers": ("Pause and Check", "Scores a disputed payment before it is released, explains the top reasons in plain English and hands the investigator the evidence to hold the payment and call the customer.", "Priya Nair"),
    "Client Compass": ("Ten Minutes Before the Call", "A Client 360 agent for relationship managers: payment health, feedback and what to raise first, on one governed semantic view.", "Marcus Doyle"),
    "Branch Wise": ("What a Closure Really Costs", "Cost per visit for every branch, and the customers a closure would leave furthest from a branch, on a map.", "Hannah Cole"),
}

# criterion order: IMPACT, AI, GOVERNANCE, TECHNICAL, EXPERIENCE, PRESENTATION
SCORES = {
    "Scam Stoppers": {("Rachel", "Hughes"): [9, 8, 8, 8, 7, 8], ("Daniel", "Kerr"): [8, 9, 9, 7, 8, 9]},
    "Client Compass": {("Rachel", "Hughes"): [8, 9, 7, 8, 9, 7], ("Daniel", "Kerr"): [7, 8, 7, 9, 8, 8]},
    "Branch Wise": {("Rachel", "Hughes"): [7, 6, 6, 8, 7, 8], ("Daniel", "Kerr"): [6, 7, 7, 7, 8, 7]},
}
COMMENTS = {
    ("Scam Stoppers", "Rachel Hughes", "IMPACT"): "A real problem, sized in pounds. I would put this in front of our fraud team.",
    ("Scam Stoppers", "Daniel Kerr", "GOVERNANCE"): "Masking, an audit trail and a human decision on every hold. Exactly right.",
    ("Client Compass", "Rachel Hughes", "EXPERIENCE"): "An RM could use this tomorrow.",
    ("Branch Wise", "Daniel Kerr", "AI"): "Strong analysis. Where is the AI beyond the map?",
}
CRITERIA = ["IMPACT", "AI", "GOVERNANCE", "TECHNICAL", "EXPERIENCE", "PRESENTATION"]

PROGRESS = {
    "Scam Stoppers": ["c0_estate_published", "c1_iceberg_published", "c1_payments_rows", "ai4_call_insights", "ai4_evidence_read"],
    "Client Compass": ["c0_estate_published", "c1_iceberg_published", "da2_semantic_view", "da2_semantic_query", "ai1_agent", "ai1_tool", "ops1_agent"],
    "Branch Wise": ["c0_estate_published", "c1_iceberg_published", "da3_semantic_view", "da3_catchment", "da3_closure_impact", "da3_maps"],
    "Retention Rangers": ["c0_estate_published", "ds1_features", "ds1_experiment", "ds1_model_registered", "ds1_scored"],
}
MODULE_OF = lambda cid: cid.split("_")[0].upper()
UNAMES, EMAILS = {}, {}


def load_config(path):
    """Real people instead of the demo: teams, members and judges from a JSON file (see the hol-hackathon-seed skill)."""
    global TEAMS, JUDGES, PROFILES
    cfg = json.load(open(path))
    TEAMS, JUDGES, PROFILES = {}, [], {}
    for t in cfg.get("teams", []):
        members = []
        for m in t.get("members", []):
            f, l = m["first_name"].strip(), m.get("last_name", "").strip()
            members.append((f, l, bool(m.get("leader"))))
            EMAILS[(f, l)] = m["email"].strip()
            UNAMES[(f, l)] = (m.get("username") or m["email"].split("@")[0]).upper()
            if any(m.get(k) for k in ("skills", "superpower", "role")):
                PROFILES[(f, l)] = (m.get("skills", ""), m.get("superpower", ""), m.get("role", ""))
        if not any(x[2] for x in members):
            raise SystemExit(f"Team {t['name']} needs a leader (\"leader\": true on one member)")
        TEAMS[t["name"].strip()] = dict(brief=t.get("brief"), members=members)
    for j in cfg.get("judges", []):
        f, l = j["first_name"].strip(), j.get("last_name", "").strip()
        JUDGES.append((f, l))
        EMAILS[(f, l)] = j["email"].strip()
        UNAMES[(f, l)] = (j.get("username") or j["email"].split("@")[0]).upper()
    if not TEAMS and not JUDGES:
        raise SystemExit("The config has no teams and no judges")


def email(f, l):
    return EMAILS.get((f, l)) or f"{f}.{l}@example.com".lower()


def key(s):
    return "".join(c if c.isalnum() else "_" for c in s.upper()).strip("_")


def user(first, last):
    return UNAMES.get((first, last)) or f"DEMO.{first}.{last}".upper()


def run(sql, role="HOL_ADMIN"):
    """Run SQL as a role on the connection; returns the rows of the last statement."""
    cmd = ["snow", "sql", "-c", CONN, "--enable-templating", "NONE", "--silent", "--format", "json", "-q",
           f"USE ROLE {role}; USE WAREHOUSE BANKING_WH; USE SECONDARY ROLES NONE; {sql}"]
    r = subprocess.run(cmd, capture_output=True, text=True)
    out = r.stdout.strip()
    if r.returncode != 0:
        raise SystemExit(f"SQL failed ({r.returncode}):\n{(r.stderr or out)[-1500:]}\n--- statement ---\n{sql[:600]}")
    if not out:
        return []
    data = json.loads(out)
    return data[-1] if data and isinstance(data[0], list) else data


def q(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "''") + "'"


def cleanup():
    team_keys = [key(t) for t in TEAMS]
    users = [user(f, l) for t in TEAMS.values() for f, l, _ in t["members"]] + [user(f, l) for f, l in JUDGES]
    tk = ", ".join(q(k) for k in team_keys)
    us = ", ".join(q(u) for u in users)
    for k in team_keys:
        run(f"DROP AGENT IF EXISTS SNOWFLAKE_INTELLIGENCE.AGENTS.HACK_MENTOR_{k}; DROP DATABASE IF EXISTS TEAM_{k}; DROP ROLE IF EXISTS HOL_T_{k}", "ACCOUNTADMIN")
    for t in ("HACK_SCORES", "HACK_SUBMISSIONS", "HACK_JUDGE_ASSIGNMENTS", "HACK_TEAM_OBJECTS", "HACK_EXPORTS"):
        run(f"DELETE FROM BANKING_HOL.LAB.{t} WHERE TEAM_KEY IN ({tk})")
    run(f"DELETE FROM BANKING_HOL.LAB.HACK_EXPORT_FILES WHERE EXPORT_ID NOT IN (SELECT EXPORT_ID FROM BANKING_HOL.LAB.HACK_EXPORTS)")
    run(f"DELETE FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE USER_NAME IN ({us})")
    run(f"DELETE FROM BANKING_HOL.LAB.HACK_TEAMS WHERE TEAM_KEY IN ({tk})")
    for u in users:
        run(f"CALL BANKING_HOL.LAB.REMOVE_ATTENDEE({q(u)})")
    print("removed those teams and people")


def objects():
    """Work for each team, built from the lab's own data. Created by the facilitator role; the team role is granted
    rights on whatever appears (future grants), so members see it."""
    B = "BANKING_HOL"
    return {
        "SCAM_STOPPERS": [
            f"""CREATE OR REPLACE TABLE TEAM_SCAM_STOPPERS.ANALYTICS.DISPUTE_SIGNALS AS
                SELECT d.DISPUTE_ID, d.CUSTOMER_ID, d.OPENED_TS, d.MERCHANT, d.AMOUNT_GBP, d.REASON_CODE, c.AGE, c.CITY,
                       IFF(d.AMOUNT_GBP >= 500, 2, IFF(d.AMOUNT_GBP >= 100, 1, 0)) + IFF(c.AGE >= 70, 2, IFF(c.AGE >= 60, 1, 0)) AS RISK_POINTS
                FROM {B}.RAW_DATA.RB_DISPUTES d JOIN {B}.RAW_DATA.RB_CUSTOMERS c ON c.CUSTOMER_ID = d.CUSTOMER_ID""",
            "CREATE OR REPLACE FUNCTION TEAM_SCAM_STOPPERS.ANALYTICS.RISK_BAND(P NUMBER) RETURNS VARCHAR AS 'IFF(P >= 3, ''HIGH'', IFF(P >= 2, ''MEDIUM'', ''LOW''))'",
            """CREATE OR REPLACE VIEW TEAM_SCAM_STOPPERS.ANALYTICS.HOLD_AND_CALL AS
                SELECT *, TEAM_SCAM_STOPPERS.ANALYTICS.RISK_BAND(RISK_POINTS) AS RISK_BAND FROM TEAM_SCAM_STOPPERS.ANALYTICS.DISPUTE_SIGNALS WHERE RISK_POINTS >= 2""",
            """CREATE OR REPLACE SEMANTIC VIEW TEAM_SCAM_STOPPERS.ANALYTICS.SV_SCAM_SIGNALS
                TABLES (s AS TEAM_SCAM_STOPPERS.ANALYTICS.DISPUTE_SIGNALS PRIMARY KEY (DISPUTE_ID) WITH SYNONYMS = ('disputes', 'scam signals'))
                FACTS (s.amount AS AMOUNT_GBP, s.risk_points AS RISK_POINTS)
                DIMENSIONS (s.reason AS REASON_CODE, s.city AS CITY, s.merchant AS MERCHANT, s.opened AS OPENED_TS)
                METRICS (s.dispute_count AS COUNT(s.dispute_id) COMMENT = 'Number of disputes', s.disputed_gbp AS SUM(s.amount) COMMENT = 'Total disputed in GBP')""",
        ],
        "CLIENT_COMPASS": [
            f"""CREATE OR REPLACE TABLE TEAM_CLIENT_COMPASS.ANALYTICS.CLIENT_HEALTH AS
                WITH pay AS (SELECT a.CUSTOMER_ID, COUNT(*) AS PAYMENTS, SUM(p.AMOUNT) AS VOLUME, AVG(IFF(p.STATUS <> 'COMPLETED', 1, 0)) AS FAILED_SHARE, AVG(p.PROCESSING_TIME_MS) AS AVG_MS
                             FROM {B}.RAW_DATA.PAYMENTS p JOIN {B}.RAW_DATA.ACCOUNTS a ON a.ACCOUNT_ID = p.ORIGINATOR_ACCOUNT_ID GROUP BY a.CUSTOMER_ID),
                     fb AS (SELECT CUSTOMER_ID, AVG(RATING) AS AVG_RATING, COUNT(*) AS FEEDBACK_ITEMS FROM {B}.RAW_DATA.CUSTOMER_FEEDBACK GROUP BY CUSTOMER_ID)
                SELECT c.CUSTOMER_ID, c.CUSTOMER_NAME, c.SECTOR, c.COUNTRY, pay.PAYMENTS, ROUND(pay.VOLUME, 2) AS VOLUME, ROUND(pay.FAILED_SHARE, 4) AS FAILED_SHARE,
                       ROUND(pay.AVG_MS) AS AVG_MS, ROUND(fb.AVG_RATING, 2) AS AVG_RATING, fb.FEEDBACK_ITEMS
                FROM {B}.RAW_DATA.CUSTOMERS c LEFT JOIN pay ON pay.CUSTOMER_ID = c.CUSTOMER_ID LEFT JOIN fb ON fb.CUSTOMER_ID = c.CUSTOMER_ID""",
            """CREATE OR REPLACE VIEW TEAM_CLIENT_COMPASS.ANALYTICS.CLIENTS_TO_CALL AS
                SELECT * FROM TEAM_CLIENT_COMPASS.ANALYTICS.CLIENT_HEALTH
                WHERE FAILED_SHARE > (SELECT AVG(FAILED_SHARE) FROM TEAM_CLIENT_COMPASS.ANALYTICS.CLIENT_HEALTH) OR AVG_RATING < 3""",
            """CREATE OR REPLACE SEMANTIC VIEW TEAM_CLIENT_COMPASS.ANALYTICS.SV_CLIENT_HEALTH
                TABLES (h AS TEAM_CLIENT_COMPASS.ANALYTICS.CLIENT_HEALTH PRIMARY KEY (CUSTOMER_ID) WITH SYNONYMS = ('clients', 'client health'))
                FACTS (h.payments AS PAYMENTS, h.volume AS VOLUME, h.failed_share AS FAILED_SHARE, h.rating AS AVG_RATING)
                DIMENSIONS (h.client AS CUSTOMER_NAME, h.sector AS SECTOR, h.country AS COUNTRY)
                METRICS (h.client_count AS COUNT(h.customer_id) COMMENT = 'Number of clients', h.payment_volume AS SUM(h.volume) COMMENT = 'Payment volume', h.avg_failed_share AS AVG(h.failed_share) COMMENT = 'Average share of payments that did not complete')""",
        ],
        "BRANCH_WISE": [
            f"""CREATE OR REPLACE TABLE TEAM_BRANCH_WISE.ANALYTICS.BRANCH_USAGE AS
                SELECT b.BRANCH_ID, b.BRANCH_NAME, b.CITY, b.FORMAT, b.ANNUAL_COST_GBP, b.STAFF, ANY_VALUE(b.LOCATION) AS LOCATION,
                       COUNT(v.VISIT_ID) AS VISITS, COUNT(DISTINCT v.CUSTOMER_ID) AS VISITORS,
                       ROUND(b.ANNUAL_COST_GBP / NULLIF(COUNT(v.VISIT_ID), 0), 2) AS COST_PER_VISIT
                FROM {B}.RETAIL.BRANCHES b LEFT JOIN {B}.RETAIL.BRANCH_VISITS v ON v.BRANCH_ID = b.BRANCH_ID
                GROUP BY b.BRANCH_ID, b.BRANCH_NAME, b.CITY, b.FORMAT, b.ANNUAL_COST_GBP, b.STAFF""",
            """CREATE OR REPLACE VIEW TEAM_BRANCH_WISE.ANALYTICS.CLOSURE_CANDIDATES AS
                SELECT * FROM TEAM_BRANCH_WISE.ANALYTICS.BRANCH_USAGE
                WHERE COST_PER_VISIT > 1.5 * (SELECT AVG(COST_PER_VISIT) FROM TEAM_BRANCH_WISE.ANALYTICS.BRANCH_USAGE) ORDER BY COST_PER_VISIT DESC""",
        ],
        "RETENTION_RANGERS": [
            f"""CREATE OR REPLACE TABLE TEAM_RETENTION_RANGERS.ANALYTICS.AT_RISK_CUSTOMERS AS
                SELECT s.CUSTOMER_ID, c.FIRST_NAME, c.LAST_NAME, c.CITY, c.SEGMENT, c.ANNUAL_INCOME_GBP, s.CHURN_PROBABILITY, s.RISK_BAND
                FROM {B}.ML_REFERENCE.RB_ATTRITION_SCORES s JOIN {B}.RAW_DATA.RB_CUSTOMERS c ON c.CUSTOMER_ID = s.CUSTOMER_ID WHERE s.CHURN_PROBABILITY >= 0.5""",
            """CREATE OR REPLACE VIEW TEAM_RETENTION_RANGERS.ANALYTICS.RETENTION_QUEUE AS
                SELECT CUSTOMER_ID, FIRST_NAME, LAST_NAME, CITY, SEGMENT, CHURN_PROBABILITY FROM TEAM_RETENTION_RANGERS.ANALYTICS.AT_RISK_CUSTOMERS ORDER BY CHURN_PROBABILITY DESC""",
        ],
    }


def seed():
    if DEMO or RESET:
        cleanup()
    briefs = {r["BRIEF_ID"] for r in run("SELECT BRIEF_ID FROM BANKING_HOL.LAB.HACK_BRIEFS")}
    unknown = [t["brief"] for t in TEAMS.values() if t.get("brief") and t["brief"] not in briefs]
    if unknown:
        raise SystemExit(f"Unknown brief ids: {unknown}. Choose from {sorted(briefs)} or leave brief out.")
    print("switching the lab to hackathon mode ...")
    r = run("CALL BANKING_HOL.LAB.SET_FLAVOUR('HACKATHON')")
    if "error" in json.dumps(r).lower():
        raise SystemExit(f"Could not switch on hackathon mode: {r}")
    for k, v in ((("LEADERBOARD_VISIBLE", "FALSE"), ("SUBMISSIONS_OPEN", "TRUE"), ("SUBMISSION_DEADLINE", ""), ("BLIND_JUDGING", "FALSE")) if DEMO else ()):
        run(f"CALL BANKING_HOL.LAB.SET_HACK_SETTING({q(k)}, {q(v)})")

    rows = []
    for team, t in TEAMS.items():
        for f, l, lead in t["members"]:
            rows.append({"first_name": f, "last_name": l, "email": email(f, l), "username": user(f, l), "team": team, "leader": lead})
    for f, l in JUDGES:
        rows.append({"first_name": f, "last_name": l, "email": email(f, l), "username": user(f, l), "judge": True})
    print(f"creating {len(rows)} people, {len(TEAMS)} teams and their mentors (about a minute a person) ...")
    out = run(f"CALL BANKING_HOL.LAB.CREATE_HACK_TEAMS($${json.dumps(rows)}$$)")
    v = list(out[0].values())[0]
    res = json.loads(v) if isinstance(v, str) else v
    if "error" in res:
        raise SystemExit(f"Could not create the teams: {res['error']}")
    failed = [a for a in res.get("results", []) if a.get("status") in ("failed", "skipped")]
    if failed:
        raise SystemExit(f"Some people were not created: {failed}")
    fd = os.open(PASSWORDS, os.O_WRONLY | os.O_CREAT | (os.O_TRUNC if DEMO else os.O_APPEND), 0o600)
    with os.fdopen(fd, "w" if DEMO else "a") as fh:
        fh.write("Hackathon users on %s. One-time passwords: they must be changed at first sign-in.\n" % CONN)
        for a in res["results"]:
            fh.write(f"{a['username']}\t{a.get('password') or '(unchanged)'}\t{'judge' if a.get('judge') else a.get('team')}{' (leader)' if a.get('leader') else ''}\n")

    print("briefs, profiles and mentors ...")
    for team, t in TEAMS.items():
        if t.get("brief"):
            run(f"UPDATE BANKING_HOL.LAB.HACK_TEAMS SET BRIEF_ID = {q(t['brief'])} WHERE TEAM_KEY = {q(key(team))}")
        for f, l, _ in t["members"]:
            if (f, l) not in PROFILES:
                continue
            sk, sp, rp = PROFILES[(f, l)]
            run(f"UPDATE BANKING_HOL.LAB.HACK_MEMBERS SET SKILLS = {q(sk)}, SUPERPOWER = {q(sp)}, ROLE_PREF = {q(rp)} WHERE USER_NAME = {q(user(f, l))}")
    if DEMO:
        for tkey, stmts in objects().items():
            for s in stmts:
                run(s)
    for team in TEAMS:
        run(f"CALL BANKING_HOL.LAB.CREATE_TEAM_MENTOR({q(key(team))})")
    if not DEMO:
        run("CALL BANKING_HOL.LAB.SYNC_JUDGE_ACCESS()")
        print(f"done: {len(TEAMS)} teams, {len(JUDGES)} judges. One-time passwords: {PASSWORDS}")
        return

    print("submissions, scores and lab progress ...")
    for team, (title, summary, by) in SUBMISSIONS.items():
        run(f"INSERT INTO BANKING_HOL.LAB.HACK_SUBMISSIONS (TEAM_KEY, TITLE, SUMMARY, DEMO_URL, SUBMITTED_BY) VALUES ({q(key(team))}, {q(title)}, {q(summary)}, {q('https://example.com/demo/' + key(team).lower())}, {q(by)})")
    for team, by_judge in SCORES.items():
        for (f, l), vals in by_judge.items():
            for crit, v in zip(CRITERIA, vals):
                c = COMMENTS.get((team, f"{f} {l}", crit))
                run(f"INSERT INTO BANKING_HOL.LAB.HACK_SCORES (TEAM_KEY, JUDGE, CRITERION, SCORE, COMMENT) VALUES ({q(key(team))}, {q(user(f, l))}, {q(crit)}, {v}, {q(c) if c else 'NULL'})")
    for team, t in TEAMS.items():
        checks = PROGRESS[team]
        for i, (f, l, _) in enumerate(t["members"]):
            take = checks[: max(2, len(checks) - i * 2)]
            vals = ", ".join(f"({q(user(f, l))}, {q(c)}, {q(MODULE_OF(c))}, TRUE, 'demo seed')" for c in take)
            run(f"INSERT INTO BANKING_HOL.LAB.LAB_PROGRESS (USER_NAME, CHECK_ID, MODULE_CODE, PASSED, DETAIL) VALUES {vals}")
    run("CALL BANKING_HOL.LAB.REFRESH_ALL_TEAM_OBJECTS()")
    run("CALL BANKING_HOL.LAB.SYNC_JUDGE_ACCESS()")
    lb = run("SELECT POSITION, TEAM_NAME, SCORE_OUT_OF_100 FROM BANKING_HOL.LAB.HACK_LEADERBOARD ORDER BY POSITION")
    print("done. Leaderboard (not released to teams):")
    for r in lb:
        print(f"  {r['POSITION']}  {r['TEAM_NAME']:<20} {r['SCORE_OUT_OF_100']}")
    print(f"one-time passwords: {PASSWORDS}")


if __name__ == "__main__":
    if not CONN:
        raise SystemExit(__doc__)
    if CONFIG:
        load_config(CONFIG)
    cleanup() if CLEANUP else seed()
