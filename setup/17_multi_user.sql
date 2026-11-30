-- =====================================================
-- BANKING HOL PACK - FACILITATOR SETUP
-- STEP 17: MULTI-USER LAB MODE
--
-- One account can run the lab two ways. The facilitator picks one in the Lab Companion the first time
-- they sign in (and can switch later from Facilitator > Admin):
--   * Standalone: one attendee per account (DataOps events, a trial). Everyone builds in BANKING_HOL
--     as HOL_PARTICIPANT. Nothing here changes that.
--   * Multi-user: the facilitator uploads a list of attendees. LAB.ADD_ATTENDEES creates each one a
--     user with a one-time password, a role HOL_U_<USER> (which holds HOL_PARTICIPANT) and a database
--     LAB_<USER> with the lab's build schemas, so attendees can't overwrite each other's work. The Lab
--     Companion rewrites the steps, checks and Fast-forward scripts for that database.
--
-- The helper console (presence, messages, raise-hand) uses the tables below in both modes.
--
-- Who can do what:
--   HOL_LAB_OPS : owns the procedures that create users and resize compute. Held by ACCOUNTADMIN only,
--                 so nobody can create users or grant roles directly; they can only call the procedures.
--   HOL_ADMIN   : the facilitator. Calls the procedures (through the Lab Companion), sees every
--                 attendee's database (it holds each HOL_U_ role).
--   HOL_HELPER  : helpers. The console and messaging, nothing else.
--
-- Run as ACCOUNTADMIN after 11b_catchup_runner.sql. Safe to re-run.
-- =====================================================

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE BANKING_WH;

CREATE ROLE IF NOT EXISTS HOL_LAB_OPS COMMENT = 'Banking HOL: owns the multi-user procedures (create attendees, resize compute). Held by ACCOUNTADMIN only';
CREATE ROLE IF NOT EXISTS HOL_HELPER  COMMENT = 'Banking HOL: lab helpers - the Lab Companion helper console and messages';
GRANT ROLE HOL_LAB_OPS TO ROLE ACCOUNTADMIN;
GRANT ROLE HOL_HELPER  TO ROLE HOL_ADMIN;

-- what the procedures do on the facilitator's behalf
GRANT CREATE USER, CREATE ROLE, CREATE DATABASE, MANAGE GRANTS ON ACCOUNT TO ROLE HOL_LAB_OPS;
GRANT MANAGE CALLER GRANTS ON ACCOUNT TO ROLE HOL_LAB_OPS;   -- APP1 apps in each attendee's database
GRANT USAGE, MODIFY ON WAREHOUSE BANKING_WH TO ROLE HOL_LAB_OPS;
GRANT USAGE ON DATABASE BANKING_HOL TO ROLE HOL_LAB_OPS;
GRANT USAGE, CREATE PROCEDURE ON SCHEMA BANKING_HOL.LAB TO ROLE HOL_LAB_OPS;
GRANT USAGE ON DATABASE SNOWFLAKE_INTELLIGENCE TO ROLE HOL_LAB_OPS;
GRANT USAGE ON SCHEMA SNOWFLAKE_INTELLIGENCE.AGENTS TO ROLE HOL_LAB_OPS;
-- each attendee's own copy of the dbt project (DE1) comes from the lab repo
GRANT USAGE ON DATABASE BANKING_HOL_SETUP TO ROLE HOL_LAB_OPS;
GRANT USAGE ON SCHEMA BANKING_HOL_SETUP.PUBLIC TO ROLE HOL_LAB_OPS;
GRANT READ ON GIT REPOSITORY BANKING_HOL_SETUP.PUBLIC.HOL_REPO TO ROLE HOL_LAB_OPS;
-- compute pools: only the ones this account has (NOTEBOOK_POOL comes from the event platform)
EXECUTE IMMEDIATE $$
DECLARE
    pools ARRAY DEFAULT ARRAY_CONSTRUCT('NOTEBOOK_POOL', 'DS_TRAINING_POOL', 'HOL_COMPUTE_POOL_CPU');
BEGIN
    FOR i IN 0 TO ARRAY_SIZE(:pools) - 1 DO
        BEGIN
            EXECUTE IMMEDIATE 'GRANT MODIFY, MONITOR ON COMPUTE POOL ' || :pools[i]::VARCHAR || ' TO ROLE HOL_LAB_OPS';
        EXCEPTION
            WHEN OTHER THEN NULL;   -- pool not in this account
        END;
    END FOR;
    RETURN 'pool grants done';
