-- =====================================================
-- BANKING HOL PACK - FACILITATOR SETUP
-- STEP 05: WAKE THE LAB COMPANION BEFORE THE LAB STARTS
--
-- Lab accounts are provisioned days in advance and the Lab Companion app
-- (and warehouse) may be suspended by then. This creates:
--   WAKE_LAB()                      resume app + warehouse, disable auto-suspend, warm the notebook pools
--   SETTLE_LAB()                    after the start: notebook pools back to 1 node
--   SLEEP_LAB()                     re-enable auto-suspend after the lab, suspend attendees' apps
--   ROOM_WARMTH(mode)               called by all three: every app instance and a few warehouse clusters up for the start
--   SCHEDULE_LAB(start, end, lead)  one session per day, each with serverless tasks that call them on time
--   SCHEDULE_SESSIONS(lead)         (re)make the tasks from LAB_SESSIONS (the Lab Companion's Sessions editor)
-- Facilitator manual override on the day:  CALL BANKING_HOL.LAB.WAKE_LAB();
--
-- Run as ACCOUNTADMIN after 04_lab_companion.sql and the app deploy.
-- This file only creates the procedures. Schedule the lab with SCHEDULE_LAB
-- (example at the bottom), or let provision_account.sh do it from LAB_START /
-- LAB_END or the DataOps EVENT_START_DATETIME / EVENT_END_DATETIME
-- (see dataops-integration/).
-- =====================================================

USE ROLE ACCOUNTADMIN;
GRANT EXECUTE TASK ON ACCOUNT TO ROLE HOL_ADMIN;
GRANT EXECUTE MANAGED TASK ON ACCOUNT TO ROLE HOL_ADMIN;

USE ROLE HOL_ADMIN;
USE SCHEMA BANKING_HOL.LAB;

-- Each session (one per day of the event) gets three one-shot tasks, made by SCHEDULE_SESSIONS:
--   start - lead  WAKE_LAB    resume the app and warehouse; warm the notebook pools (a share of each pool's
--                             attendees as running nodes, auto-suspend off, so they are still warm at the start)
--   start + 60    SETTLE_LAB  pools back to 1 node and a 1-hour auto-suspend (nodes running notebooks stay)
--   end + 30      SLEEP_LAB   the app's auto-suspend back on, pools settled, attendees' APP1 apps suspended
-- A warm pool holds its nodes only while its auto-suspend is off: by default an idle notebook pool
-- suspends after an hour (and DS_TRAINING_POOL after 10 minutes) whatever its MIN_NODES says.
CREATE TABLE IF NOT EXISTS LAB_SESSIONS (
    START_AT      TIMESTAMP_TZ NOT NULL,
    END_AT        TIMESTAMP_TZ NOT NULL,
    WARM_FRACTION FLOAT DEFAULT 0.33,   -- share of each notebook pool's attendees kept warm at the start
    UPDATED_AT    TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Lab sessions (one per day): when to warm the lab up, settle it and put it to sleep';
GRANT SELECT ON TABLE LAB_SESSIONS TO ROLE HOL_LAB_OPS;

-- the notebook pools' warmth (setup/17 LAB.SET_POOL_WARMTH; an account without it just skips this)
CREATE OR REPLACE PROCEDURE POOL_WARMTH(MODE STRING, FRACTION FLOAT)
RETURNS STRING
LANGUAGE SQL
COMMENT = 'Warm or settle the notebook pools, if this account has multi-user pools'
EXECUTE AS OWNER
AS
$$
BEGIN
    CALL BANKING_HOL.LAB.SET_POOL_WARMTH(:MODE, :FRACTION);
    RETURN 'pools ' || :MODE;
EXCEPTION
    WHEN OTHER THEN RETURN 'pools not changed: ' || LEFT(SQLERRM, 150);
END;
$$;

-- A big room's warmth: the Lab Companion and BANKING_WH sized for the start before anyone arrives.
--   WARM    every app instance running (MIN = MAX of APP_INSTANCES, '2,6' by default; each warms the demo
--           as it starts), and BANKING_WH holding ROOM_WH_CLUSTERS clusters (default 1 per 50 seats)
--   SETTLE  BANKING_WH back to scaling on demand (the app keeps its instances until the lab is over)
--   SLEEP   the app back to MIN..MAX of APP_INSTANCES, BANKING_WH to 1 cluster
-- ALTER doesn't survive an app deploy (it resets to app.yml): deploy before the wake, not after.
CREATE OR REPLACE PROCEDURE ROOM_WARMTH(MODE STRING)
RETURNS STRING
LANGUAGE SQL
COMMENT = 'Size the Lab Companion and BANKING_WH for a room: WARM before the start, SETTLE after it, SLEEP after the lab'
EXECUTE AS OWNER
AS
$$
DECLARE
    inst STRING;
    app_min NUMBER;
    app_max NUMBER;
    seats NUMBER;
    wh NUMBER;
BEGIN
    SELECT COALESCE(MAX(IFF(KEY = 'APP_INSTANCES', VALUE, NULL)), '2,6'),
           COALESCE(MAX(IFF(KEY = 'CAPACITY_ATTENDEES', TRY_TO_NUMBER(VALUE), NULL)), 50),
           MAX(IFF(KEY = 'ROOM_WH_CLUSTERS', TRY_TO_NUMBER(VALUE), NULL))
      INTO :inst, :seats, :wh
      FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY IN ('APP_INSTANCES', 'CAPACITY_ATTENDEES', 'ROOM_WH_CLUSTERS');
    app_min := GREATEST(1, COALESCE(TRY_TO_NUMBER(SPLIT_PART(:inst, ',', 1)), 2));
    app_max := LEAST(10, GREATEST(:app_min, COALESCE(TRY_TO_NUMBER(SPLIT_PART(:inst, ',', 2)), :app_min)));
    wh := LEAST(8, GREATEST(1, COALESCE(:wh, CEIL(:seats / 50))));
    IF (:MODE = 'WARM') THEN
        EXECUTE IMMEDIATE 'ALTER APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION SET MIN_INSTANCES = ' || :app_max || ' MAX_INSTANCES = ' || :app_max;
        EXECUTE IMMEDIATE 'ALTER WAREHOUSE BANKING_WH SET MIN_CLUSTER_COUNT = ' || :wh;
        ALTER WAREHOUSE BANKING_WH RESUME IF SUSPENDED;
        RETURN 'room warm: app ' || :app_max || ' instances, BANKING_WH ' || :wh || ' clusters';
    ELSEIF (:MODE = 'SETTLE') THEN
        ALTER WAREHOUSE BANKING_WH SET MIN_CLUSTER_COUNT = 1;
        RETURN 'room settled: BANKING_WH scales on demand';
    END IF;
    EXECUTE IMMEDIATE 'ALTER APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION SET MIN_INSTANCES = ' || :app_min || ' MAX_INSTANCES = ' || :app_max;
    ALTER WAREHOUSE BANKING_WH SET MIN_CLUSTER_COUNT = 1;
    RETURN 'room asleep: app ' || :app_min || '-' || :app_max || ' instances, BANKING_WH 1 cluster';
EXCEPTION
    WHEN OTHER THEN RETURN 'room not changed: ' || LEFT(SQLERRM, 150);
END;
$$;

CREATE OR REPLACE PROCEDURE WAKE_LAB()
RETURNS STRING
LANGUAGE SQL
COMMENT = 'Resume the Lab Companion app and lab warehouse, keep the app awake for the lab, and warm the notebook pools'
EXECUTE AS OWNER
AS
$$
DECLARE
    fraction FLOAT;
    pools STRING;
    room STRING;
BEGIN
    ALTER APPLICATION SERVICE IF EXISTS BANKING_HOL.LAB.LAB_COMPANION RESUME;
    ALTER APPLICATION SERVICE IF EXISTS BANKING_HOL.LAB.LAB_COMPANION SET AUTO_SUSPEND_SECS = 0;
    ALTER WAREHOUSE IF EXISTS BANKING_WH RESUME IF SUSPENDED;
    -- today's session (or the next one): how much of each pool to keep warm
    SELECT COALESCE(MAX(WARM_FRACTION), 0.33) INTO :fraction FROM BANKING_HOL.LAB.LAB_SESSIONS
        WHERE END_AT >= CURRENT_TIMESTAMP() AND START_AT <= DATEADD('hour', 3, CURRENT_TIMESTAMP());
    CALL BANKING_HOL.LAB.POOL_WARMTH('WARM', :fraction) INTO :pools;
    CALL BANKING_HOL.LAB.ROOM_WARMTH('WARM') INTO :room;
    RETURN 'Lab awake at ' || CURRENT_TIMESTAMP()::STRING || '; ' || pools || '; ' || room;
END;
$$;

CREATE OR REPLACE PROCEDURE SETTLE_LAB()
RETURNS STRING
LANGUAGE SQL
COMMENT = 'After the start of a session: notebook pools back to 1 node and a 1-hour auto-suspend'
EXECUTE AS OWNER
AS
$$
DECLARE
    pools STRING;
    room STRING;
BEGIN
    CALL BANKING_HOL.LAB.POOL_WARMTH('SETTLE', 0) INTO :pools;
    CALL BANKING_HOL.LAB.ROOM_WARMTH('SETTLE') INTO :room;
    RETURN 'Lab settled at ' || CURRENT_TIMESTAMP()::STRING || '; ' || pools || '; ' || room;
END;
$$;

CREATE OR REPLACE PROCEDURE SLEEP_LAB(IDLE_SECS NUMBER DEFAULT 1800)
RETURNS STRING
LANGUAGE SQL
COMMENT = 'After a session: auto-suspend back on for the Lab Companion and the pools, and attendees'' apps suspended'
EXECUTE AS OWNER
AS
$$
DECLARE
    pools STRING;
    apps STRING DEFAULT 'attendee apps not checked';
    room VARIANT;
    sized STRING;
    open_until TIMESTAMP_TZ;
BEGIN
    ALTER APPLICATION SERVICE IF EXISTS BANKING_HOL.LAB.LAB_COMPANION SET AUTO_SUSPEND_SECS = :IDLE_SECS;
    CALL BANKING_HOL.LAB.POOL_WARMTH('SETTLE', 0) INTO :pools;
    CALL BANKING_HOL.LAB.ROOM_WARMTH('SLEEP') INTO :sized;
    -- APP1 apps run on managed compute until suspended: don't leave a room's worth running overnight
    BEGIN
        CALL BANKING_HOL.LAB.ATTENDEE_APPS('SUSPEND');
        apps := 'attendee apps suspended';
    EXCEPTION
        WHEN OTHER THEN apps := 'attendee apps not suspended: ' || LEFT(SQLERRM, 100);
    END;
    -- a room password (setup/17) must not outlive the event: after the last session, attendee seats are disabled,
    -- unless SETUP_CONFIG SEATS_OPEN_UNTIL keeps them open (e.g. a week of access after the event)
    BEGIN
        SELECT MAX(TRY_TO_TIMESTAMP_TZ(VALUE)) INTO :open_until FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'SEATS_OPEN_UNTIL';
        IF (:open_until > CURRENT_TIMESTAMP()) THEN
            room := TO_VARIANT('seats kept open until ' || :open_until::STRING);
        ELSE
            CALL BANKING_HOL.LAB.ROOM_PASSWORD('AFTER_EVENT', '') INTO :room;
        END IF;
    EXCEPTION
        WHEN OTHER THEN room := 'room password not checked';
    END;
    RETURN 'Auto-suspend set to ' || :IDLE_SECS || 's at ' || CURRENT_TIMESTAMP()::STRING || '; ' || pools || '; ' || sized || '; ' || apps || '; room ' || LEFT(COALESCE(room::STRING, ''), 120);
END;
$$;

-- What a scheduled task runs: the step, then the task suspends itself (its cron has a day and month, so it
-- would otherwise fire again next year).
CREATE OR REPLACE PROCEDURE RUN_SCHEDULED(STEP STRING, TASK_NAME STRING)
RETURNS STRING
LANGUAGE SQL
COMMENT = 'Run one scheduled lab step (WAKE, SETTLE or SLEEP), then suspend the task that ran it'
EXECUTE AS OWNER
AS
$$
DECLARE
    result STRING;
BEGIN
    IF (:STEP = 'WAKE') THEN
        CALL BANKING_HOL.LAB.WAKE_LAB() INTO :result;
    ELSEIF (:STEP = 'SETTLE') THEN
        CALL BANKING_HOL.LAB.SETTLE_LAB() INTO :result;
    ELSE
        CALL BANKING_HOL.LAB.SLEEP_LAB() INTO :result;
    END IF;
    EXECUTE IMMEDIATE 'ALTER TASK IF EXISTS BANKING_HOL.LAB.' || :TASK_NAME || ' SUSPEND';
    RETURN result;
END;
$$;

-- Makes the wake, settle and sleep tasks for every future session in LAB_SESSIONS (dropping the old ones).
-- Cron is worked out in UTC, so any input time zone works. The Lab Companion calls this when the
-- facilitator saves the sessions (Facilitator > Admin > Compute).
CREATE OR REPLACE PROCEDURE SCHEDULE_SESSIONS(LEAD_MINUTES NUMBER DEFAULT 20)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Schedule WAKE_LAB, SETTLE_LAB and SLEEP_LAB for each lab session'
EXECUTE AS OWNER
AS
$$
import datetime as dt
import re

SCHEMA = "BANKING_HOL.LAB"
STEPS = (("WAKE", "Warms the lab up before the session"), ("SETTLE", "Pools back to 1 node after the start"),
         ("SLEEP", "Puts the lab to sleep after the session"))


def run(session, lead_minutes):
    lead = int(lead_minutes or 20)
    for r in session.sql(f"SHOW TASKS LIKE 'LAB_%' IN SCHEMA {SCHEMA}").collect():
        if re.fullmatch(r"LAB_(WAKE|SETTLE|SLEEP)_TASK(_\d{8})?", r["name"]):
            session.sql(f"DROP TASK IF EXISTS {SCHEMA}.{r['name']}").collect()
    now = session.sql("SELECT SYSDATE()").collect()[0][0]   # UTC, no time zone
    rows = session.sql(f"SELECT CONVERT_TIMEZONE('UTC', START_AT)::TIMESTAMP_NTZ AS S, CONVERT_TIMEZONE('UTC', END_AT)::TIMESTAMP_NTZ AS E"
                       f" FROM {SCHEMA}.LAB_SESSIONS WHERE END_AT > START_AT ORDER BY START_AT").collect()
    made = []
    for r in rows:
        start, end = r["S"], r["E"]
        times = {"WAKE": start - dt.timedelta(minutes=lead), "SETTLE": min(start + dt.timedelta(minutes=60), end),
                 "SLEEP": end + dt.timedelta(minutes=30)}
        for step, comment in STEPS:
            at = times[step]
            if at <= now + dt.timedelta(minutes=1):
                continue   # already past
            name = f"LAB_{step}_TASK_{start:%Y%m%d}"
            session.sql(f"CREATE OR REPLACE TASK {SCHEMA}.{name} SCHEDULE = 'USING CRON {at.minute} {at.hour} {at.day} {at.month} * UTC'"
                        f" USER_TASK_MANAGED_INITIAL_WAREHOUSE_SIZE = 'XSMALL' COMMENT = '{comment} ({start:%d %b %Y})'"
                        f" AS CALL {SCHEMA}.RUN_SCHEDULED('{step}', '{name}')").collect()
            session.sql(f"ALTER TASK {SCHEMA}.{name} RESUME").collect()
            made.append({"task": name, "step": step, "at_utc": at.strftime("%Y-%m-%d %H:%M")})
    return {"sessions": len(rows), "tasks": made}
$$;

-- One session per day from LAB_START to LAB_END, each from LAB_START's time of day to LAB_END's
-- (DataOps events and provision_account.sh call this with the event times).
CREATE OR REPLACE PROCEDURE SCHEDULE_LAB(LAB_START TIMESTAMP_TZ, LAB_END TIMESTAMP_TZ, LEAD_MINUTES NUMBER DEFAULT 20)
RETURNS STRING
LANGUAGE SQL
COMMENT = 'Make one lab session per day of the event and schedule its wake, settle and sleep'
EXECUTE AS OWNER
AS
$$
DECLARE
    days NUMBER;
    scheduled VARIANT;
BEGIN
    days := GREATEST(0, DATEDIFF('day', :LAB_START::DATE, :LAB_END::DATE));
    DELETE FROM BANKING_HOL.LAB.LAB_SESSIONS;
    INSERT INTO BANKING_HOL.LAB.LAB_SESSIONS (START_AT, END_AT)
        SELECT DATEADD('day', d.SEQ, :LAB_START),
               -- the same day as that start, at LAB_END's time of day (LAB_END itself on the last day)
               DATEADD('day', d.SEQ - :days, :LAB_END)
        FROM (SELECT SEQ4() AS SEQ FROM TABLE(GENERATOR(ROWCOUNT => 60))) d
        WHERE d.SEQ <= :days;
    CALL BANKING_HOL.LAB.SCHEDULE_SESSIONS(:LEAD_MINUTES) INTO :scheduled;
    RETURN 'Sessions: ' || (:days + 1) || '; tasks: ' || ARRAY_SIZE(:scheduled:tasks);
END;
$$;

-- -----------------------------------------------------
-- Schedule this account's lab manually (provision_account.sh does this for you
-- when LAB_START / LAB_END or the DataOps event times are set):
--   CALL BANKING_HOL.LAB.SCHEDULE_LAB('2026-12-01 09:30:00 +00:00'::TIMESTAMP_TZ,
--                                      '2026-12-01 13:30:00 +00:00'::TIMESTAMP_TZ, 30);
--   SHOW TASKS LIKE 'LAB_%' IN SCHEMA BANKING_HOL.LAB;
-- -----------------------------------------------------

-- -----------------------------------------------------
-- Fresh lab content without a redeploy. The Lab Companion reads its use cases from this account's
-- copy of the lab repo (lib/use-cases.ts), so new ones published to GitHub appear here the morning
-- after. The task only fetches the repo; the app picks the file up within 10 minutes.
-- Freeze content for an event (no changes on the day):
--   INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('CONTENT_REFRESH', 'FALSE');
-- -----------------------------------------------------
CREATE FILE FORMAT IF NOT EXISTS BANKING_HOL.LAB.JSON_FILE
    TYPE = JSON STRIP_OUTER_ARRAY = TRUE
    COMMENT = 'Lab Companion: read JSON content files (one row per array entry) from the lab repo';
-- Read any text file from the repo with SQL, one line per row (used by the hol-install skill)
CREATE FILE FORMAT IF NOT EXISTS BANKING_HOL.LAB.READ_TEXT_FILE
    TYPE = CSV FIELD_DELIMITER = NONE ESCAPE_UNENCLOSED_FIELD = NONE
    COMMENT = 'Read a text file from the lab repo one line per row';
GRANT USAGE ON FILE FORMAT BANKING_HOL.LAB.READ_TEXT_FILE TO ROLE HOL_PARTICIPANT;

CREATE OR REPLACE TASK BANKING_HOL.LAB.REFRESH_LAB_CONTENT_TASK
    SCHEDULE = 'USING CRON 0 5 * * * Europe/London'
    USER_TASK_MANAGED_INITIAL_WAREHOUSE_SIZE = 'XSMALL'
    COMMENT = 'Fetches the lab repo each morning and reloads the lab content (BANKING_HOL.CONTENT), so the Lab Companion shows new use cases, modules and clips'
AS EXECUTE IMMEDIATE $$
DECLARE
    refresh BOOLEAN;
BEGIN
    SELECT COALESCE(MAX(TRY_TO_BOOLEAN(VALUE)), TRUE) INTO :refresh
        FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CONTENT_REFRESH';
    IF (NOT refresh) THEN
        RETURN 'Content frozen (CONTENT_REFRESH = FALSE): not fetched';
    END IF;
    ALTER GIT REPOSITORY BANKING_HOL_SETUP.PUBLIC.HOL_REPO FETCH;
    -- modules, steps and clips (setup/16); accounts set up before it only fetch
    BEGIN
        CALL BANKING_HOL.CONTENT.LOAD_CONTENT();
    EXCEPTION
        WHEN OTHER THEN RETURN 'Lab repo fetched; content not loaded: ' || LEFT(SQLERRM, 200);
    END;
    RETURN 'Lab repo fetched and lab content loaded';
END;
$$;
ALTER TASK BANKING_HOL.LAB.REFRESH_LAB_CONTENT_TASK RESUME;
