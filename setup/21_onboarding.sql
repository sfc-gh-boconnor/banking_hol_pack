-- =====================================================
-- BANKING HOL PACK - FACILITATOR SETUP
-- STEP 21: FACILITATOR ONBOARDING WIZARD
--
-- The Lab Companion's onboarding wizard (Facilitator > Set-up checklist) takes a facilitator from first sign-in
-- to "ready to welcome attendees". It keeps three things here so they can close the tab and come back:
--   LAB.ONBOARDING_STATE  one row per wizard step: done, skipped, or what went wrong
--   LAB.PROVISION_JOBS    one row per batch of attendees being created, so a closed tab or a failed batch is
--                         resumed rather than started again (ADD_ATTENDEES never makes a user twice)
--   LAB.FACILITATOR_LABS  the facilitator's own lab database, made by REGISTER_FACILITATOR
--
-- The facilitator's lab is deliberately NOT a row in LAB.ATTENDEES: deleting attendees drops their users, and a
-- standalone lab disables every attendee, so the facilitator's own user must never be on that list.
-- Passwords are never stored here.
--
-- Run as ACCOUNTADMIN after 20_people_and_slides.sql. Safe to re-run: nothing is dropped.
-- =====================================================

USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.ONBOARDING_STATE (
    STEP_ID    VARCHAR(40) NOT NULL,
    STATUS     VARCHAR(20) NOT NULL,      -- IN_PROGRESS, DONE, SKIPPED, ERROR
    DETAIL     VARIANT,
    UPDATED_BY VARCHAR(255),
    UPDATED_AT TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Facilitator onboarding wizard: what each step reached (never passwords or tokens)';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.PROVISION_JOBS (
    JOB_ID      VARCHAR(40) NOT NULL,
    BATCH_NO    NUMBER NOT NULL,
    USERNAMES   ARRAY,
    STATUS      VARCHAR(20) NOT NULL,     -- PENDING, RUNNING, DONE, FAILED
    MADE        NUMBER DEFAULT 0,
    ERROR       VARCHAR(500),
    CREATED_BY  VARCHAR(255),
    CREATED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    UPDATED_AT  TIMESTAMP_LTZ
) COMMENT = 'Facilitator onboarding wizard: attendee batches, so provisioning resumes after a closed tab or a failure';
-- TRUE: the batch waits for task PROVISION_RUNNER. Browser-run batches (FALSE) are never touched by it.
ALTER TABLE BANKING_HOL.LAB.PROVISION_JOBS ADD COLUMN IF NOT EXISTS BACKGROUND BOOLEAN;   -- NULL counts as FALSE (no DEFAULT: it fails once the column exists)

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.FACILITATOR_LABS (
    USER_NAME  VARCHAR(255) NOT NULL,
    LAB_DB     VARCHAR,
    LAB_ROLE   VARCHAR,
    CREATED_AT TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'The facilitator''s own lab database (not an attendee: never deleted or disabled with them)';

-- the procedure below (owned by HOL_LAB_OPS) records the lab
GRANT SELECT, INSERT, UPDATE ON TABLE BANKING_HOL.LAB.FACILITATOR_LABS TO ROLE HOL_LAB_OPS;

-- -----------------------------------------------------
-- LAB.REGISTER_FACILITATOR(USER_NAME): gives a facilitator their own lab database LAB_<USER> and role HOL_U_<USER>,
-- the same shape an attendee gets, so they can try every module as an attendee would. The Lab Companion passes the
-- signed-in user (App Runtime's caller header) after checking they hold HOL_ADMIN; the procedure checks that again
-- and refuses anyone without HOL_ADMIN. Their default role and namespace are left as they are.
-- Safe to re-run: everything is CREATE IF NOT EXISTS.
-- -----------------------------------------------------
USE ROLE HOL_LAB_OPS;

CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.REGISTER_FACILITATOR(USER_NAME VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Facilitator onboarding: the caller''s own lab database and role (like an attendee''s)'
EXECUTE AS OWNER
AS
$$
import re

SCHEMAS = ["ANALYTICS", "AGENTS", "APPS", "GOVERNANCE", "ML", "REALTIME", "SEARCH_LAB", "SPARK_LAB"]


def q(ident):
    return '"' + ident.replace('"', '""') + '"'


def key(user):
    k = re.sub(r"_+", "_", re.sub(r"[^A-Z0-9_]", "_", user.upper())).strip("_")[:120]
    return k or "USER"


def holds_admin(session, user):
    """HOL_ADMIN granted to the user, directly or through a role."""
    seen, todo = set(), [r["role"] for r in session.sql(f"SHOW GRANTS TO USER {q(user)}").collect()]
    while todo:
        role = str(todo.pop()).upper()
        if role == "HOL_ADMIN":
            return True
        if role in seen:
            continue
        seen.add(role)
        try:
            todo += [str(g["name"]) for g in session.sql(f"SHOW GRANTS TO ROLE {q(role)}").collect()
                     if g["granted_on"] == "ROLE" and g["privilege"] == "USAGE"]
        except Exception:
            pass
    return False


def run(session, user_name):
    user = str(user_name or "").upper()
    if not re.fullmatch(r"[A-Z0-9_.@$-]{1,255}", user):
        return {"error": "Not a user name"}
    try:
        if not holds_admin(session, user):
            return {"error": f"{user} isn't a facilitator (HOL_ADMIN)"}
    except Exception:
        return {"error": f"Couldn't check {user}'s roles"}
    k = key(user)
    db, role, restricted = f"LAB_{k}", f"HOL_U_{k}", f"HOL_R_{k}"
    attendee = session.sql("SELECT 1 FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ?", params=[user]).collect()
    if attendee:
        return {"error": f"{user} is on the attendee list, so it already has a lab. Facilitators register with their own user."}
    sql = lambda s: session.sql(s).collect()
    steps = []
    sql(f"CREATE ROLE IF NOT EXISTS {role} COMMENT = 'Banking HOL facilitator {user}: owns LAB_{k}'")
    sql(f"GRANT ROLE HOL_PARTICIPANT TO ROLE {role}")
    sql(f"GRANT ROLE {role} TO ROLE HOL_ADMIN")
    sql(f"GRANT ROLE {role} TO ROLE HOL_LAB_OPS")
    sql(f"CREATE DATABASE IF NOT EXISTS {db} COMMENT = 'Banking HOL: facilitator {user}''s lab work'")
    for s in SCHEMAS:
        sql(f"CREATE SCHEMA IF NOT EXISTS {db}.{s}")
    sql(f"GRANT OWNERSHIP ON DATABASE {db} TO ROLE {role} COPY CURRENT GRANTS")
    sql(f"GRANT OWNERSHIP ON ALL SCHEMAS IN DATABASE {db} TO ROLE {role} COPY CURRENT GRANTS")
    steps.append("lab database and role")
    sql(f"CREATE ROLE IF NOT EXISTS {restricted} COMMENT = 'Banking HOL facilitator {user}: restricted consumer of LAB_{k}'")
    sql(f"GRANT ROLE HOL_RESTRICTED TO ROLE {restricted}")
    sql(f"GRANT ROLE {restricted} TO ROLE {role}")
    sql(f"GRANT ROLE {restricted} TO ROLE HOL_ADMIN")
    sql(f"GRANT USAGE ON DATABASE {db} TO ROLE {restricted}")
    for s in SCHEMAS:
        sql(f"GRANT USAGE ON SCHEMA {db}.{s} TO ROLE {restricted}")
    steps.append("restricted test role")
    sql(f"GRANT ROLE {role} TO USER {q(user)}")
    warnings = []
    try:  # the first notebook pool's role, as the first attendees get
        sql(f"GRANT ROLE HOL_NB_1 TO ROLE {role}")
        steps.append("notebook compute")
    except Exception:
        warnings.append("No notebook pool role yet: notebooks use the shared pool")
    try:
        sql(f"CREATE DBT PROJECT IF NOT EXISTS {db}.ANALYTICS.BANKING_DBT FROM '@BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/dbt'"
            " COMMENT = 'Banking HOL dbt project (facilitator copy)'")
        sql(f"GRANT OWNERSHIP ON DBT PROJECT {db}.ANALYTICS.BANKING_DBT TO ROLE {role} COPY CURRENT GRANTS")
        steps.append("dbt project")
    except Exception:
        warnings.append("No dbt project yet (DE1/DE2): register again to retry")
    session.sql(
        "MERGE INTO BANKING_HOL.LAB.FACILITATOR_LABS t USING (SELECT ? AS U, ? AS D, ? AS R) s ON t.USER_NAME = s.U"
        " WHEN MATCHED THEN UPDATE SET LAB_DB = s.D, LAB_ROLE = s.R"
        " WHEN NOT MATCHED THEN INSERT (USER_NAME, LAB_DB, LAB_ROLE) VALUES (s.U, s.D, s.R)",
        params=[user, db, role]).collect()
    return {"username": user, "lab_db": db, "lab_role": role, "made": steps, "warnings": warnings}
$$;

GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.REGISTER_FACILITATOR(VARCHAR) TO ROLE HOL_ADMIN;

-- -----------------------------------------------------
-- Background attendee creation: the wizard records a job's batches in PROVISION_JOBS, then START_BACKGROUND_JOB
-- runs task PROVISION_RUNNER, which calls RUN_PROVISION_JOB until no batch is waiting. The facilitator can close
-- the tab: the wizard and Admin read progress from PROVISION_JOBS. Passwords are thrown away here (never stored):
-- cards come from the room password, or from the wizard's step 5 issuing fresh passwords for the new seats.
-- -----------------------------------------------------
USE ROLE ACCOUNTADMIN;
GRANT EXECUTE TASK ON ACCOUNT TO ROLE HOL_LAB_OPS;
GRANT CREATE TASK ON SCHEMA BANKING_HOL.LAB TO ROLE HOL_LAB_OPS;
USE ROLE HOL_ADMIN;
GRANT SELECT, UPDATE ON TABLE BANKING_HOL.LAB.PROVISION_JOBS TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE ON TABLE BANKING_HOL.LAB.ONBOARDING_STATE TO ROLE HOL_LAB_OPS;

USE ROLE HOL_LAB_OPS;

CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.RUN_PROVISION_JOB()
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Onboarding wizard: makes every waiting attendee batch in PROVISION_JOBS, four at a time (run by task PROVISION_RUNNER)'
EXECUTE AS OWNER
AS
$$
import json

JOBS = "BANKING_HOL.LAB.PROVISION_JOBS"
PARALLEL = 4


def waiting(session, retry):
    # PENDING, or RUNNING untouched for 15 minutes (a run that was cut off); one retry of FAILED at the end
    # only background batches: a facilitator's browser may be running other jobs' batches at the same time
    states = "('FAILED')" if retry else "('PENDING')"
    return [(r["JOB_ID"], int(r["BATCH_NO"]), json.loads(r["U"] or "[]")) for r in session.sql(
        f"SELECT JOB_ID, BATCH_NO, USERNAMES::VARCHAR AS U FROM {JOBS} WHERE BACKGROUND AND (STATUS IN {states}"
        f" OR (STATUS = 'RUNNING' AND COALESCE(UPDATED_AT, CREATED_AT) < DATEADD('minute', -15, CURRENT_TIMESTAMP())))"
        " ORDER BY CREATED_AT, BATCH_NO").collect()]


def mark(session, job, n, status, made, error):
    session.sql(f"UPDATE {JOBS} SET STATUS = ?, MADE = ?, ERROR = ?, UPDATED_AT = CURRENT_TIMESTAMP() WHERE JOB_ID = ? AND BATCH_NO = ?",
                params=[status, made, (error or "")[:500] or None, job, n]).collect()


def run_group(session, group):
    jobs = []
    for job, n, users in group:
        mark(session, job, n, "RUNNING", 0, None)
        rows = json.dumps([{"username": u, "first_name": "Spare", "last_name": "seat", "spare": True} for u in users])
        jobs.append((job, n, session.sql("CALL BANKING_HOL.LAB.ADD_ATTENDEES(?)", params=[rows]).collect_nowait()))
    made = 0
    for job, n, q in jobs:
        try:
            r = json.loads(q.result()[0][0])
            results = r.get("results") or []   # passwords in here are dropped with r
            bad = [x for x in results if x.get("status") in ("failed", "skipped")]
            ok = len(results) - len(bad)
            made += ok
            failed = not results or bool(bad)
            mark(session, job, n, "FAILED" if failed else "DONE", ok,
                 (bad[0].get("message") if bad else r.get("error") or "Nothing was made") if failed else None)
        except Exception as e:
            mark(session, job, n, "FAILED", 0, str(e))
    return made


def run(session):
    made, jobs = 0, set()
    for retry in (False, True):
        while True:
            todo = waiting(session, retry)
            if not todo:
                break
            for i in range(0, len(todo), PARALLEL):
                group = todo[i:i + PARALLEL]
                jobs |= {j for j, _, _ in group}
                made += run_group(session, group)
            if retry:
                break   # one more try for failures, no more
    if not jobs:
        return {"made": 0, "jobs": []}
    active = session.sql("SELECT COUNT(*) FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE'").collect()[0][0]
    try:
        session.sql("CALL BANKING_HOL.LAB.APPLY_CAPACITY(?)", params=[max(1, int(active))]).collect()
    except Exception:
        pass   # the wizard sizes compute again when it sees the job finish
    left = session.sql(f"SELECT COUNT_IF(STATUS <> 'DONE') FROM {JOBS} WHERE ARRAY_CONTAINS(JOB_ID::VARIANT, PARSE_JSON(?))",
                       params=[json.dumps(sorted(jobs))]).collect()[0][0]
    # the wizard's step, only when it records one of these jobs (a newer browser run keeps its own record)
    session.sql(
        "UPDATE BANKING_HOL.LAB.ONBOARDING_STATE SET STATUS = ?, UPDATED_BY = 'PROVISION_RUNNER', UPDATED_AT = CURRENT_TIMESTAMP()"
        " WHERE STEP_ID = 'attendees' AND ARRAY_CONTAINS(DETAIL:jobId, PARSE_JSON(?))",
        params=["ERROR" if left else "DONE", json.dumps(sorted(jobs))]).collect()
    return {"made": made, "jobs": sorted(jobs), "unfinished_batches": int(left)}
$$;

-- no schedule: START_BACKGROUND_JOB runs it. Four hours is far more than 500 seats need.
CREATE OR REPLACE TASK BANKING_HOL.LAB.PROVISION_RUNNER
    WAREHOUSE = BANKING_WH
    USER_TASK_TIMEOUT_MS = 14400000
    COMMENT = 'Onboarding wizard: makes waiting attendee batches in the background (LAB.RUN_PROVISION_JOB)'
AS
    CALL BANKING_HOL.LAB.RUN_PROVISION_JOB();

CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.START_BACKGROUND_JOB()
RETURNS VARIANT
LANGUAGE SQL
COMMENT = 'Onboarding wizard: start (or keep) the background attendee runner'
EXECUTE AS OWNER
AS
$$
BEGIN
    -- already running: it picks up the new batches before it stops
    LET running INTEGER := (SELECT COUNT(*) FROM TABLE(BANKING_HOL.INFORMATION_SCHEMA.TASK_HISTORY(
        TASK_NAME => 'PROVISION_RUNNER', SCHEDULED_TIME_RANGE_START => DATEADD('hour', -5, CURRENT_TIMESTAMP())))
        WHERE STATE IN ('EXECUTING', 'SCHEDULED'));
    IF (running > 0) THEN
        RETURN OBJECT_CONSTRUCT('started', FALSE, 'running', TRUE);
    END IF;
    EXECUTE TASK BANKING_HOL.LAB.PROVISION_RUNNER;
    RETURN OBJECT_CONSTRUCT('started', TRUE, 'running', TRUE);
END;
$$;

GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.START_BACKGROUND_JOB() TO ROLE HOL_ADMIN;
GRANT MONITOR ON TASK BANKING_HOL.LAB.PROVISION_RUNNER TO ROLE HOL_ADMIN;

USE ROLE HOL_ADMIN;