END;
$$;

-- Cortex Code automations live in each attendee's USER$ database: let the app see them (GOV2 check)
GRANT INHERITED CALLER USAGE ON ALL DATABASES IN ACCOUNT TO ROLE HOL_ADMIN;
GRANT INHERITED CALLER USAGE ON ALL SCHEMAS IN ACCOUNT TO ROLE HOL_ADMIN;
GRANT INHERITED CALLER MONITOR ON ALL TASKS IN ACCOUNT TO ROLE HOL_ADMIN;

USE ROLE HOL_ADMIN;

-- -----------------------------------------------------
-- Tables
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.ATTENDEES (
    USER_NAME   VARCHAR NOT NULL,
    FIRST_NAME  VARCHAR,
    LAST_NAME   VARCHAR,
    EMAIL       VARCHAR,
    TEAM        VARCHAR,
    LAB_DB      VARCHAR,        -- LAB_<USER>
    LAB_ROLE    VARCHAR,        -- HOL_U_<USER>
    STATUS      VARCHAR,        -- ACTIVE, DISABLED
    IS_HELPER   BOOLEAN DEFAULT FALSE,
    IS_SPARE    BOOLEAN DEFAULT FALSE, -- a walk-in seat nobody has claimed yet (LAB.CLAIM_SPARE)
    CREATED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    CREATED_BY  VARCHAR,
    UPDATED_AT  TIMESTAMP_LTZ
) COMMENT = 'Multi-user lab: the attendees the facilitator added (never their passwords)';
-- accounts set up before spare seats (ADD COLUMN IF NOT EXISTS errors once the column is there)
EXECUTE IMMEDIATE $$
BEGIN
    ALTER TABLE BANKING_HOL.LAB.ATTENDEES ADD COLUMN IS_SPARE BOOLEAN DEFAULT FALSE;
EXCEPTION
    WHEN OTHER THEN RETURN 'IS_SPARE already there';
END;
$$;

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.PRESENCE (
    USER_NAME   VARCHAR NOT NULL,
    PATH        VARCHAR,
    MODULE_CODE VARCHAR,
    STEP_INDEX  INTEGER,
    STEP_TITLE  VARCHAR,
    LAST_ACTIVE TIMESTAMP_LTZ,
    STEP_SINCE  TIMESTAMP_LTZ   -- when they reached this step, for "stuck" in the helper console
) COMMENT = 'Where each attendee is in the Lab Companion right now (one row per user, updated as they move)';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.MESSAGES (
    MESSAGE_ID  VARCHAR DEFAULT UUID_STRING(),
    FROM_USER   VARCHAR,
    TO_USER     VARCHAR,        -- NULL = everyone
    BODY        VARCHAR,
    SENT_AT     TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Messages from facilitators and helpers to attendees (TO_USER NULL = everyone), and attendee replies';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.MESSAGE_READS (
    MESSAGE_ID  VARCHAR,
    USER_NAME   VARCHAR,
    READ_AT     TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Which messages each attendee has seen';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HELP_REQUESTS (
    REQUEST_ID  VARCHAR DEFAULT UUID_STRING(),
    USER_NAME   VARCHAR,
    MODULE_CODE VARCHAR,
    STEP_INDEX  INTEGER,
    NOTE        VARCHAR,
    STATUS      VARCHAR DEFAULT 'OPEN',   -- OPEN, CLAIMED, RESOLVED
    CLAIMED_BY  VARCHAR,
    CREATED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    CLAIMED_AT  TIMESTAMP_LTZ,
    RESOLVED_AT TIMESTAMP_LTZ
) COMMENT = 'Raise hand: attendees asking a helper for help, and who picked it up';

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.ATTENDEES TO ROLE HOL_LAB_OPS;
GRANT SELECT, UPDATE ON TABLE BANKING_HOL.LAB.SETUP_CONFIG TO ROLE HOL_LAB_OPS;
GRANT INSERT, DELETE ON TABLE BANKING_HOL.LAB.SETUP_CONFIG TO ROLE HOL_LAB_OPS;
-- RESET_ATTENDEE clears one attendee's rows (a DELETE with a WHERE needs SELECT too)
GRANT SELECT, DELETE ON TABLE BANKING_HOL.LAB.LAB_PROGRESS TO ROLE HOL_LAB_OPS;
GRANT SELECT, DELETE ON TABLE BANKING_HOL.LAB.CATCHUP_LOG TO ROLE HOL_LAB_OPS;
GRANT SELECT, DELETE ON TABLE BANKING_HOL.LAB.CATCHUP_OBJECTS TO ROLE HOL_LAB_OPS;
GRANT SELECT, DELETE ON TABLE BANKING_HOL.LAB.PRESENCE TO ROLE HOL_LAB_OPS;
GRANT SELECT, DELETE ON TABLE BANKING_HOL.LAB.HELP_REQUESTS TO ROLE HOL_LAB_OPS;

