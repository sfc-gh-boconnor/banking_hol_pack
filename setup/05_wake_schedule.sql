-- =====================================================
-- BANKING HOL PACK - FACILITATOR SETUP
-- STEP 05: WAKE THE LAB COMPANION BEFORE THE LAB STARTS
--
-- Lab accounts are provisioned days in advance and the Lab Companion app
-- (and warehouse) may be suspended by then. This creates:
--   WAKE_LAB()                      resume app + warehouse, disable auto-suspend
--   SLEEP_LAB()                     re-enable auto-suspend after the lab
--   SCHEDULE_LAB(start, end, lead)  serverless tasks that call them on time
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

CREATE OR REPLACE PROCEDURE WAKE_LAB()
RETURNS STRING
LANGUAGE SQL
COMMENT = 'Resume the Lab Companion app and lab warehouse, and keep the app awake for the lab'
EXECUTE AS OWNER
AS
$$
BEGIN
    ALTER APPLICATION SERVICE IF EXISTS BANKING_HOL.LAB.LAB_COMPANION RESUME;
    ALTER APPLICATION SERVICE IF EXISTS BANKING_HOL.LAB.LAB_COMPANION SET AUTO_SUSPEND_SECS = 0;
    ALTER WAREHOUSE IF EXISTS BANKING_WH RESUME IF SUSPENDED;
    RETURN 'Lab awake at ' || CURRENT_TIMESTAMP()::STRING;
END;
$$;

CREATE OR REPLACE PROCEDURE SLEEP_LAB(IDLE_SECS NUMBER DEFAULT 1800)
RETURNS STRING
LANGUAGE SQL
COMMENT = 'Re-enable auto-suspend on the Lab Companion app after the lab'
EXECUTE AS OWNER
AS
$$
BEGIN
    ALTER APPLICATION SERVICE IF EXISTS BANKING_HOL.LAB.LAB_COMPANION SET AUTO_SUSPEND_SECS = :IDLE_SECS;
    -- The cron has day + month, so it would fire again next year: suspend both tasks
    ALTER TASK IF EXISTS BANKING_HOL.LAB.LAB_WAKE_TASK SUSPEND;
    ALTER TASK IF EXISTS BANKING_HOL.LAB.LAB_SLEEP_TASK SUSPEND;
    RETURN 'Auto-suspend set to ' || :IDLE_SECS || 's at ' || CURRENT_TIMESTAMP()::STRING;
END;
$$;

-- Creates two one-shot serverless tasks from the event times.
-- Cron is computed in UTC, so any input time zone works.
CREATE OR REPLACE PROCEDURE SCHEDULE_LAB(LAB_START TIMESTAMP_TZ, LAB_END TIMESTAMP_TZ, LEAD_MINUTES NUMBER DEFAULT 30)
RETURNS STRING
LANGUAGE SQL
COMMENT = 'Schedule WAKE_LAB before the lab and SLEEP_LAB after it'
EXECUTE AS OWNER
AS
$$
DECLARE
    wake_at TIMESTAMP_NTZ;
    sleep_at TIMESTAMP_NTZ;
    wake_cron STRING;
    sleep_cron STRING;
BEGIN
    wake_at  := CONVERT_TIMEZONE('UTC', DATEADD('minute', -1 * :LEAD_MINUTES, :LAB_START))::TIMESTAMP_NTZ;
    sleep_at := CONVERT_TIMEZONE('UTC', DATEADD('minute', 30, :LAB_END))::TIMESTAMP_NTZ;
    wake_cron  := 'USING CRON ' || MINUTE(wake_at)  || ' ' || HOUR(wake_at)  || ' ' || DAY(wake_at)  || ' ' || MONTH(wake_at)  || ' * UTC';
    sleep_cron := 'USING CRON ' || MINUTE(sleep_at) || ' ' || HOUR(sleep_at) || ' ' || DAY(sleep_at) || ' ' || MONTH(sleep_at) || ' * UTC';

    EXECUTE IMMEDIATE 'CREATE OR REPLACE TASK BANKING_HOL.LAB.LAB_WAKE_TASK
        SCHEDULE = ''' || wake_cron || '''
        USER_TASK_MANAGED_INITIAL_WAREHOUSE_SIZE = ''XSMALL''
        COMMENT = ''Wakes the Lab Companion ' || :LEAD_MINUTES || ' min before the lab''
        AS CALL BANKING_HOL.LAB.WAKE_LAB()';
    EXECUTE IMMEDIATE 'CREATE OR REPLACE TASK BANKING_HOL.LAB.LAB_SLEEP_TASK
        SCHEDULE = ''' || sleep_cron || '''
        USER_TASK_MANAGED_INITIAL_WAREHOUSE_SIZE = ''XSMALL''
        COMMENT = ''Re-enables auto-suspend 30 min after the lab''
        AS CALL BANKING_HOL.LAB.SLEEP_LAB()';
    ALTER TASK BANKING_HOL.LAB.LAB_WAKE_TASK RESUME;
    ALTER TASK BANKING_HOL.LAB.LAB_SLEEP_TASK RESUME;

    RETURN 'Wake ' || wake_at::STRING || ' UTC (' || wake_cron || '), sleep ' || sleep_at::STRING || ' UTC';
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
