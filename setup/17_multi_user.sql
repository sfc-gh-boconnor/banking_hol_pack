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
GRANT CREATE COMPUTE POOL ON ACCOUNT TO ROLE HOL_LAB_OPS;    -- a notebook pool per 100 attendees (NOTEBOOK_POOL_2, ...)
GRANT USAGE, MODIFY ON WAREHOUSE BANKING_WH TO ROLE HOL_LAB_OPS;
GRANT USAGE ON DATABASE BANKING_HOL TO ROLE HOL_LAB_OPS;
GRANT USAGE, CREATE PROCEDURE ON SCHEMA BANKING_HOL.LAB TO ROLE HOL_LAB_OPS;
GRANT CREATE TABLE ON SCHEMA BANKING_HOL.LAB TO ROLE HOL_LAB_OPS;   -- LAB.ROOM_PASSWORD, readable by its procedures only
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
            EXECUTE IMMEDIATE 'GRANT MODIFY, MONITOR, OPERATE ON COMPUTE POOL ' || :pools[i]::VARCHAR || ' TO ROLE HOL_LAB_OPS';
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

-- APPLY_CAPACITY sets the Lab Companion's instance count (more instances for a big room). If this grant
-- isn't possible on an application service, the Lab Companion makes the change itself (lib/capacity.ts).
EXECUTE IMMEDIATE $$
BEGIN
    GRANT MODIFY, OPERATE, MONITOR ON APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION TO ROLE HOL_LAB_OPS;
    RETURN 'Lab Companion grants done';
EXCEPTION
    WHEN OTHER THEN RETURN 'Lab Companion not granted: ' || LEFT(SQLERRM, 200);
END;
$$;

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
-- the notebook pool each attendee's Workspace notebooks run on (fixed once given: their service lives there)
EXECUTE IMMEDIATE $$
BEGIN
    ALTER TABLE BANKING_HOL.LAB.ATTENDEES ADD COLUMN NOTEBOOK_POOL VARCHAR;
EXCEPTION
    WHEN OTHER THEN RETURN 'NOTEBOOK_POOL already there';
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
-- REMOVE_ATTENDEE clears messages to and from them, and what they read
GRANT SELECT, DELETE ON TABLE BANKING_HOL.LAB.MESSAGES TO ROLE HOL_LAB_OPS;
GRANT SELECT, DELETE ON TABLE BANKING_HOL.LAB.MESSAGE_READS TO ROLE HOL_LAB_OPS;
-- ROOM_PASSWORD('AFTER_EVENT') checks that no session is left (setup/05)

USE ROLE HOL_LAB_OPS;

-- -----------------------------------------------------
-- The room password (optional): one password for every attendee seat, so printed cards survive a
-- re-issue and can be printed again at any time. A deliberate exception to "passwords are never
-- stored", for rooms that ask for it: the table belongs to HOL_LAB_OPS (held by ACCOUNTADMIN only)
-- with no grants, so only the owner's-rights procedures below read it. Helpers and facilitators
-- always keep their own passwords. Empty table = per-seat passwords, as before.
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.ROOM_PASSWORD (
    VALUE  VARCHAR,
    SET_BY VARCHAR,
    SET_AT TIMESTAMP_LTZ
) COMMENT = 'Multi-user lab: the optional room password for every attendee seat (procedures only)';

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
    # easy to copy from a card: Word-Word-Word-NN (14 to 23 characters, words of 6 letters at most). Passes Snowflake's default policy
    # (14+ characters, an upper, a lower and a digit); 146 words x3 and 2 digits is about 28 bits, fine for a
    # one-time password that must be changed at first sign-in, with MFA and Snowflake's lockout behind it
    words = ["Amber", "Anchor", "Apple", "Arrow", "Badger", "Basket", "Beacon", "Berry", "Birch", "Bison",
             "Breeze", "Bridge", "Brook", "Cabin", "Candle", "Canoe", "Canyon", "Castle", "Cedar", "Cherry",
             "Cliff", "Clover", "Cobalt", "Comet", "Copper", "Coral", "Cotton", "Crane", "Crown", "Daisy",
             "Delta", "Desert", "Dragon", "Eagle", "Ember", "Falcon", "Fern", "Finch", "Forest", "Fossil", "Fox",
             "Garden", "Garnet", "Ginger", "Harbor", "Hazel", "Heron", "Honey", "Island", "Ivory", "Jasper",
             "Jungle", "Kettle", "Kite", "Lagoon", "Lemon", "Lotus", "Magnet", "Mango", "Maple", "Marble",
             "Meadow", "Melon", "Meteor", "Mint", "Monkey", "Moose", "Nectar", "Nutmeg", "Oasis", "Ocean",
             "Olive", "Orbit", "Otter", "Panda", "Parrot", "Peach", "Pebble", "Pepper", "Pine", "Planet", "Plum",
             "Pony", "Quartz", "Rabbit", "Raven", "Reef", "River", "Robin", "Rocket", "Saddle", "Salmon",
             "Shadow", "Silver", "Spruce", "Stone", "Summit", "Sunset", "Tiger", "Topaz", "Tulip", "Valley",
             "Velvet", "Violet", "Walnut", "Willow", "Winter", "Wolf", "Yarrow", "Zebra", "Zephyr", "Acorn",
             "Bamboo", "Banjo", "Bloom", "Cactus", "Cloud", "Dune", "Fable", "Flint", "Frost", "Grove", "Hollow",
             "Jade", "Kiwi", "Lark", "Lilac", "Lynx", "Mesa", "Moss", "Nova", "Opal", "Orchid", "Pearl", "Puffin",
             "Quill", "Ridge", "Sage", "Shell", "Spark", "Storm", "Swan", "Tide", "Trout", "Tundra", "Wren"]
    return "-".join(secrets.choice(words) for _ in range(3)) + "-" + f"{secrets.randbelow(90) + 10}"


def room_password(session):
    """The room password if the facilitator set one (LAB.ROOM_PASSWORD), else None. Attendee seats only."""
    rows = session.sql("SELECT VALUE FROM BANKING_HOL.LAB.ROOM_PASSWORD ORDER BY SET_AT DESC LIMIT 1").collect()
    return rows[0]["VALUE"] if rows and rows[0]["VALUE"] else None

def exists(session, sql):
    return len(session.sql(sql).collect()) > 0


def ensure_dbt_all(session, labs):
    """DE1's dbt project, each attendee's own (the shared one runs as HOL_PARTICIPANT, which can't build into
    LAB_<USER>), made for a whole batch at once: each takes about 15 seconds, almost all of it server-side.
    A procedure must wait for its child jobs, so every one is collected. Returns the databases still without
    one (no lab repo or dbt projects in this account means only DE1/DE2 miss it)."""
    def wait(jobs):
        bad = []
        for key, job in jobs:
            try:
                job.result("no_result")   # a plain result() runs an extra RESULT_SCAN for each
            except Exception:
                bad.append(key)
        return bad

    def create(db):
        return session.sql(f"CREATE DBT PROJECT IF NOT EXISTS {db}.ANALYTICS.BANKING_DBT FROM '@BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/dbt'"
                           " COMMENT = 'Banking HOL dbt project (this attendee''s copy)'")

    role_of = dict(labs)
    failed = wait([(db, create(db).collect_nowait()) for db, _ in labs])
    # with four imports side by side all 150 failed on 8 Dec ("Failed to upload file" while compiling): one
    # at a time they work, so retry each failure on its own
    for _ in range(2):
        still = []
        for db in failed:
            try:
                create(db).collect()
            except Exception:
                still.append(db)
        failed = still
    wait([(db, session.sql(f"GRANT OWNERSHIP ON DBT PROJECT {db}.ANALYTICS.BANKING_DBT TO ROLE {role_of[db]} COPY CURRENT GRANTS").collect_nowait())
          for db, _ in labs if db not in failed])
    return failed