USE ROLE HOL_LAB_OPS;

-- -----------------------------------------------------
-- LAB.ADD_ATTENDEES(ROWS_JSON): create attendees from the facilitator's list
--   [{"first_name": "Ada", "last_name": "Lovelace", "email": "ada@example.com", "team": "Blue", "username": "ALOVELACE", "helper": false}]
-- helper = true also grants HOL_HELPER (the helper console and messages).
-- spare = true makes a walk-in seat: no name yet, the attendee gives it at first sign-in.
-- username is optional (the email's local part otherwise). Returns, per row, the user name, its
-- one-time password (only here: never stored or logged), the lab database and what happened.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.ADD_ATTENDEES(ROWS_JSON VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: create attendee users (one-time password), their role HOL_U_<USER> and database LAB_<USER>'
EXECUTE AS OWNER
AS
$$
import json, re, secrets, string

SCHEMAS = ["ANALYTICS", "AGENTS", "APPS", "GOVERNANCE", "ML", "REALTIME", "SEARCH_LAB", "SPARK_LAB"]
USER_RE = re.compile(r"^[A-Za-z0-9_.@-]{1,120}$")
EMAIL_RE = re.compile(r"^[^@\s'\"\\]+@[^@\s'\"\\]+\.[^@\s'\"\\]+$")


def q(ident):
    return '"' + ident.replace('"', '""') + '"'


def lit(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "\\'") + "'"


def key(user):
    k = re.sub(r"_+", "_", re.sub(r"[^A-Z0-9_]", "_", user.upper())).strip("_")[:120]
    return k or "USER"


def password():
    # Snowflake's default policy: 14+ characters with an upper, a lower and a digit
    alphabet = string.ascii_letters + string.digits
    while True:
        p = "".join(secrets.choice(alphabet) for _ in range(18))
        if any(c.isupper() for c in p) and any(c.islower() for c in p) and any(c.isdigit() for c in p):
            return p


def exists(session, sql):
    return len(session.sql(sql).collect()) > 0


def ensure_dbt(session, db, role):
    # DE1's dbt project, the attendee's own: the shared one runs as HOL_PARTICIPANT, which can't build into LAB_<USER>
    session.sql(f"CREATE DBT PROJECT IF NOT EXISTS {db}.ANALYTICS.BANKING_DBT FROM '@BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/dbt'"
                " COMMENT = 'Banking HOL dbt project (this attendee''s copy)'").collect()
    session.sql(f"GRANT OWNERSHIP ON DBT PROJECT {db}.ANALYTICS.BANKING_DBT TO ROLE {role} COPY CURRENT GRANTS").collect()


def grant_restricted(session, db, restricted):
    session.sql(f"GRANT USAGE ON DATABASE {db} TO ROLE {restricted}").collect()
    for s in SCHEMAS:
        session.sql(f"GRANT USAGE ON SCHEMA {db}.{s} TO ROLE {restricted}").collect()


def ensure_lab(session, user, k):
    db, role = f"LAB_{k}", f"HOL_U_{k}"
    run = lambda s: session.sql(s).collect()
    run(f"CREATE ROLE IF NOT EXISTS {role} COMMENT = 'Banking HOL attendee {user}: owns LAB_{k}'")
    run(f"GRANT ROLE HOL_PARTICIPANT TO ROLE {role}")
    run(f"GRANT ROLE {role} TO ROLE HOL_ADMIN")       # the Lab Companion's checks and Fast-forward
    run(f"GRANT ROLE {role} TO ROLE HOL_LAB_OPS")     # RESET_ATTENDEE can drop what they built
    run(f"CREATE DATABASE IF NOT EXISTS {db} COMMENT = 'Banking HOL: {user}''s lab work'")
    for s in SCHEMAS:
        run(f"CREATE SCHEMA IF NOT EXISTS {db}.{s}")
    run(f"GRANT OWNERSHIP ON DATABASE {db} TO ROLE {role} COPY CURRENT GRANTS")
    run(f"GRANT OWNERSHIP ON ALL SCHEMAS IN DATABASE {db} TO ROLE {role} COPY CURRENT GRANTS")
    # the attendee's own restricted consumer (GOV1, GOV5, APP0): HOL_RESTRICTED's shared grants plus their own
    # database only, so testing a masking policy never shows them anyone else's data
    restricted = f"HOL_R_{k}"
    run(f"CREATE ROLE IF NOT EXISTS {restricted} COMMENT = 'Banking HOL attendee {user}: restricted consumer of LAB_{k}'")
    run(f"GRANT ROLE HOL_RESTRICTED TO ROLE {restricted}")
    run(f"GRANT ROLE {restricted} TO ROLE {role}")
    run(f"GRANT ROLE {restricted} TO ROLE HOL_ADMIN")
    grant_restricted(session, db, restricted)
    try:
        ensure_dbt(session, db, role)
    except Exception:
        pass  # no lab repo or dbt projects in this account: only DE1/DE2 need it
    # APP1: the attendee's app (owned by their role) reads its own APPS schema with caller's rights
    for g in (f"CALLER USAGE ON DATABASE {db}", f"CALLER USAGE ON SCHEMA {db}.APPS",
              f"INHERITED CALLER SELECT ON ALL TABLES IN SCHEMA {db}.APPS",
              f"INHERITED CALLER SELECT ON ALL VIEWS IN SCHEMA {db}.APPS",
              f"INHERITED CALLER SELECT ON ALL SEMANTIC VIEWS IN SCHEMA {db}.APPS"):
        try:
            run(f"GRANT {g} TO ROLE {role}")
        except Exception:
            pass  # caller grants not available in this edition: only APP1 needs them
    return db, role


def run(session, rows_json):
    rows = json.loads(rows_json or "[]")
    if not isinstance(rows, list) or not rows:
        return {"error": "No attendees in the list"}
    if len(rows) > 500:
        return {"error": "At most 500 attendees at a time"}
    me = session.sql("SELECT CURRENT_USER()").collect()[0][0]
    out = []
    for r in rows:
        r = {str(k).strip().lower(): ("" if v is None else str(v).strip()) for k, v in (r or {}).items()}
        helper = r.get("helper", "").lower() in ("true", "yes", "y", "1", "helper")
        spare = r.get("spare", "").lower() in ("true", "yes", "y", "1") and not helper
        email = r.get("email", "")
        user = r.get("username") or (email.split("@")[0] if email else "")
        res = {"username": user, "email": email, "first_name": r.get("first_name", ""), "team": r.get("team", "")}
        if not USER_RE.match(user or ""):
            out.append({**res, "status": "skipped", "message": "Needs a user name or email (letters, digits, _ . @ -)"})
            continue
        if email and not EMAIL_RE.match(email):
            out.append({**res, "status": "skipped", "message": "Email address doesn't look right"})
            continue
        try:
            # one spelling everywhere: an unquoted Snowflake name is upper case, and LAB.ATTENDEES,
            # MANAGE_ATTENDEE and the sign-in all use it (a quoted "ada.lovelace" is a different user)
            user = user.upper()
            k = key(user)
            pw = None
            found = session.sql(f"SHOW USERS LIKE {lit(user)}").collect()
            if found:
                if found[0]["name"] != user:   # made by an earlier version in lower case
                    session.sql(f"ALTER USER {q(found[0]['name'])} RENAME TO {q(user)}").collect()
                status, message = "existing", "User already existed: given a lab database; password unchanged"
            else:
                pw = password()
                session.sql(
                    f"CREATE USER {q(user)} LOGIN_NAME = {lit(user)} PASSWORD = {lit(pw)} MUST_CHANGE_PASSWORD = TRUE"
                    f" FIRST_NAME = {lit(r.get('first_name', ''))} LAST_NAME = {lit(r.get('last_name', ''))}"
                    + (f" EMAIL = {lit(email)}" if email else "")
                    + f" DEFAULT_WAREHOUSE = BANKING_WH DEFAULT_ROLE = HOL_U_{k} DEFAULT_NAMESPACE = LAB_{k}"
                    f" DEFAULT_SECONDARY_ROLES = () COMMENT = 'Banking HOL attendee (multi-user lab)'"
                ).collect()
                status, message = "created", "Created"
            db, role = ensure_lab(session, user, k)
            session.sql(f"GRANT ROLE {role} TO USER {q(user)}").collect()
            if helper:
                session.sql(f"GRANT ROLE HOL_HELPER TO USER {q(user)}").collect()
            if status == "existing":
                session.sql(f"ALTER USER {q(user)} SET DEFAULT_ROLE = {role} DEFAULT_NAMESPACE = {db}").collect()
            # an attendee already in the list keeps what they or the facilitator set (a claimed seat's name, their
            # status, whether the seat is still spare): adding them again only fills blanks and can add helper
            session.sql(
                "MERGE INTO BANKING_HOL.LAB.ATTENDEES t USING (SELECT ? AS USER_NAME, ? AS FIRST_NAME, ? AS LAST_NAME, ? AS EMAIL, ? AS TEAM,"
                " ? AS LAB_DB, ? AS LAB_ROLE, ?::BOOLEAN AS IS_HELPER, ?::BOOLEAN AS IS_SPARE, ? AS CREATED_BY) s ON t.USER_NAME = s.USER_NAME"
                " WHEN MATCHED THEN UPDATE SET FIRST_NAME = COALESCE(NULLIF(t.FIRST_NAME, ''), s.FIRST_NAME),"
                " LAST_NAME = COALESCE(NULLIF(t.LAST_NAME, ''), s.LAST_NAME), EMAIL = COALESCE(NULLIF(t.EMAIL, ''), s.EMAIL),"
                " TEAM = COALESCE(NULLIF(t.TEAM, ''), s.TEAM), LAB_DB = s.LAB_DB, LAB_ROLE = s.LAB_ROLE,"
                " IS_HELPER = t.IS_HELPER OR s.IS_HELPER, UPDATED_AT = CURRENT_TIMESTAMP()"
                " WHEN NOT MATCHED THEN INSERT (USER_NAME, FIRST_NAME, LAST_NAME, EMAIL, TEAM, LAB_DB, LAB_ROLE, STATUS, IS_HELPER, IS_SPARE, CREATED_BY, UPDATED_AT)"
                " VALUES (s.USER_NAME, s.FIRST_NAME, s.LAST_NAME, s.EMAIL, s.TEAM, s.LAB_DB, s.LAB_ROLE, 'ACTIVE', s.IS_HELPER, s.IS_SPARE, s.CREATED_BY, CURRENT_TIMESTAMP())",
                params=[user.upper(), r.get("first_name", ""), r.get("last_name", ""), email, r.get("team", ""), db, role, helper, spare, me],
            ).collect()
            out.append({**res, "username": user.upper(), "password": pw, "lab_db": db, "helper": helper, "status": status, "message": message})
        except Exception as e:
            out.append({**res, "status": "failed", "message": str(e)[:300]})
    return {"results": out}
$$;

-- -----------------------------------------------------
-- LAB.MANAGE_ATTENDEE(USER, ACTION): RESET_PASSWORD (returns a new one-time password), DISABLE, ENABLE,
-- HELPER_ON, HELPER_OFF. Only users in LAB.ATTENDEES: never the facilitator or another account user.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.MANAGE_ATTENDEE(USER_NAME VARCHAR, ACTION VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: reset an attendee password, disable/enable them, or make them a helper'
EXECUTE AS OWNER
AS
$$
import secrets, string


def q(ident):
    return '"' + ident.replace('"', '""') + '"'


def lit(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "\\'") + "'"


def password():
    alphabet = string.ascii_letters + string.digits
    while True:
        p = "".join(secrets.choice(alphabet) for _ in range(18))
        if any(c.isupper() for c in p) and any(c.islower() for c in p) and any(c.isdigit() for c in p):
            return p


def run(session, user_name, action):
    user = (user_name or "").upper()
    action = (action or "").upper()
    row = session.sql("SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ?", params=[user]).collect()
    if not row:
        return {"error": f"{user} is not a lab attendee"}
    sql = lambda s: session.sql(s).collect()
    if action == "RESET_PASSWORD":
        pw = password()
        sql(f"ALTER USER {q(user)} SET PASSWORD = {lit(pw)} MUST_CHANGE_PASSWORD = TRUE DISABLED = FALSE")
        return {"username": user, "password": pw}
    if action in ("DISABLE", "ENABLE"):
        sql(f"ALTER USER {q(user)} SET DISABLED = {'TRUE' if action == 'DISABLE' else 'FALSE'}")
        session.sql("UPDATE BANKING_HOL.LAB.ATTENDEES SET STATUS = ?, UPDATED_AT = CURRENT_TIMESTAMP() WHERE USER_NAME = ?",
                    params=["DISABLED" if action == "DISABLE" else "ACTIVE", user]).collect()
        return {"username": user, "status": "DISABLED" if action == "DISABLE" else "ACTIVE"}
    if action in ("HELPER_ON", "HELPER_OFF"):
        sql(f"{'GRANT' if action == 'HELPER_ON' else 'REVOKE'} ROLE HOL_HELPER {'TO' if action == 'HELPER_ON' else 'FROM'} USER {q(user)}")
        session.sql("UPDATE BANKING_HOL.LAB.ATTENDEES SET IS_HELPER = ?, UPDATED_AT = CURRENT_TIMESTAMP() WHERE USER_NAME = ?",
                    params=[action == "HELPER_ON", user]).collect()
        return {"username": user, "helper": action == "HELPER_ON"}
    return {"error": f"Unknown action {action}"}
$$;

-- -----------------------------------------------------
-- LAB.RESET_ATTENDEE(USER, DRY_RUN): start one attendee again (or '*' for every attendee). Drops their
-- lab database (and recreates it empty), their CoWork agents, progress, Fast-forward history and
-- presence. Their user, password and USER$ personal database stay.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.RESET_ATTENDEE(USER_NAME VARCHAR, DRY_RUN BOOLEAN DEFAULT TRUE)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: drop and recreate an attendee''s lab database, agents and progress (DRY_RUN lists it)'
EXECUTE AS OWNER
AS
$$
SCHEMAS = ["ANALYTICS", "AGENTS", "APPS", "GOVERNANCE", "ML", "REALTIME", "SEARCH_LAB", "SPARK_LAB"]


def run(session, user_name, dry_run):
    who = (user_name or "").upper()
    if who == "*":
        rows = session.sql("SELECT USER_NAME, LAB_DB, LAB_ROLE FROM BANKING_HOL.LAB.ATTENDEES").collect()
    else:
        rows = session.sql("SELECT USER_NAME, LAB_DB, LAB_ROLE FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ?", params=[who]).collect()
    if not rows:
        return {"error": f"{who} is not a lab attendee"}
    done = []
    for r in rows:
        user, db, role = r["USER_NAME"], r["LAB_DB"], r["LAB_ROLE"]
        todo = []
        # app services (APP1) use the compute pool: drop them first so the database drop doesn't wait
        try:
            for a in session.sql(f"SHOW APPLICATION SERVICES IN SCHEMA {db}.APPS").collect():
                todo.append(f'DROP APPLICATION SERVICE IF EXISTS {db}.APPS."{a["name"]}"')
        except Exception:
            pass
        try:
            for a in session.sql("SHOW AGENTS IN SCHEMA SNOWFLAKE_INTELLIGENCE.AGENTS").collect():
                if a["owner"] == role:
                    todo.append(f'DROP AGENT IF EXISTS SNOWFLAKE_INTELLIGENCE.AGENTS."{a["name"]}"')
        except Exception:
            pass
        todo.append(f"DROP DATABASE IF EXISTS {db}")
        todo.append(f"CREATE DATABASE {db}")
        todo += [f"CREATE SCHEMA IF NOT EXISTS {db}.{s}" for s in SCHEMAS]
        todo.append(f"GRANT OWNERSHIP ON DATABASE {db} TO ROLE {role} COPY CURRENT GRANTS")
        todo.append(f"GRANT OWNERSHIP ON ALL SCHEMAS IN DATABASE {db} TO ROLE {role} COPY CURRENT GRANTS")
        restricted = "HOL_R_" + db[len("LAB_"):]
        todo.append(f"GRANT USAGE ON DATABASE {db} TO ROLE {restricted}")
        todo += [f"GRANT USAGE ON SCHEMA {db}.{s} TO ROLE {restricted}" for s in SCHEMAS]
        todo.append(f"CREATE DBT PROJECT IF NOT EXISTS {db}.ANALYTICS.BANKING_DBT FROM '@BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/dbt'")
        todo.append(f"GRANT OWNERSHIP ON DBT PROJECT {db}.ANALYTICS.BANKING_DBT TO ROLE {role} COPY CURRENT GRANTS")
        if not dry_run:
            for s in todo:
                session.sql(s).collect()
            for t in ("LAB_PROGRESS", "CATCHUP_LOG", "CATCHUP_OBJECTS", "PRESENCE", "HELP_REQUESTS"):
                session.sql(f"DELETE FROM BANKING_HOL.LAB.{t} WHERE USER_NAME = ?", params=[user]).collect()
        done.append({"username": user, "lab_db": db, "steps": todo})
    return {"dry_run": dry_run, "attendees": done}
$$;

-- -----------------------------------------------------
-- LAB.APPLY_CAPACITY(ATTENDEES): size the shared compute for the number of attendees (1 = standalone
-- defaults). A starting point, tune after the load test (setup/tools/multi_user_load_test.mjs):
--   BANKING_WH       multi-cluster, max ceil(n/10) clusters (cap 5; Standard edition stays single)
--   NOTEBOOK_POOL    max ceil(n/3) nodes (XS: the clips show CPU_X64_XS, so the family stays)
--   DS_TRAINING_POOL max ceil(n/8) nodes
--   HOL_COMPUTE_POOL_CPU (APP1 apps) max(10, ceil(n/2)) nodes
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.APPLY_CAPACITY(ATTENDEES INTEGER)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: size BANKING_WH and the compute pools for the number of attendees'
EXECUTE AS OWNER
AS
$$
import math


def run(session, attendees):
    n = max(1, int(attendees or 1))
    plan = [
        ("BANKING_WH clusters", f"ALTER WAREHOUSE BANKING_WH SET MIN_CLUSTER_COUNT = 1 MAX_CLUSTER_COUNT = {min(5, max(1, math.ceil(n / 10)))} SCALING_POLICY = 'STANDARD'"),
        # every Workspace notebook session takes a whole node: one per attendee, plus the facilitator and a helper
        ("NOTEBOOK_POOL nodes", f"ALTER COMPUTE POOL NOTEBOOK_POOL SET MAX_NODES = {n + 2}"),
        ("DS_TRAINING_POOL nodes", f"ALTER COMPUTE POOL DS_TRAINING_POOL SET MAX_NODES = {max(1, math.ceil(n / 8))}"),
        ("HOL_COMPUTE_POOL_CPU nodes", f"ALTER COMPUTE POOL HOL_COMPUTE_POOL_CPU SET MAX_NODES = {max(10, math.ceil(n / 2))}"),
    ]
    out = []
    for label, sql in plan:
        try:
            session.sql(sql).collect()
            out.append({"item": label, "ok": True, "sql": sql})
        except Exception as e:
            out.append({"item": label, "ok": False, "sql": sql, "error": str(e)[:200]})
    session.sql("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CAPACITY_ATTENDEES'").collect()
    session.sql("INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('CAPACITY_ATTENDEES', ?)", params=[str(n)]).collect()
    return {"attendees": n, "changes": out}
$$;

-- -----------------------------------------------------
-- LAB.REMOVE_ATTENDEE(USER): delete an attendee for good (or '*' for every one): their user, role,
-- lab database, CoWork agents, Fast-forward task copy and every row about them. Can't be undone.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.REMOVE_ATTENDEE(USER_NAME VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: delete attendees, their databases, roles, agents and progress (cannot be undone)'
EXECUTE AS OWNER
AS
$$
def q(ident):
    return '"' + ident.replace('"', '""') + '"'


def run(session, user_name):
    who = (user_name or "").upper()
    if who == "*":
        rows = session.sql("SELECT USER_NAME, LAB_DB, LAB_ROLE FROM BANKING_HOL.LAB.ATTENDEES").collect()
    else:
        rows = session.sql("SELECT USER_NAME, LAB_DB, LAB_ROLE FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ?", params=[who]).collect()
    if not rows:
        return {"error": f"{who} is not a lab attendee"}
    try:
        agents = session.sql("SHOW AGENTS IN SCHEMA SNOWFLAKE_INTELLIGENCE.AGENTS").collect()
    except Exception:
        agents = []
    removed = []
    for r in rows:
        user, db, role = r["USER_NAME"], r["LAB_DB"], r["LAB_ROLE"]
        steps = [f'DROP AGENT IF EXISTS SNOWFLAKE_INTELLIGENCE.AGENTS."{a["name"]}"' for a in agents if a["owner"] == role]
        steps += [f"DROP DATABASE IF EXISTS {db}", f"DROP USER IF EXISTS {q(user)}", f"DROP ROLE IF EXISTS {role}",
                  "DROP ROLE IF EXISTS HOL_R_" + db[len("LAB_"):]]
        for s in steps:
            try:
                session.sql(s).collect()
            except Exception:
                pass  # already gone
        for t in ("LAB_PROGRESS", "CATCHUP_LOG", "CATCHUP_OBJECTS", "PRESENCE", "HELP_REQUESTS", "ATTENDEES"):
            session.sql(f"DELETE FROM BANKING_HOL.LAB.{t} WHERE USER_NAME = ?", params=[user]).collect()
        removed.append(user)
    return {"removed": removed}
$$;

-- the facilitator calls these (through the Lab Companion, which runs as HOL_ADMIN)
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.REMOVE_ATTENDEE(VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.ADD_ATTENDEES(VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.MANAGE_ATTENDEE(VARCHAR, VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.RESET_ATTENDEE(VARCHAR, BOOLEAN) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.APPLY_CAPACITY(INTEGER) TO ROLE HOL_ADMIN;

-- =====================================================
-- Spare seats for walk-ins
--
-- Before the event the facilitator makes a few spare seats (WALKIN_01, WALKIN_02, ...) in Facilitator >
-- Admin and prints one card per seat: a QR code to the Lab Companion, the user name and a one-time
-- password. A walk-in takes a card, signs in (enrolling their own MFA, which Snowflake requires for every
-- password sign-in, so one shared login can't work), and the Lab Companion asks their name and email
-- before anything else. LAB.CLAIM_SPARE records them. A spare seat is an ordinary attendee: same role,
-- database and limits.
-- =====================================================
USE ROLE HOL_LAB_OPS;

-- LAB.CLAIM_SPARE(USER, FIRST, LAST, EMAIL, TEAM): name an unclaimed spare seat. The Lab Companion passes
-- the signed-in user (from the platform's identity header), so a seat can only claim itself.
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.CLAIM_SPARE(USER_NAME VARCHAR, FIRST_NAME VARCHAR, LAST_NAME VARCHAR, EMAIL VARCHAR, TEAM VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: a walk-in names the spare seat they signed in with'
EXECUTE AS OWNER
AS
$$
import re

EMAIL_RE = re.compile(r"^[^@\s'\"\\]+@[^@\s'\"\\]+\.[^@\s'\"\\]+$")


def lit(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "\\'") + "'"


def run(session, user, first, last, email, team):
    user = (user or "").upper()
    first, last, email, team = [(v or "").strip()[:100] for v in (first, last, email, team)]
    if not first or not EMAIL_RE.match(email):
        return {"error": "Enter your first name and a work email address"}
    rows = session.sql(
        "SELECT 1 FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ? AND IS_SPARE AND STATUS = 'ACTIVE'", params=[user]
    ).collect()
    if not rows:
        return {"error": "This sign-in isn't an unclaimed spare seat"}
    session.sql(
        "UPDATE BANKING_HOL.LAB.ATTENDEES SET FIRST_NAME = ?, LAST_NAME = ?, EMAIL = ?, TEAM = ?, IS_SPARE = FALSE,"
        " UPDATED_AT = CURRENT_TIMESTAMP() WHERE USER_NAME = ?",
        params=[first, last, email, team, user],
    ).collect()
    session.sql(
        f'ALTER USER "{user}" SET FIRST_NAME = {lit(first)} LAST_NAME = {lit(last)} EMAIL = {lit(email)}'
    ).collect()
    return {"username": user, "claimed": True}
$$;

GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.CLAIM_SPARE(VARCHAR, VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO ROLE HOL_ADMIN;

USE ROLE HOL_ADMIN;
