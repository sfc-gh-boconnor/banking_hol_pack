-- =====================================================
-- BANKING HOL PACK - FACILITATOR SETUP
-- STEP 22: SNOWDAY BUILDER AND QUIZZES
--
-- A facilitator plans the day (or days) in the Lab Companion (Facilitator > Plan your Snowday): labs, breaks,
-- lunch, talks and short quizzes, with times worked out from each block's length. Helpers test it, then it is
-- published: attendees see "Today's agenda" on their home page, and the app can also write the opening slides'
-- agenda, the compute wake and sleep times (LAB.LAB_SESSIONS) and a broadcast message.
--   CONTENT.SNOWDAYS     every save is a new version (like CONTENT.SLIDE_DECKS); at most one is PUBLISHED
--   CONTENT.QUIZZES      questions written with AI from the lab content, approved by the facilitator
--   LAB.QUIZ_RUNS        a quiz started on the day
--   LAB.QUIZ_ANSWERS     one row per attendee per question (first name on the leaderboard, never email)
--   LAB.SNOWDAY_TESTS    helpers' Works / Problem notes per block
--
-- Only the Lab Companion writes these tables, as HOL_ADMIN; attendees reach them through the app's routes.
-- Run as ACCOUNTADMIN after 21_onboarding.sql. Safe to re-run: nothing is dropped.
-- =====================================================

USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;

CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.SNOWDAYS (
    SNOWDAY_ID VARCHAR(40) NOT NULL,
    VERSION    NUMBER NOT NULL,
    SPEC       VARIANT,
    STATUS     VARCHAR(20) NOT NULL,      -- DRAFT, TESTING, PUBLISHED, RETIRED
    NOTE       VARCHAR(500),
    CREATED_BY VARCHAR(255),
    CREATED_AT TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Snowday builder: the facilitator''s agenda, one row per saved version';

CREATE TABLE IF NOT EXISTS BANKING_HOL.CONTENT.QUIZZES (
    QUIZ_ID    VARCHAR(40) NOT NULL,
    SPEC       VARIANT,                   -- { title, questions: [{ q, options[4], answer, explain, module }] }
    APPROVED   BOOLEAN DEFAULT FALSE,
    CREATED_BY VARCHAR(255),
    UPDATED_AT TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Snowday quizzes: questions written from lab content, approved by a facilitator before attendees see them';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.QUIZ_RUNS (
    RUN_ID     VARCHAR(40) NOT NULL,
    QUIZ_ID    VARCHAR(40) NOT NULL,
    STATUS     VARCHAR(10) NOT NULL,      -- OPEN, CLOSED
    STARTED_BY VARCHAR(255),
    STARTED_AT TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    CLOSED_AT  TIMESTAMP_LTZ
) COMMENT = 'Snowday quizzes started on the day';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.QUIZ_ANSWERS (
    RUN_ID    VARCHAR(40) NOT NULL,
    USER_NAME VARCHAR(255) NOT NULL,
    QUESTION  NUMBER NOT NULL,
    CHOICE    NUMBER,
    CORRECT   BOOLEAN,
    MS        NUMBER,                     -- time to answer, for the tie-break
    AT        TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Snowday quiz answers, one per attendee per question';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.SNOWDAY_TESTS (
    SNOWDAY_ID VARCHAR(40) NOT NULL,
    VERSION    NUMBER,
    BLOCK_KEY  VARCHAR(40) NOT NULL,
    USER_NAME  VARCHAR(255) NOT NULL,
    RESULT     VARCHAR(10) NOT NULL,      -- OK, ISSUE
    NOTE       VARCHAR(500),
    AT         TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Snowday builder: helpers'' test results per block';