WS_FOLDERS = ("notebooks", "vignettes", "dbt")
WS_SOURCE = "@BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/"


def ensure_workspace_all(session, labs):
    """Each attendee's own banking-hol-pack Workspace (LAB_<USER>.PUBLIC, the same name as the shared one so the
    steps and clips match), with their own copy of the lab notebooks, module files and dbt project. Made for a
    whole batch at once: every step is started for every seat, then waited for (about 15 seconds a seat
    one at a time). A seat that already has one keeps it untouched: re-adding never overwrites their work.
    Returns the databases still without one."""
    def wait(jobs):
        bad = []
        for key, job in jobs:
            try:
                job.result("no_result")
            except Exception:
                bad.append(key)
        return bad

    ws = lambda db: f'{db}.PUBLIC."banking-hol-pack"'
    role_of = dict(labs)
    # only seats without one (CREATE without IF NOT EXISTS: an existing Workspace fails here and is left alone)
    have = set()
    for db, _ in labs:
        try:
            if session.sql(f"SHOW WORKSPACES LIKE 'banking-hol-pack' IN SCHEMA {db}.PUBLIC").collect():
                have.add(db)
        except Exception:
            pass
    todo = [db for db, _ in labs if db not in have]

    def steps(db):
        return [f"CREATE WORKSPACE {ws(db)} COMMENT = 'Banking HOL: your own copy of the lab notebooks and files'",
                f"ALTER WORKSPACE {ws(db)} ADD LIVE VERSION FROM LAST"] + \
               [f"COPY FILES INTO 'snow://workspace/{ws(db)}/versions/live/{f}/' FROM {WS_SOURCE}{f}/" for f in WS_FOLDERS] + \
               [f"ALTER WORKSPACE {ws(db)} COMMIT",
                f"GRANT OWNERSHIP ON WORKSPACE {ws(db)} TO ROLE {role_of[db]} COPY CURRENT GRANTS"]

    # every seat's step n at once, then step n + 1: a seat that fails a step drops out of the later ones
    failed, live = set(), list(todo)
    for n in range(len(steps(todo[0])) if todo else 0):
        bad = wait([(db, session.sql(steps(db)[n]).collect_nowait()) for db in live])
        failed |= set(bad)
        live = [db for db in live if db not in failed]
    # retry each failure on its own, from a clean start
    for db in sorted(failed):
        try:
            session.sql(f"DROP WORKSPACE IF EXISTS {ws(db)}").collect()
            for sql in steps(db):
                session.sql(sql).collect()
            failed.discard(db)
        except Exception:
            pass
    return sorted(failed)


def grant_restricted(session, db, restricted):
    session.sql(f"GRANT USAGE ON DATABASE {db} TO ROLE {restricted}").collect()
    for s in SCHEMAS:
        session.sql(f"GRANT USAGE ON SCHEMA {db}.{s} TO ROLE {restricted}").collect()


# Notebook pools: the first NOTEBOOK_POOL_SIZE attendees (SETUP_CONFIG, default 100) use NOTEBOOK_POOL, as the
# screenshots show; the next ones NOTEBOOK_POOL_2, _3, ... made here when first needed. The extra pools are
# GEN_X64_G2_2 (the same size as XS, with its own per-family node limit). Each pool has a role HOL_NB_<n>, the
# only way an attendee can use it, so the Workspace form lists just theirs.
def pool_name(i):
    return "NOTEBOOK_POOL" if i == 1 else f"NOTEBOOK_POOL_{i}"


def pool_index(name):
    m = re.fullmatch(r"NOTEBOOK_POOL(?:_(\d+))?", name or "")
    return (int(m.group(1)) if m.group(1) else 1) if m else None


def pool_size(session):
    rows = session.sql("SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'NOTEBOOK_POOL_SIZE'").collect()
    try:
        return max(1, int(rows[0][0]))
    except Exception:
        return 100


def ensure_pool(session, i, size):
    name, role = pool_name(i), f"HOL_NB_{i}"
    last = None
    for fam in (("CPU_X64_XS",) if i == 1 else ("GEN_X64_G2_2", "CPU_X64_XS")):   # GCP has no GEN_X64_G2
        try:
            session.sql(
                f"CREATE COMPUTE POOL IF NOT EXISTS {name} MIN_NODES = 1 MAX_NODES = {size + 2} INSTANCE_FAMILY = {fam}"
                " AUTO_RESUME = TRUE INITIALLY_SUSPENDED = TRUE AUTO_SUSPEND_SECS = 3600"
                f" COMMENT = 'Banking HOL: Workspace notebooks for attendee group {i}'").collect()
            last = None
            break
        except Exception as e:
            last = e
    if last:
        raise last
    session.sql(f"CREATE ROLE IF NOT EXISTS {role} COMMENT = 'Banking HOL: may run notebooks on {name}'").collect()
    session.sql(f"GRANT USAGE, MONITOR ON COMPUTE POOL {name} TO ROLE {role}").collect()
    session.sql(f"GRANT ROLE {role} TO ROLE HOL_ADMIN").collect()   # the facilitator can use (and see) every pool
    if i > 1:
        session.sql(f"GRANT MODIFY, MONITOR ON COMPUTE POOL {name} TO ROLE HOL_LAB_OPS").collect()


