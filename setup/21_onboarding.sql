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

USE ROLE HOL_ADMIN;