class Pools:
    """Hands out notebook pools in order, filling each to the group size."""

    def __init__(self, session):
        self.session, self.size, self.ready = session, pool_size(session), set()
        self.recount()
        # in multi-user mode notebook access comes only from the HOL_NB_ roles (standalone keeps it on HOL_PARTICIPANT)
        self.ensure(1)
        try:
            session.sql("REVOKE USAGE, MONITOR ON COMPUTE POOL NOTEBOOK_POOL FROM ROLE HOL_PARTICIPANT").collect()
        except Exception:
            pass

    def recount(self):
        # read again before each new seat: the Lab Companion adds big lists as several calls at once, and each
        # call's attendees are in LAB.ATTENDEES as soon as they're made (pools have 2 nodes' headroom for a race)
        self.counts = {}
        for r in self.session.sql("SELECT NOTEBOOK_POOL AS P, COUNT(*) AS N FROM BANKING_HOL.LAB.ATTENDEES"
                                  " WHERE NOTEBOOK_POOL IS NOT NULL GROUP BY 1").collect():
            i = pool_index(r["P"])
            if i:
                self.counts[i] = r["N"]

    def ensure(self, i):
        if i not in self.ready:
            ensure_pool(self.session, i, self.size)
            self.ready.add(i)

    def assign(self, current):
        i = pool_index(current)
        if not i:
            self.recount()
            i = 1
            while self.counts.get(i, 0) >= self.size:
                i += 1
            self.counts[i] = self.counts.get(i, 0) + 1
        self.ensure(i)
        return pool_name(i), f"HOL_NB_{i}"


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
    # the dbt project (about 15 seconds each) is made for the whole batch at once at the end: see ensure_dbt_all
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
    room = room_password(session)
    rows = json.loads(rows_json or "[]")
    if isinstance(rows, dict) and rows.get("workspaces") == "ALL":
        # backfill: every seat that has no banking-hol-pack Workspace of its own yet gets one (others keep theirs)
        labs = [(r["LAB_DB"], r["LAB_ROLE"]) for r in session.sql(
            "SELECT LAB_DB, LAB_ROLE FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE' AND LAB_DB IS NOT NULL AND LAB_ROLE IS NOT NULL"
            " ORDER BY USER_NAME").collect()]
        failed = []
        for i in range(0, len(labs), 50):
            failed += ensure_workspace_all(session, labs[i:i + 50])
        return {"seats": len(labs), "without_workspace": failed}
    if not isinstance(rows, list) or not rows:
        return {"error": "No attendees in the list"}
    if len(rows) > 500:
        return {"error": "At most 500 attendees at a time"}
    me = session.sql("SELECT CURRENT_USER()").collect()[0][0]
    try:
        pools = Pools(session)
    except Exception as e:
        pools, pool_error = None, str(e)[:200]   # no CREATE COMPUTE POOL: attendees keep the shared NOTEBOOK_POOL
    out, labs = [], []   # labs: (database, role) of each one set up, for their dbt projects at the end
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
                # the room password, when the facilitator set one, for attendee seats (helpers keep their own)
                pw = (room if room and not helper else None) or password()
                session.sql(
                    f"CREATE USER {q(user)} LOGIN_NAME = {lit(user)} PASSWORD = {lit(pw)} MUST_CHANGE_PASSWORD = FALSE"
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
            pool = None
            if pools:
                had = session.sql("SELECT NOTEBOOK_POOL FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ?", params=[user]).collect()
                pool, nb_role = pools.assign(had[0][0] if had else None)
                session.sql(f"GRANT ROLE {nb_role} TO ROLE {role}").collect()
            # an attendee already in the list keeps what they or the facilitator set (a claimed seat's name, their
            # status, whether the seat is still spare): adding them again only fills blanks and can add helper
            session.sql(
                "MERGE INTO BANKING_HOL.LAB.ATTENDEES t USING (SELECT ? AS USER_NAME, ? AS FIRST_NAME, ? AS LAST_NAME, ? AS EMAIL, ? AS TEAM,"
                " ? AS LAB_DB, ? AS LAB_ROLE, ?::BOOLEAN AS IS_HELPER, ?::BOOLEAN AS IS_SPARE, ? AS NOTEBOOK_POOL, ? AS CREATED_BY) s ON t.USER_NAME = s.USER_NAME"
                " WHEN MATCHED THEN UPDATE SET FIRST_NAME = COALESCE(NULLIF(t.FIRST_NAME, ''), s.FIRST_NAME),"
                " LAST_NAME = COALESCE(NULLIF(t.LAST_NAME, ''), s.LAST_NAME), EMAIL = COALESCE(NULLIF(t.EMAIL, ''), s.EMAIL),"
                " TEAM = COALESCE(NULLIF(t.TEAM, ''), s.TEAM), LAB_DB = s.LAB_DB, LAB_ROLE = s.LAB_ROLE,"
                " IS_HELPER = t.IS_HELPER OR s.IS_HELPER, NOTEBOOK_POOL = COALESCE(t.NOTEBOOK_POOL, s.NOTEBOOK_POOL), UPDATED_AT = CURRENT_TIMESTAMP()"
                " WHEN NOT MATCHED THEN INSERT (USER_NAME, FIRST_NAME, LAST_NAME, EMAIL, TEAM, LAB_DB, LAB_ROLE, STATUS, IS_HELPER, IS_SPARE, NOTEBOOK_POOL, CREATED_BY, UPDATED_AT)"
                " VALUES (s.USER_NAME, s.FIRST_NAME, s.LAST_NAME, s.EMAIL, s.TEAM, s.LAB_DB, s.LAB_ROLE, 'ACTIVE', s.IS_HELPER, s.IS_SPARE, s.NOTEBOOK_POOL, s.CREATED_BY, CURRENT_TIMESTAMP())",
                params=[user.upper(), r.get("first_name", ""), r.get("last_name", ""), email, r.get("team", ""), db, role, helper, spare, pool, me],
            ).collect()
            out.append({**res, "username": user.upper(), "password": pw, "lab_db": db, "notebook_pool": pool, "helper": helper, "status": status, "message": message})
            labs.append((db, role))
        except Exception as e:
            out.append({**res, "status": "failed", "message": str(e)[:300]})
    no_dbt = set(ensure_dbt_all(session, labs))
    no_ws = set(ensure_workspace_all(session, labs))
    for o in out:
        if o.get("lab_db") in no_dbt:
            o["message"] = (o.get("message") or "") + "; no dbt project yet (DE1/DE2): add them again to retry"
        if o.get("lab_db") in no_ws:
            o["message"] = (o.get("message") or "") + "; no own Workspace yet: add them again to retry"
    return {"results": out} if pools else {"results": out, "notebook_pool_warning": pool_error}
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
    # easy to copy from a card: Word-Word-Word-NN (14 to 23 characters, words of 6 letters at most). Passes Snowflake's default policy
    # (14+ characters, an upper, a lower and a digit); 146 words x3 and 2 digits is about 28 bits, fine for a
    # one-time password that must be changed at first sign-in, with MFA and Snowflake's lockout behind it
    words = ["Amber", "Anchor", "Apple", "Arrow", "Badger", "Basket", "Beacon", "Berry", "Birch", "Bison",
             "Breeze", "Bridge", "Brook", "Cabin", "Candle", "Canoe", "Canyon", "Castle", "Cedar", "Cherry",
             "Cliff", "Clover", "Cobalt", "Comet", "Copper", "Coral", "Cotton", "Crane", "Crown", "Daisy",
             "Delta", "Desert", "Dragon", "Eagle", "Ember", "Falcon", "Fern", "Finch", "Forest", "Fossil", "Fox",
             "Garden", "Garnet", "Ginger", "Harbor", "Hazel", "Heron", "Honey", "Island", "Ivory", "Jasper",
             "Jungle", "Kettle", "Kite", "Lagoon", "Lemon", "Lotus", "Magnet", "Mango", "Maple", "Marble",
             "Meadow", "Melon", "Meteor", "Mint", "Monkey", "Moose", "Nectar", "Nutmeg", "Oasis", "Ocean",
             "Olive", "Orbit", "Otter", "Panda", "Parrot", "Peach", "Pebble", "Pepper", "Pine", "Planet", "Plum",
             "Pony", "Quartz", "Rabbit", "Raven", "Reef", "River", "Robin", "Rocket", "Saddle", "Salmon",
             "Shadow", "Silver", "Spruce", "Stone", "Summit", "Sunset", "Tiger", "Topaz", "Tulip", "Valley",
             "Velvet", "Violet", "Walnut", "Willow", "Winter", "Wolf", "Yarrow", "Zebra", "Zephyr", "Acorn",
             "Bamboo", "Banjo", "Bloom", "Cactus", "Cloud", "Dune", "Fable", "Flint", "Frost", "Grove", "Hollow",
             "Jade", "Kiwi", "Lark", "Lilac", "Lynx", "Mesa", "Moss", "Nova", "Opal", "Orchid", "Pearl", "Puffin",
             "Quill", "Ridge", "Sage", "Shell", "Spark", "Storm", "Swan", "Tide", "Trout", "Tundra", "Wren"]
    return "-".join(secrets.choice(words) for _ in range(3)) + "-" + f"{secrets.randbelow(90) + 10}"


def room_password(session):
    """The room password if the facilitator set one (LAB.ROOM_PASSWORD), else None. Attendee seats only."""
    rows = session.sql("SELECT VALUE FROM BANKING_HOL.LAB.ROOM_PASSWORD ORDER BY SET_AT DESC LIMIT 1").collect()
    return rows[0]["VALUE"] if rows and rows[0]["VALUE"] else None

def run(session, user_name, action):
    user = (user_name or "").upper()
    action = (action or "").upper()
    row = session.sql("SELECT USER_NAME, COALESCE(IS_HELPER, FALSE) AS IS_HELPER FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ?", params=[user]).collect()
    if not row:
        return {"error": f"{user} is not a lab attendee"}
    sql = lambda s: session.sql(s).collect()
    if action == "RESET_PASSWORD":
        room = None if row[0]["IS_HELPER"] else room_password(session)
        if room:
            # already the room password (Snowflake refuses it again as PRIOR_USE): unlock and re-enable the seat
            sql(f"ALTER USER {q(user)} SET DISABLED = FALSE MINS_TO_UNLOCK = 0")
            return {"username": user, "password": room, "room_password": True}
        pw = password()
        sql(f"ALTER USER {q(user)} SET PASSWORD = {lit(pw)} MUST_CHANGE_PASSWORD = FALSE DISABLED = FALSE")
        return {"username": user, "password": pw, "room_password": False}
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
-- lab database (including agents, then recreates it empty), known legacy shared agents, progress,
-- Fast-forward history and presence. Their user, password and USER$ personal database stay.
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
LEGACY_AGENT_BASES = ("CORPORATE_PAYMENTS_360", "CUSTOMER_VALUE_ADVISOR", "PAYMENTS_PLATFORM_COPILOT")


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
        # Before agents moved into LAB_<USER>, these exact suffixed names were built in the shared schema.
        legacy_names = {base + db.removeprefix("LAB") for base in LEGACY_AGENT_BASES}
        try:
            for a in session.sql("SHOW AGENTS IN SCHEMA SNOWFLAKE_INTELLIGENCE.AGENTS").collect():
                if a["owner"] == role and a["name"] in legacy_names:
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
        # their own banking-hol-pack Workspace went with the database: a fresh copy, as on day one
        ws = f'{db}.PUBLIC."banking-hol-pack"'
        todo.append(f"CREATE WORKSPACE {ws} COMMENT = 'Banking HOL: your own copy of the lab notebooks and files'")
        todo.append(f"ALTER WORKSPACE {ws} ADD LIVE VERSION FROM LAST")
        for f in ("notebooks", "vignettes", "dbt"):
            todo.append(f"COPY FILES INTO 'snow://workspace/{ws}/versions/live/{f}/' FROM @BANKING_HOL_SETUP.PUBLIC.HOL_REPO/branches/main/{f}/")
        todo.append(f"ALTER WORKSPACE {ws} COMMIT")
        todo.append(f"GRANT OWNERSHIP ON WORKSPACE {ws} TO ROLE {role} COPY CURRENT GRANTS")
        if not dry_run:
            for s in todo:
                session.sql(s).collect()
            for t in ("LAB_PROGRESS", "CATCHUP_LOG", "CATCHUP_OBJECTS", "PRESENCE", "HELP_REQUESTS"):
                session.sql(f"DELETE FROM BANKING_HOL.LAB.{t} WHERE USER_NAME = ?", params=[user]).collect()
        done.append({"username": user, "lab_db": db, "steps": todo})
    return {"dry_run": dry_run, "attendees": done}
$$;

-- -----------------------------------------------------
-- LAB.APPLY_CAPACITY(ATTENDEES): size the shared compute for the number of attendees (1 = standalone).
-- Ceilings (MAX_NODES, max instances) cost nothing until used, so they are set for the room, not for who
-- is online, and in a multi-user lab they only ever go up: lowering MAX_NODES can restart someone's
-- notebook or fail a training job. They come down on the switch back to standalone.
--   NOTEBOOK_POOL(s)     the group size + 2 each (NOTEBOOK_POOL_SIZE, default 100): every Workspace notebook takes a node
--   DS_TRAINING_POOL     ceil(n/4) nodes: an ML Job holds one for a few minutes, so a busy moment queues briefly
--   HOL_COMPUTE_POOL_CPU 2 in a multi-user lab (nothing runs on it; it's only the notebook form's default)
--   BANKING_WH           up to ceil(n/30) clusters (cap 10; Standard edition stays single)
--   LAB_COMPANION        2-10 instances from 40 attendees (ceil(n/40)), so one restart never takes the room offline
-- Floors stay at 1: LAB.WAKE_LAB warms the notebook pools before each session (setup/05).
-- Multi-user also takes NOTEBOOK_POOL and HOL_COMPUTE_POOL_CPU from HOL_PARTICIPANT, so attendees only see
-- their own pool (HOL_NB_<n>); standalone gives them back. The peak estimate is checked against Snowflake's
-- limits (750 active or idle nodes per account, 500 per instance family), warning at 90%.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.APPLY_CAPACITY(ATTENDEES INTEGER)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: size BANKING_WH, the compute pools and the Lab Companion for the number of attendees'
EXECUTE AS OWNER
AS
$$
import json, math, re

ACCOUNT_NODE_LIMIT, FAMILY_NODE_LIMIT, WARN_AT = 750, 500, 0.9
APP = "BANKING_HOL.LAB.LAB_COMPANION"


def config(session, key, default=None):
    v = session.sql("SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = ?", params=[key]).collect()[0][0]
    return default if v is None else v


def app_instances(n, multi):
    """(min, max) Lab Companion instances: one process can't serve a big room's polling alone."""
    if not multi:
        return 1, 1
    hi = min(10, max(1, math.ceil(n / 40)))
    lo = 2 if n >= 40 else 1
    return lo, max(lo, hi)


def shared_workspace_plan(session, multi):
    """The shared banking-hol-pack Workspace: in a multi-user lab every attendee has their own (ADD_ATTENDEES),
    so the shared one becomes the facilitator's alone (no one edits files the room shares). Its owner before
    that is kept in SETUP_CONFIG, and going back to one user hands it back, open to everyone as before."""
    ws = config(session, "WORKSPACE")
    if not ws or not re.fullmatch(r'[A-Za-z0-9_$]+\.[A-Za-z0-9_$]+\."?[A-Za-z0-9_$-]+"?', ws):
        return []
    try:
        grants = session.sql(f"SHOW GRANTS ON WORKSPACE {ws}").collect()
    except Exception:
        return []
    owner = next((g["grantee_name"] for g in grants if g["privilege"] == "OWNERSHIP"), None)
    saved = config(session, "SHARED_WORKSPACE_OWNER")
    if multi:
        steps = []
        if owner and owner != "HOL_ADMIN":
            steps.append(("shared Workspace: remember owner",
                          f"MERGE INTO BANKING_HOL.LAB.SETUP_CONFIG t USING (SELECT 'SHARED_WORKSPACE_OWNER' K) s ON t.KEY = s.K"
                          f" WHEN MATCHED THEN UPDATE SET VALUE = '{owner}' WHEN NOT MATCHED THEN INSERT (KEY, VALUE) VALUES (s.K, '{owner}')"))
            steps.append(("shared Workspace: facilitator's", f"GRANT OWNERSHIP ON WORKSPACE {ws} TO ROLE HOL_ADMIN COPY CURRENT GRANTS"))
        for g in grants:
            if g["privilege"] in ("READ", "WRITE") and g["grantee_name"] in ("PUBLIC", "HOL_PARTICIPANT", "HOL_RESTRICTED"):
                steps.append((f"shared Workspace: no {g['privilege']} for {g['grantee_name']}",
                              f"REVOKE {g['privilege']} ON WORKSPACE {ws} FROM ROLE {g['grantee_name']}"))
        return steps
    if not saved or not re.fullmatch(r"[A-Z0-9_$]+", saved):
        return []
    steps = []
    if owner != saved:
        steps.append(("shared Workspace: owner back", f"GRANT OWNERSHIP ON WORKSPACE {ws} TO ROLE {saved} COPY CURRENT GRANTS"))
    steps.append(("shared Workspace: open to everyone", f"GRANT READ, WRITE ON WORKSPACE {ws} TO ROLE PUBLIC"))
    return steps


def run(session, attendees):
    n = max(1, int(attendees or 1))
    multi = config(session, "LAB_MODE") == "MULTI"
    try:
        group = max(1, int(config(session, "NOTEBOOK_POOL_SIZE", 100)))
    except Exception:
        group = 100
    pools = {}
    try:
        for r in session.sql("SHOW COMPUTE POOLS").collect():
            pools[r["name"]] = {"max": int(r["max_nodes"]), "family": r["instance_family"]}
    except Exception:
        pass
    # only once attendees have pools (and the facilitator HOL_NB_1) does NOTEBOOK_POOL stop being everyone's
    own_pools = multi and len(session.sql("SHOW ROLES LIKE 'HOL_NB_1'").collect()) > 0

    def ceiling(pool, target):
        # a multi-user lab never lowers a pool's ceiling: that could stop a running notebook or job
        return max(pools.get(pool, {}).get("max", 0), target) if multi else target

    notebook = sorted(p for p in pools if re.fullmatch(r"NOTEBOOK_POOL(_\d+)?", p)) or ["NOTEBOOK_POOL"]
    nodes = {p: ceiling(p, group + 2 if multi else n + 2) for p in notebook}
    nodes["DS_TRAINING_POOL"] = ceiling("DS_TRAINING_POOL", max(1, math.ceil(n / 4)))
    nodes["HOL_COMPUTE_POOL_CPU"] = 2 if multi else 10   # unused: safe to lower
    clusters = min(10, max(1, math.ceil(n / 30))) if multi else 1
    lo, hi = app_instances(n, multi)

    plan = [("BANKING_WH clusters", f"ALTER WAREHOUSE BANKING_WH SET MIN_CLUSTER_COUNT = 1 MAX_CLUSTER_COUNT = {clusters} SCALING_POLICY = 'STANDARD'")]
    plan += [(f"{p} nodes", f"ALTER COMPUTE POOL {p} SET MAX_NODES = {k}") for p, k in nodes.items()]
    for pool in ("NOTEBOOK_POOL", "HOL_COMPUTE_POOL_CPU"):
        plan.append((f"{pool} access", f"REVOKE USAGE, MONITOR ON COMPUTE POOL {pool} FROM ROLE HOL_PARTICIPANT" if own_pools
                     else f"GRANT USAGE, MONITOR ON COMPUTE POOL {pool} TO ROLE HOL_PARTICIPANT"))
    plan += shared_workspace_plan(session, multi)
    # the Lab Companion is owned by HOL_ADMIN: if this role can't change it, the app does (lib/capacity.ts)
    plan.append(("LAB_COMPANION instances", f"ALTER APPLICATION SERVICE {APP} SET MIN_INSTANCES = {lo} MAX_INSTANCES = {hi}"))
    out = []
    for label, sql in plan:
        try:
            session.sql(sql).collect()
            out.append({"item": label, "ok": True, "sql": sql})
        except Exception as e:
            out.append({"item": label, "ok": False, "sql": sql, "error": str(e)[:200]})

    # the most nodes the lab could run at once, against Snowflake's node limits (App Runtime's own nodes,
    # for the Lab Companion and attendees' apps, are Snowflake-managed and not counted here)
    by_family = {}
    for p, k in nodes.items():
        f = pools.get(p, {}).get("family") or ("CPU_X64_XS" if p.startswith("NOTEBOOK_POOL") else "unknown")
        by_family[f] = by_family.get(f, 0) + k
    total = sum(nodes.values())
    warnings = []
    if total > ACCOUNT_NODE_LIMIT * WARN_AT:
        warnings.append(f"At peak the lab could need {total} compute pool nodes, over 90% of Snowflake's {ACCOUNT_NODE_LIMIT} per account. Ask the account team to raise the account's node limit before the event.")
    for f, k in sorted(by_family.items()):
        if k > FAMILY_NODE_LIMIT * WARN_AT:
            warnings.append(f"At peak the lab could need {k} {f} nodes, over 90% of the {FAMILY_NODE_LIMIT} allowed per instance family. Ask the account team to raise it.")
    for key, value in (("CAPACITY_ATTENDEES", str(n)), ("APP_INSTANCES", f"{lo},{hi}")):
        session.sql("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = ?", params=[key]).collect()
        session.sql("INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES (?, ?)", params=[key, value]).collect()
    result = {"attendees": n, "changes": out, "peak_nodes": total, "node_limit": ACCOUNT_NODE_LIMIT, "nodes_by_pool": nodes,
              "nodes_by_family": by_family, "warehouse_clusters": clusters, "app_instances": {"min": lo, "max": hi}, "warnings": warnings}
    # the Admin page's Compute card reads the last estimate
    session.sql("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CAPACITY_PEAK'").collect()
    session.sql("INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('CAPACITY_PEAK', ?)",
                params=[json.dumps({k: v for k, v in result.items() if k != "changes"})]).collect()
    return result
$$;

-- -----------------------------------------------------
-- LAB.REMOVE_ATTENDEE(USER): delete an attendee for good (or '*' for every one): their user, role,
-- lab database, known legacy shared agents, messages and every row about them. Can't be undone. Their Fast-forward task
-- copy (RUN_CATCHUP_TASK_<USER>) belongs to HOL_ADMIN, so the Lab Companion drops it (app/api/attendees).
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
LEGACY_AGENT_BASES = ("CORPORATE_PAYMENTS_360", "CUSTOMER_VALUE_ADVISOR", "PAYMENTS_PLATFORM_COPILOT")


def q(ident):
    return '"' + ident.replace('"', '""') + '"'


def lit(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "\\'") + "'"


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
        legacy_names = {base + db.removeprefix("LAB") for base in LEGACY_AGENT_BASES}
        steps = [f'DROP AGENT IF EXISTS SNOWFLAKE_INTELLIGENCE.AGENTS.{q(a["name"])}'
                 for a in agents if a["owner"] == role and a["name"] in legacy_names]
        steps += [f"DROP DATABASE IF EXISTS {db}", f"DROP USER IF EXISTS {q(user)}", f"DROP ROLE IF EXISTS {role}",
                  "DROP ROLE IF EXISTS HOL_R_" + db[len("LAB_"):]]
        for s in steps:
            try:
                session.sql(s).collect()
            except Exception:
                pass  # already gone
        # dropping a user doesn't drop their personal database (Workspace files, Cortex Code automations):
        # Snowflake renames it DROPPED_USER$<USER>_<n>, owned by the role that dropped the user (this one)
        try:
            for d in session.sql(f"SHOW DATABASES STARTS WITH {lit('DROPPED_USER$' + user + '_')}").collect():
                session.sql(f"DROP DATABASE IF EXISTS {q(d['name'])}").collect()
        except Exception:
            pass
        for t in ("LAB_PROGRESS", "CATCHUP_LOG", "CATCHUP_OBJECTS", "PRESENCE", "HELP_REQUESTS", "MESSAGE_READS", "ATTENDEES"):
            session.sql(f"DELETE FROM BANKING_HOL.LAB.{t} WHERE USER_NAME = ?", params=[user]).collect()
        session.sql("DELETE FROM BANKING_HOL.LAB.MESSAGES WHERE TO_USER = ? OR FROM_USER = ?", params=[user, user]).collect()
        try:  # profile and photo (setup/20_people_and_slides.sql)
            session.sql("DELETE FROM BANKING_HOL.LAB.PEOPLE WHERE USER_NAME = ?", params=[user]).collect()
        except Exception:
            pass
        removed.append(user)
    if who == "*":
        # everyone gone: drop the extra notebook pools and the HOL_NB_ roles, and share NOTEBOOK_POOL again
        try:
            pools = [r["name"] for r in session.sql("SHOW COMPUTE POOLS LIKE 'NOTEBOOK\\\\_POOL\\\\_%'").collect()]
        except Exception:
            pools = []
        steps = []
        for p in pools:
            steps += [f"ALTER COMPUTE POOL {p} STOP ALL", f"DROP COMPUTE POOL IF EXISTS {p}"]
        steps += [f"DROP ROLE IF EXISTS {r['name']}" for r in session.sql("SHOW ROLES LIKE 'HOL\\\\_NB\\\\_%'").collect()]
        steps.append("GRANT USAGE, MONITOR ON COMPUTE POOL NOTEBOOK_POOL TO ROLE HOL_PARTICIPANT")
        for s in steps:
            try:
                session.sql(s).collect()
            except Exception:
                pass  # a pool still stopping is dropped by teardown
    return {"removed": removed}
$$;

-- -----------------------------------------------------
-- LAB.RESET_PASSWORDS(USERS_JSON): new one-time passwords for many attendees in one call (["ATTENDEE_001", ...]).
-- MANAGE_ATTENDEE once each spends ~4 s per person starting the procedure for a half-second ALTER USER; this
-- pays that once and runs the ALTERs side by side. Only users in LAB.ATTENDEES. Passwords only in the result.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.RESET_PASSWORDS(USERS_JSON VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: new one-time passwords for a list of attendees'
EXECUTE AS OWNER
AS
$$
import json, secrets, string


def q(ident):
    return '"' + ident.replace('"', '""') + '"'


def lit(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "\\'") + "'"


def password():
    # easy to copy from a card: Word-Word-Word-NN (14 to 23 characters, words of 6 letters at most). Passes Snowflake's default policy
    # (14+ characters, an upper, a lower and a digit); 146 words x3 and 2 digits is about 28 bits, fine for a
    # one-time password that must be changed at first sign-in, with MFA and Snowflake's lockout behind it
    words = ["Amber", "Anchor", "Apple", "Arrow", "Badger", "Basket", "Beacon", "Berry", "Birch", "Bison",
             "Breeze", "Bridge", "Brook", "Cabin", "Candle", "Canoe", "Canyon", "Castle", "Cedar", "Cherry",
             "Cliff", "Clover", "Cobalt", "Comet", "Copper", "Coral", "Cotton", "Crane", "Crown", "Daisy",
             "Delta", "Desert", "Dragon", "Eagle", "Ember", "Falcon", "Fern", "Finch", "Forest", "Fossil", "Fox",
             "Garden", "Garnet", "Ginger", "Harbor", "Hazel", "Heron", "Honey", "Island", "Ivory", "Jasper",
             "Jungle", "Kettle", "Kite", "Lagoon", "Lemon", "Lotus", "Magnet", "Mango", "Maple", "Marble",
             "Meadow", "Melon", "Meteor", "Mint", "Monkey", "Moose", "Nectar", "Nutmeg", "Oasis", "Ocean",
             "Olive", "Orbit", "Otter", "Panda", "Parrot", "Peach", "Pebble", "Pepper", "Pine", "Planet", "Plum",
             "Pony", "Quartz", "Rabbit", "Raven", "Reef", "River", "Robin", "Rocket", "Saddle", "Salmon",
             "Shadow", "Silver", "Spruce", "Stone", "Summit", "Sunset", "Tiger", "Topaz", "Tulip", "Valley",
             "Velvet", "Violet", "Walnut", "Willow", "Winter", "Wolf", "Yarrow", "Zebra", "Zephyr", "Acorn",
             "Bamboo", "Banjo", "Bloom", "Cactus", "Cloud", "Dune", "Fable", "Flint", "Frost", "Grove", "Hollow",
             "Jade", "Kiwi", "Lark", "Lilac", "Lynx", "Mesa", "Moss", "Nova", "Opal", "Orchid", "Pearl", "Puffin",
             "Quill", "Ridge", "Sage", "Shell", "Spark", "Storm", "Swan", "Tide", "Trout", "Tundra", "Wren"]
    return "-".join(secrets.choice(words) for _ in range(3)) + "-" + f"{secrets.randbelow(90) + 10}"


def room_password(session):
    """The room password if the facilitator set one (LAB.ROOM_PASSWORD), else None. Attendee seats only."""
    rows = session.sql("SELECT VALUE FROM BANKING_HOL.LAB.ROOM_PASSWORD ORDER BY SET_AT DESC LIMIT 1").collect()
    return rows[0]["VALUE"] if rows and rows[0]["VALUE"] else None

def run(session, users_json):
    want = [str(u).upper() for u in (json.loads(users_json or "[]") or [])][:500]
    if not want:
        return {"error": "No attendees in the list"}
    known = {r["USER_NAME"]: r["IS_HELPER"] for r in session.sql(
        "SELECT USER_NAME, COALESCE(IS_HELPER, FALSE) AS IS_HELPER FROM BANKING_HOL.LAB.ATTENDEES WHERE ARRAY_CONTAINS(USER_NAME::VARIANT, PARSE_JSON(?))",
        params=[json.dumps(want)]).collect()}
    room = room_password(session)
    jobs, out = [], []
    for u in want:
        if u not in known:
            out.append({"username": u, "status": "skipped", "message": "Not a lab attendee"})
            continue
        if room and not known[u]:
            # an attendee seat already has the room password (SET and ADD_ATTENDEES give it, and Snowflake
            # refuses it again as PRIOR_USE): unlock and re-enable it, so its printed card works again
            jobs.append((u, room, session.sql(f"ALTER USER {q(u)} SET DISABLED = FALSE MINS_TO_UNLOCK = 0").collect_nowait()))
            continue
        pw = password()
        jobs.append((u, pw, session.sql(f"ALTER USER {q(u)} SET PASSWORD = {lit(pw)} MUST_CHANGE_PASSWORD = FALSE DISABLED = FALSE").collect_nowait()))
    for u, pw, job in jobs:
        try:
            job.result("no_result")   # waits; a plain result() would run a RESULT_SCAN for each
            same = bool(room) and pw == room
            out.append({"username": u, "password": pw, "status": "reset",
                        "message": "Room password (cards unchanged)" if same else "New one-time password"})
        except Exception as e:
            out.append({"username": u, "status": "failed", "message": str(e)[:200]})
    return {"results": out}
$$;

-- -----------------------------------------------------
-- LAB.ROOM_PASSWORD(ACTION, VALUE): one password for every attendee seat (helpers keep their own).
--   STATUS  -> {enabled, set_by, set_at}, never the password
--   GET     -> {enabled, password}: for printing every seat's card again
--   SET     -> VALUE, or '' to generate one (Word-Word-Word-NN). Checked against Snowflake's default
--              policy (14+ characters, an upper, a lower and a digit), stored, then set on every
--              ACTIVE attendee seat. Returns {password, applied, failed}
--   OFF     -> forget it; seats keep their current password until re-issued (then per-seat again)
--   AFTER_EVENT -> run by the sleep task (setup/05): once no session is left, disable the attendee
--              seats and forget it, so a shared password doesn't outlive the event
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.ROOM_PASSWORD(ACTION VARCHAR, VALUE VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: one password for every attendee seat (status, get, set, off)'
EXECUTE AS OWNER
AS
$$
import secrets


def q(ident):
    return '"' + ident.replace('"', '""') + '"'


def lit(s):
    return "'" + str(s).replace("\\", "\\\\").replace("'", "\\'") + "'"


def password():
    # easy to copy from a card: Word-Word-Word-NN (14 to 23 characters, words of 6 letters at most). Passes Snowflake's default policy
    # (14+ characters, an upper, a lower and a digit); 146 words x3 and 2 digits is about 28 bits, fine for a
    # one-time password that must be changed at first sign-in, with MFA and Snowflake's lockout behind it
    words = ["Amber", "Anchor", "Apple", "Arrow", "Badger", "Basket", "Beacon", "Berry", "Birch", "Bison",
             "Breeze", "Bridge", "Brook", "Cabin", "Candle", "Canoe", "Canyon", "Castle", "Cedar", "Cherry",
             "Cliff", "Clover", "Cobalt", "Comet", "Copper", "Coral", "Cotton", "Crane", "Crown", "Daisy",
             "Delta", "Desert", "Dragon", "Eagle", "Ember", "Falcon", "Fern", "Finch", "Forest", "Fossil", "Fox",
             "Garden", "Garnet", "Ginger", "Harbor", "Hazel", "Heron", "Honey", "Island", "Ivory", "Jasper",
             "Jungle", "Kettle", "Kite", "Lagoon", "Lemon", "Lotus", "Magnet", "Mango", "Maple", "Marble",
             "Meadow", "Melon", "Meteor", "Mint", "Monkey", "Moose", "Nectar", "Nutmeg", "Oasis", "Ocean",
             "Olive", "Orbit", "Otter", "Panda", "Parrot", "Peach", "Pebble", "Pepper", "Pine", "Planet", "Plum",
             "Pony", "Quartz", "Rabbit", "Raven", "Reef", "River", "Robin", "Rocket", "Saddle", "Salmon",
             "Shadow", "Silver", "Spruce", "Stone", "Summit", "Sunset", "Tiger", "Topaz", "Tulip", "Valley",
             "Velvet", "Violet", "Walnut", "Willow", "Winter", "Wolf", "Yarrow", "Zebra", "Zephyr", "Acorn",
             "Bamboo", "Banjo", "Bloom", "Cactus", "Cloud", "Dune", "Fable", "Flint", "Frost", "Grove", "Hollow",
             "Jade", "Kiwi", "Lark", "Lilac", "Lynx", "Mesa", "Moss", "Nova", "Opal", "Orchid", "Pearl", "Puffin",
             "Quill", "Ridge", "Sage", "Shell", "Spark", "Storm", "Swan", "Tide", "Trout", "Tundra", "Wren"]
    return "-".join(secrets.choice(words) for _ in range(3)) + "-" + f"{secrets.randbelow(90) + 10}"


def room_password(session):
    """The room password if the facilitator set one (LAB.ROOM_PASSWORD), else None."""
    rows = session.sql("SELECT VALUE FROM BANKING_HOL.LAB.ROOM_PASSWORD ORDER BY SET_AT DESC LIMIT 1").collect()
    return rows[0]["VALUE"] if rows and rows[0]["VALUE"] else None


def valid(pw):
    return (14 <= len(pw) <= 64 and any(c.isupper() for c in pw) and any(c.islower() for c in pw)
            and any(c.isdigit() for c in pw) and "'" not in pw and "\\" not in pw)


def run(session, action, value):
    action = (action or "STATUS").upper()
    if action not in ("STATUS", "GET", "SET", "OFF", "AFTER_EVENT"):
        return {"error": "ACTION must be STATUS, GET, SET, OFF or AFTER_EVENT"}
    if action == "AFTER_EVENT":
        # the sleep task after each session (setup/05 SLEEP_LAB): once no session is left, a shared password
        # must not outlive the event, so the attendee seats are disabled and the password forgotten
        if room_password(session) is None:
            return {"done": False, "reason": "no room password"}
        left = session.sql("SELECT COUNT(*) AS N FROM BANKING_HOL.LAB.LAB_SESSIONS WHERE END_AT > CURRENT_TIMESTAMP()").collect()[0]["N"]
        if left:
            return {"done": False, "reason": f"{left} session(s) still to come"}
        seats = [r["USER_NAME"] for r in session.sql(
            "SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE' AND NOT COALESCE(IS_HELPER, FALSE)").collect()]
        jobs = [(u, session.sql(f"ALTER USER {q(u)} SET DISABLED = TRUE").collect_nowait()) for u in seats]
        done = []
        for u, job in jobs:
            try:
                job.result("no_result")
                done.append(u)
            except Exception:
                pass
        if done:
            session.sql("UPDATE BANKING_HOL.LAB.ATTENDEES SET STATUS = 'DISABLED', UPDATED_AT = CURRENT_TIMESTAMP() "
                        "WHERE ARRAY_CONTAINS(USER_NAME::VARIANT, PARSE_JSON(?))", params=[__import__("json").dumps(done)]).collect()
        session.sql("DELETE FROM BANKING_HOL.LAB.ROOM_PASSWORD").collect()
        return {"done": True, "disabled": len(done), "failed": len(seats) - len(done)}
    if action == "STATUS":
        rows = session.sql("SELECT SET_BY, TO_VARCHAR(SET_AT) AS SET_AT FROM BANKING_HOL.LAB.ROOM_PASSWORD ORDER BY SET_AT DESC LIMIT 1").collect()
        return {"enabled": bool(rows), "set_by": rows[0]["SET_BY"] if rows else None, "set_at": rows[0]["SET_AT"] if rows else None}
    if action == "GET":
        pw = room_password(session)
        return {"enabled": pw is not None, "password": pw}
    if action == "OFF":
        session.sql("DELETE FROM BANKING_HOL.LAB.ROOM_PASSWORD").collect()
        return {"enabled": False}
    pw = (value or "").strip() or password()
    if not valid(pw):
        return {"error": "The room password needs 14 to 64 characters with an upper-case letter, a lower-case letter and a digit (no quotes or backslashes)"}
    me = session.sql("SELECT CURRENT_USER() AS U").collect()[0]["U"]
    before = room_password(session)
    session.sql("DELETE FROM BANKING_HOL.LAB.ROOM_PASSWORD").collect()
    session.sql("INSERT INTO BANKING_HOL.LAB.ROOM_PASSWORD (VALUE, SET_BY, SET_AT) SELECT ?, ?, CURRENT_TIMESTAMP()", params=[pw, me]).collect()
    seats = [r["USER_NAME"] for r in session.sql(
        "SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES WHERE STATUS = 'ACTIVE' AND NOT COALESCE(IS_HELPER, FALSE)").collect()]
    jobs = [(u, session.sql(f"ALTER USER {q(u)} SET PASSWORD = {lit(pw)} MUST_CHANGE_PASSWORD = FALSE").collect_nowait()) for u in seats]
    failed = []
    for u, job in jobs:
        try:
            job.result("no_result")
        except Exception as e:
            # saving the same room password again: seats that already have it refuse it as PRIOR_USE
            if "PRIOR_USE" in str(e) and pw == before:
                continue
            msg = "this seat had that password recently: choose a different room password" if "PRIOR_USE" in str(e) else str(e)[:200]
            failed.append({"username": u, "message": msg.replace(pw, "***")})
    return {"enabled": True, "password": pw, "applied": len(seats) - len(failed), "failed": failed}
$$;

-- -----------------------------------------------------
-- LAB.EASY_SIGN_IN(USERS_JSON, MINUTES, SKIP_PASSWORD_CHANGE): make sign-in quicker for a room, per user
-- (MFA and the password-change flag are user settings, not role settings).
--   MINUTES               lets them sign in with their password alone for that long (1 to 1440: Snowflake's
--                         maximum is 24 hours, tested 8 Dec 2026). 0 ends it now. Run it again each lab day.
--   SKIP_PASSWORD_CHANGE  TRUE also clears any older 'change your password at first sign-in' flag. Attendees are
--                         never asked to change the password on their card (8 Dec 2026), so FALSE leaves it as it is.
-- Only users in LAB.ATTENDEES, never the facilitator or anyone else in the account.
-- Never a user who holds ACCOUNTADMIN (directly or through a role): MFA stays on for them whatever the list says.
-- Turning the bypass off (MINUTES = 0) is always allowed.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.EASY_SIGN_IN(USERS_JSON VARCHAR, MINUTES INTEGER, SKIP_PASSWORD_CHANGE BOOLEAN)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: skip MFA for up to 24 hours and optionally the password change, for a list of attendees'
EXECUTE AS OWNER
AS
$$
import json

MAX_MINUTES = 1440


def q(ident):
    return '"' + ident.replace('"', '""') + '"'


def account_admins(session):
    """Every user who holds ACCOUNTADMIN, directly or through a role granted ACCOUNTADMIN. Raises if it can't tell."""
    users, seen, todo = set(), set(), ["ACCOUNTADMIN"]
    while todo:
        role = todo.pop()
        if role in seen:
            continue
        seen.add(role)
        for g in session.sql(f"SHOW GRANTS OF ROLE {q(role)}").collect():
            if g["granted_to"] == "USER":
                users.add(str(g["grantee_name"]).upper())
            elif g["granted_to"] == "ROLE":
                todo.append(str(g["grantee_name"]))
    return users


def run(session, users_json, minutes, skip_change):
    want = [str(u).upper() for u in (json.loads(users_json or "[]") or [])][:500]
    if not want:
        return {"error": "No attendees in the list"}
    mins = max(0, min(MAX_MINUTES, int(minutes or 0)))
    admins = set()
    if mins:
        try:
            admins = account_admins(session)
        except Exception:
            return {"error": "Couldn't check who holds ACCOUNTADMIN, so MFA was left as it is for everyone"}
    known = {r["USER_NAME"] for r in session.sql(
        "SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES WHERE ARRAY_CONTAINS(USER_NAME::VARIANT, PARSE_JSON(?))",
        params=[json.dumps(want)]).collect()}
    settings = (f"MINS_TO_BYPASS_MFA = {mins}" if mins else "") + (" MUST_CHANGE_PASSWORD = FALSE" if skip_change else "")
    jobs, out = [], []
    for u in want:
        if u not in known:
            out.append({"username": u, "status": "skipped", "message": "Not a lab attendee"})
            continue
        if mins and u in admins:
            out.append({"username": u, "status": "skipped", "message": "Holds ACCOUNTADMIN: MFA can't be skipped"})
            continue
        sql = f"ALTER USER {q(u)} SET {settings.strip()}"
        if not mins:
            sql = f"ALTER USER {q(u)} UNSET MINS_TO_BYPASS_MFA" + (f"; ALTER USER {q(u)} SET{settings}" if settings.strip() else "")
        jobs.append((u, [session.sql(s).collect_nowait() for s in sql.split("; ")]))
    for u, js in jobs:
        try:
            for j in js:
                j.result("no_result")
            out.append({"username": u, "status": "done"})
        except Exception as e:
            out.append({"username": u, "status": "failed", "message": str(e)[:200]})
    return {"minutes": mins, "skip_password_change": bool(skip_change), "results": out}
$$;

-- the facilitator calls these (through the Lab Companion, which runs as HOL_ADMIN)
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.REMOVE_ATTENDEE(VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.ADD_ATTENDEES(VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.MANAGE_ATTENDEE(VARCHAR, VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.RESET_PASSWORDS(VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.ROOM_PASSWORD(VARCHAR, VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.EASY_SIGN_IN(VARCHAR, INTEGER, BOOLEAN) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.RESET_ATTENDEE(VARCHAR, BOOLEAN) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.APPLY_CAPACITY(INTEGER) TO ROLE HOL_ADMIN;

-- -----------------------------------------------------
-- LAB.ATTENDEE_APPS(ACTION): the apps attendees deploy in APP1 (LAB_<USER>.APPS, and BANKING_HOL.APPS in a
-- standalone lab). They run on App Runtime's managed compute until suspended, so 300 of them would bill all
-- night: SLEEP_LAB suspends them after each session (setup/05), and Facilitator > Admin has the buttons.
--   STATUS  -> how many are running and suspended
--   SUSPEND -> suspends every running one (an attendee reopens it from Workspaces, or RESUME)
--   RESUME  -> resumes every suspended one
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.ATTENDEE_APPS(ACTION VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: count, suspend or resume the apps attendees deployed in APP1'
EXECUTE AS OWNER
AS
$$
def run(session, action):
    action = (action or "STATUS").upper()
    if action not in ("STATUS", "SUSPEND", "RESUME"):
        return {"error": "ACTION must be STATUS, SUSPEND or RESUME"}
    schemas = ["BANKING_HOL.APPS"] + [f"{r['LAB_DB']}.APPS" for r in session.sql(
        "SELECT DISTINCT LAB_DB FROM BANKING_HOL.LAB.ATTENDEES WHERE LAB_DB IS NOT NULL").collect()]
    counts, changed, failed = {}, [], []
    for schema in schemas:
        try:
            apps = session.sql(f"SHOW APPLICATION SERVICES IN SCHEMA {schema}").collect()
        except Exception:
            continue   # no such database, or nothing this role can see
        for a in apps:
            name, status = f'{schema}."{a["name"]}"', str(a["status"]).upper()
            want = {"SUSPEND": ("RUNNING", "SUSPEND"), "RESUME": ("SUSPENDED", "RESUME")}.get(action)
            if want and status == want[0]:
                try:
                    session.sql(f"ALTER APPLICATION SERVICE {name} {want[1]}").collect()
                    changed.append(name)
                    status = "SUSPENDED" if want[1] == "SUSPEND" else "RESUMING"
                except Exception as e:
                    failed.append({"app": name, "error": str(e)[:150]})
            counts[status] = counts.get(status, 0) + 1
    return {"action": action, "counts": counts, "changed": changed, "failed": failed}
$$;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.ATTENDEE_APPS(VARCHAR) TO ROLE HOL_ADMIN;

-- -----------------------------------------------------
-- LAB.SET_POOL_WARMTH(MODE, FRACTION): the scheduled warm-up (setup/05 WAKE_LAB / SETTLE_LAB / SLEEP_LAB).
--   WARM   each notebook pool resumed with FRACTION of its attendees as running nodes (at least 1, at most
--          MAX_NODES) and auto-suspend off: a pool with no notebooks yet would otherwise suspend after an
--          hour, warm nodes and all. New nodes take a few minutes to start, so the first notebooks of the day
--          don't wait for them.
--   SETTLE back to 1 node and a 1-hour auto-suspend. Nodes running someone's notebook are never removed.
-- Multi-user labs only: a standalone lab has one attendee and needs nothing warm.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.SET_POOL_WARMTH(MODE VARCHAR, FRACTION FLOAT)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Multi-user lab: warm the notebook pools before a session, or settle them back to 1 node'
EXECUTE AS OWNER
AS
$$
import math, re

SETTLED_SUSPEND_SECS = 3600


def run(session, mode, fraction):
    mode = (mode or "").upper()
    if mode not in ("WARM", "SETTLE"):
        return {"error": "MODE must be WARM or SETTLE"}
    multi = session.sql("SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_MODE'").collect()[0][0] == "MULTI"
    if mode == "WARM" and not multi:
        return {"mode": mode, "skipped": "standalone lab"}
    share = min(1.0, max(0.0, float(fraction or 0)))
    counts = {r["P"]: r["N"] for r in session.sql(
        "SELECT COALESCE(NOTEBOOK_POOL, 'NOTEBOOK_POOL') AS P, COUNT(*) AS N FROM BANKING_HOL.LAB.ATTENDEES"
        " WHERE STATUS = 'ACTIVE' GROUP BY 1").collect()}
    out = []
    for r in session.sql("SHOW COMPUTE POOLS LIKE 'NOTEBOOK_POOL%'").collect():
        pool = r["name"]
        if not re.fullmatch(r"NOTEBOOK_POOL(_\d+)?", pool):
            continue
        if mode == "WARM":
            warm = min(int(r["max_nodes"]), max(1, math.ceil(counts.get(pool, 0) * share)))
            steps = [f"ALTER COMPUTE POOL {pool} SET MIN_NODES = {warm} AUTO_SUSPEND_SECS = 0", f"ALTER COMPUTE POOL {pool} RESUME"]
        else:
            warm = 1
            steps = [f"ALTER COMPUTE POOL {pool} SET MIN_NODES = 1 AUTO_SUSPEND_SECS = {SETTLED_SUSPEND_SECS}"]
        error = None
        for s in steps:
            try:
                session.sql(s).collect()
            except Exception as e:
                if "RESUME" not in s:   # RESUME errors when the pool is already running
                    error = str(e)[:150]
        out.append({"pool": pool, "min_nodes": warm, "attendees": counts.get(pool, 0), **({"error": error} if error else {})})
    return {"mode": mode, "fraction": share, "pools": out}
$$;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.SET_POOL_WARMTH(VARCHAR, FLOAT) TO ROLE HOL_ADMIN;

-- =====================================================
-- Spare seats for walk-ins
--
-- Before the event the facilitator makes a few spare seats (ATTENDEE_001, ATTENDEE_002, ...) in Facilitator >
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
