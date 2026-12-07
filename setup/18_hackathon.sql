-- =====================================================
-- BANKING HOL PACK - FACILITATOR SETUP
-- STEP 18: HACKATHON MODE
--
-- The same account and banking data, run as a team hackathon instead of a walk-through of modules.
-- Hackathon is a flavour on top of the multi-user lab (step 17), not a new lab mode:
--   SETUP_CONFIG LAB_FLAVOUR = LAB (default) or HACKATHON. HACKATHON needs LAB_MODE = MULTI.
--
-- What it adds:
--   * Teams. Each team gets a shared database TEAM_<TEAM> and a role HOL_T_<TEAM>; every member's own role
--     (HOL_U_<USER>) holds the team role, so a member builds in their own LAB_<USER> or in the team's database.
--   * Team leaders (add members, pick the brief) and judges (role HOL_JUDGE: read every team database, score).
--   * A library of banking briefs (LAB.HACK_BRIEFS). Teams pick one, or write their own.
--   * Judging that the facilitator configures: criteria, weights, deadline, blind judging, leaderboard release.
--   * Mentor agents and team export are in 18b and 18c.
--
-- Everything is stored in BANKING_HOL.LAB with a HACK_ prefix. The procedures are owned by HOL_LAB_OPS (like
-- step 17), so people only ever call a procedure; the views filter on CURRENT_USER() so nobody sees more than
-- their own team (judges, helpers and the facilitator see every team).
--
-- Run as ACCOUNTADMIN after 17_multi_user.sql. Safe to re-run: tables and settings keep their rows; procedures
-- and views are replaced. Briefs and criteria are seeded once and never overwritten, so facilitator edits stay.
-- =====================================================

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE BANKING_WH;

CREATE ROLE IF NOT EXISTS HOL_JUDGE COMMENT = 'Banking HOL hackathon: judges. Read every team database, score teams, no write access';
GRANT ROLE HOL_JUDGE TO ROLE HOL_ADMIN;
GRANT ROLE HOL_JUDGE TO ROLE HOL_LAB_OPS;
GRANT USAGE ON DATABASE BANKING_HOL TO ROLE HOL_JUDGE;
GRANT USAGE ON SCHEMA BANKING_HOL.LAB TO ROLE HOL_JUDGE;
GRANT USAGE ON WAREHOUSE BANKING_WH TO ROLE HOL_JUDGE;
GRANT USAGE ON DATABASE BANKING_HOL TO ROLE HOL_HELPER;
GRANT USAGE ON SCHEMA BANKING_HOL.LAB TO ROLE HOL_HELPER;

-- the mentor agents live in SNOWFLAKE_INTELLIGENCE.AGENTS (18b); HOL_LAB_OPS creates them, then hands them to the team
GRANT CREATE AGENT ON SCHEMA SNOWFLAKE_INTELLIGENCE.AGENTS TO ROLE HOL_LAB_OPS;

USE ROLE HOL_ADMIN;

-- -----------------------------------------------------
-- Tables
-- -----------------------------------------------------
CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_TEAMS (
    TEAM_KEY        VARCHAR NOT NULL,   -- upper case, letters digits and underscore
    TEAM_NAME       VARCHAR,
    TEAM_ROLE       VARCHAR,            -- HOL_T_<TEAM_KEY>
    TEAM_DB         VARCHAR,            -- TEAM_<TEAM_KEY>
    BRIEF_ID        VARCHAR,            -- the library brief they picked (NULL = their own)
    CUSTOM_TITLE    VARCHAR,
    CUSTOM_SUMMARY  VARCHAR,
    MENTOR_AGENT    VARCHAR,            -- SNOWFLAKE_INTELLIGENCE.AGENTS.HACK_MENTOR_<TEAM_KEY>
    CREATED_AT      TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    CREATED_BY      VARCHAR
) COMMENT = 'Hackathon: one row per team';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_MEMBERS (
    USER_NAME   VARCHAR NOT NULL,
    TEAM_KEY    VARCHAR,                -- NULL for a judge
    IS_LEADER   BOOLEAN DEFAULT FALSE,
    IS_JUDGE    BOOLEAN DEFAULT FALSE,
    SKILLS      VARCHAR,                -- what they bring (their own words); the mentor reads these
    SUPERPOWER  VARCHAR,
    ROLE_PREF   VARCHAR,
    ABOUT       VARCHAR,
    JOINED_AT   TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Hackathon: team members and judges, with the profile each member chose to share';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_BRIEFS (
    BRIEF_ID           VARCHAR NOT NULL,
    TITLE              VARCHAR,
    PERSONA            VARCHAR,
    TRACK              VARCHAR,
    PITCH              VARCHAR,
    DATA_TO_USE        VARCHAR,
    SUGGESTED_MODULES  VARCHAR,         -- comma separated module codes: the Starter kit uses these
    STRETCH            VARCHAR,
    REGULATORY_ANGLE   VARCHAR,
    DIFFICULTY         VARCHAR,         -- Starter, Core, Stretch
    ACTIVE             BOOLEAN DEFAULT TRUE,
    ORDER_NO           INTEGER
) COMMENT = 'Hackathon: the library of banking briefs teams can pick from. The facilitator edits or switches them off';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_CRITERIA (
    CRITERION    VARCHAR NOT NULL,
    LABEL        VARCHAR,
    DESCRIPTION  VARCHAR,
    MAX_SCORE    FLOAT DEFAULT 10,
    WEIGHT       FLOAT DEFAULT 1,
    ACTIVE       BOOLEAN DEFAULT TRUE,
    ORDER_NO     INTEGER
) COMMENT = 'Hackathon: what judges score, out of MAX_SCORE, and how much each counts (WEIGHT)';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_SETTINGS (
    KEY         VARCHAR NOT NULL,
    VALUE       VARCHAR,
    UPDATED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    UPDATED_BY  VARCHAR
) COMMENT = 'Hackathon: facilitator settings (SET_HACK_SETTING)';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_JUDGE_ASSIGNMENTS (
    JUDGE     VARCHAR NOT NULL,
    TEAM_KEY  VARCHAR NOT NULL
) COMMENT = 'Hackathon: optional. A judge with no rows scores every team; with rows, only these teams';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_SCORES (
    TEAM_KEY   VARCHAR NOT NULL,
    JUDGE      VARCHAR NOT NULL,
    CRITERION  VARCHAR NOT NULL,
    SCORE      FLOAT,
    COMMENT    VARCHAR,
    SCORED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Hackathon: one row per judge, team and criterion (a rescore replaces it)';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_SUBMISSIONS (
    TEAM_KEY      VARCHAR NOT NULL,
    TITLE         VARCHAR,
    SUMMARY       VARCHAR,
    DEMO_URL      VARCHAR,
    LINK          VARCHAR,
    SUBMITTED_BY  VARCHAR,
    SUBMITTED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Hackathon: each team''s project (one row per team; a resubmit replaces it)';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_MENTOR_NOTES (
    NOTE_ID   VARCHAR DEFAULT UUID_STRING(),
    BRIEF_ID  VARCHAR,                  -- NULL = every team
    TOPIC     VARCHAR,
    NOTE      VARCHAR,
    ACTIVE    BOOLEAN DEFAULT TRUE
) COMMENT = 'Hackathon: house rules and hints the facilitator wants every mentor agent to know';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_TEAM_OBJECTS (
    TEAM_KEY      VARCHAR NOT NULL,
    OBJECT_TYPE   VARCHAR,
    SCHEMA_NAME   VARCHAR,
    OBJECT_NAME   VARCHAR,
    ROW_COUNT     NUMBER,
    REFRESHED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Hackathon: what each team has built in its team database (a snapshot, REFRESH_TEAM_OBJECTS)';

CREATE TABLE IF NOT EXISTS BANKING_HOL.LAB.HACK_EXPORTS (
    EXPORT_ID     VARCHAR DEFAULT UUID_STRING(),
    TEAM_KEY      VARCHAR,
    REQUESTED_BY  VARCHAR,
    TARGET_DB     VARCHAR,
    SOURCE_DB     VARCHAR,
    STAGE_PATH    VARCHAR,
    STATUS        VARCHAR,              -- RUNNING, READY, FAILED
    FILES         VARIANT,
    MESSAGE       VARCHAR,
    REQUESTED_AT  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
    FINISHED_AT   TIMESTAMP_LTZ
) COMMENT = 'Hackathon: each export of a team''s work (18c)';

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_TEAMS TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_MEMBERS TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_BRIEFS TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_CRITERIA TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_SETTINGS TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_JUDGE_ASSIGNMENTS TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_SCORES TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_SUBMISSIONS TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_MENTOR_NOTES TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_TEAM_OBJECTS TO ROLE HOL_LAB_OPS;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE BANKING_HOL.LAB.HACK_EXPORTS TO ROLE HOL_LAB_OPS;

-- -----------------------------------------------------
-- Defaults (seeded once, never overwritten, so the facilitator's edits stay)
-- -----------------------------------------------------
MERGE INTO BANKING_HOL.LAB.HACK_SETTINGS t
USING (SELECT * FROM VALUES
    ('SUBMISSIONS_OPEN',        'TRUE'),
    ('SUBMISSION_DEADLINE',     ''),           -- ISO timestamp (UTC); empty = no deadline
    ('LEADERBOARD_VISIBLE',     'FALSE'),
    ('BLIND_JUDGING',           'FALSE'),      -- judges see team names but not member names
    ('SHOW_JUDGE_COMMENTS',     'FALSE'),      -- teams see judges' comments once the leaderboard is released
    ('SCORES_VISIBLE_TO_JUDGES','OWN'),        -- OWN: a judge sees only their scores. ALL: every judge's
    ('TEAM_MAX_SIZE',           '6'),
    ('MENTOR_SEES_OTHER_TEAMS', 'TRUE'),       -- the mentor knows each other team's brief (summary only)
    ('EXPORT_SAMPLE_ROWS',      '10000')       -- rows per table in a team export (18c)
    AS v(KEY, VALUE)) s ON t.KEY = s.KEY
WHEN NOT MATCHED THEN INSERT (KEY, VALUE, UPDATED_BY) VALUES (s.KEY, s.VALUE, 'setup');

MERGE INTO BANKING_HOL.LAB.HACK_CRITERIA t
USING (SELECT * FROM VALUES
    ('IMPACT',      'Business impact',               'Does it solve a real problem for a bank, its customers or its colleagues, and could you size the value?', 10, 1.5, 1),
    ('AI',          'Use of Snowflake AI',           'Are Cortex AI, agents, search or models used where they genuinely help, not bolted on?',               10, 1.5, 2),
    ('GOVERNANCE',  'Risk, governance and compliance','Is personal data protected, is there an audit trail, and is a human in the loop where it matters?',       10, 1.0, 3),
    ('TECHNICAL',   'Technical quality',             'Is it built on governed data, does it run, is it well structured and repeatable?',                      10, 1.0, 4),
    ('EXPERIENCE',  'Customer or colleague experience','Would the person it is for actually use it? Is it clear and fast?',                                  10, 1.0, 5),
    ('PRESENTATION','Presentation',                  'A clear story, a live demo and honest next steps.',                                                     10, 0.5, 6)
    AS v(CRITERION, LABEL, DESCRIPTION, MAX_SCORE, WEIGHT, ORDER_NO)) s ON t.CRITERION = s.CRITERION
WHEN NOT MATCHED THEN INSERT (CRITERION, LABEL, DESCRIPTION, MAX_SCORE, WEIGHT, ACTIVE, ORDER_NO)
    VALUES (s.CRITERION, s.LABEL, s.DESCRIPTION, s.MAX_SCORE, s.WEIGHT, TRUE, s.ORDER_NO);

-- The briefs only name objects that this lab builds. Module codes are the Lab Companion's.
MERGE INTO BANKING_HOL.LAB.HACK_BRIEFS t
USING (SELECT * FROM VALUES
    ('APP_SCAM', 'Stop APP scams before the money leaves', 'Fraud operations analyst', 'Financial crime',
     'A customer is about to send a large payment to a new payee after a convincing call. Build something that spots the pattern in time, explains why in plain English, and gives the investigator the evidence to act, or to hold and call the customer.',
     'BANKING_HOL.RAW_DATA: RB_CUSTOMERS, RB_ACCOUNTS, RB_CALL_TRANSCRIPTS, RB_EMAILS, RB_DISPUTES, RB_EVIDENCE. Semantic view BANKING_HOL.APPS.SV_FRAUD_INVESTIGATIONS.',
     'APP0,APP1,AI4,AI5,DS2',
     'Score the payment before release and show the top three reasons; add a "call the customer" script written for a vulnerable customer.',
     'UK mandatory reimbursement for APP fraud (Payment Systems Regulator). Fast, explainable decisions matter.', 'Core', 1),
    ('VULNERABLE', 'Spot vulnerable customers before they complain', 'Customer experience lead', 'Customer outcomes',
     'Calls, emails and complaints hold signs that a customer is struggling: bereavement, job loss, health, confusion. Find them early, route them to the right support, and prove you did not mishandle personal data.',
     'BANKING_HOL.RAW_DATA: RB_CALL_TRANSCRIPTS, RB_EMAILS, RB_COMPLAINTS, RB_CUSTOMERS.',
     'DA1,AI4,AI5,GOV1,GOV5',
     'Mask sensitive health details for most roles but let a specialist team see them, and show who looked.',
     'FCA Consumer Duty: good outcomes for customers in vulnerable circumstances.', 'Starter', 2),
    ('PAYMENTS_SLA', 'Predict and prevent payment SLA breaches', 'Payments operations manager', 'Operations',
     'Payments that run slow or fail turn into client complaints and regulatory risk. Predict which payments or schemes are heading for an SLA breach, and give the operations team an assistant that explains what to do next.',
     'BANKING_HOL.RAW_DATA: PAYMENTS, PAYMENT_SCHEMES, ERROR_CODES, OPERATIONAL_ALERTS. BANKING_HOL.AUDIT_PACK.PAYMENT_SLA_DAILY. Semantic views SV_PAYMENTS_OPS and SV_PAYMENTS_AUDIT.',
     'DE2,DE3,OPS1,OPS2,OPS4',
     'Alert the right team in near real time and show impact against the firm''s impact tolerance.',
     'Operational resilience: staying inside impact tolerances for important business services.', 'Core', 3),
    ('RM_COPILOT', 'A Client 360 co-pilot for every relationship manager', 'Relationship manager', 'Client experience',
     'An RM has ten minutes before a client call. Build the agent that already knows the client: payment health, feedback, open alerts, and what to raise first.',
     'BANKING_HOL.RAW_DATA: CUSTOMERS, ACCOUNTS, CUSTOMER_FEEDBACK, PAYMENTS. Semantic view BANKING_HOL.ANALYTICS.SV_CLIENT_360.',
     'DA2,AI1,AI2,OPS1',
     'Expose it as an MCP tool so any AI client can call it, with the same governance.',
     'Know your client, and keeping every answer inside the governance boundary.', 'Starter', 4),
    ('SAR_DRAFTER', 'Draft a suspicious activity report with an evidence trail', 'Financial crime investigator', 'Financial crime',
     'Investigators spend hours writing up cases. Draft the narrative from the case evidence, cite every fact back to its source, and keep a human in the loop for sign-off.',
     'BANKING_HOL.RAW_DATA: RB_EVIDENCE, RB_CALL_TRANSCRIPTS, RB_EMAILS, RB_DISPUTES. Semantic view BANKING_HOL.APPS.SV_FRAUD_INVESTIGATIONS.',
     'AI4,AI5,APP1,GOV2',
     'Show lineage from each sentence to the source record, and log who approved it.',
     'The suspicious activity reporting regime: accurate, timely, auditable.', 'Stretch', 5),
    ('ATTRITION_RESCUE', 'Rescue the customers about to leave', 'Retail retention lead', 'Retail',
     'Know who is likely to leave, what they are worth, and what offer is fair. Use the churn scores and margin predictions to build a retention desk the team can act on today.',
     'BANKING_HOL.RAW_DATA.RB_CUSTOMERS. BANKING_HOL.ML_REFERENCE: RB_ATTRITION_SCORES, RB_CUSTOMER_PREDICTIONS. Models RB_ATTRITION_MODEL and RB_MARGIN_MODEL. Semantic view SV_CUSTOMER_VALUE.',
     'DS1,DS4,DA5,DA6',
     'Check the offers are fair across customer groups and explain each recommendation.',
     'Consumer Duty fair value, and fairness of model-driven offers.', 'Core', 6),
    ('BRANCH_NETWORK', 'Reshape the branch network without cutting off customers', 'Head of distribution', 'Retail',
     'Branches cost money, and closing the wrong one cuts off the most valuable and least mobile customers. Build the view that shows what a closure really costs, and who it would leave behind.',
     'BANKING_HOL.RETAIL: BRANCHES, ATMS, BRANCH_VISITS, BRANCH_ISOCHRONES, BRANCH_CELL_TRAVEL. Semantic view SV_BRANCH_NETWORK.',
     'DA3,DA4',
     'Add a map and a what-if for closing, merging or moving a branch.',
     'Access to cash and treating customers fairly when services change.', 'Starter', 7),
    ('MODEL_RISK', 'An AI and model risk cockpit', 'Model risk and governance lead', 'Governance',
     'Every model and AI call in the bank needs an owner, a purpose, evidence and a trace. Build the cockpit that shows what is in use, who used what, and whether the evidence is current.',
     'BANKING_HOL.ML_REFERENCE: MODEL_VERSIONS, EXPERIMENT_RUNS, RB_ATTRITION_SCORES. The AI Gateway trace and usage views from GOV3.',
     'GOV2,GOV3,GOV5,DS3',
     'Flag a model whose evidence is out of date and draft the review pack.',
     'PRA SS1/23 model risk management principles, and AI governance.', 'Stretch', 8)
    AS v(BRIEF_ID, TITLE, PERSONA, TRACK, PITCH, DATA_TO_USE, SUGGESTED_MODULES, STRETCH, REGULATORY_ANGLE, DIFFICULTY, ORDER_NO)) s
ON t.BRIEF_ID = s.BRIEF_ID
WHEN NOT MATCHED THEN INSERT (BRIEF_ID, TITLE, PERSONA, TRACK, PITCH, DATA_TO_USE, SUGGESTED_MODULES, STRETCH, REGULATORY_ANGLE, DIFFICULTY, ACTIVE, ORDER_NO)
    VALUES (s.BRIEF_ID, s.TITLE, s.PERSONA, s.TRACK, s.PITCH, s.DATA_TO_USE, s.SUGGESTED_MODULES, s.STRETCH, s.REGULATORY_ANGLE, s.DIFFICULTY, TRUE, s.ORDER_NO);

MERGE INTO BANKING_HOL.LAB.HACK_MENTOR_NOTES t
USING (SELECT * FROM VALUES
    ('House rules', 'All data in this lab is synthetic. Teams may use any BANKING_HOL data but must never paste real customer data into a prompt.'),
    ('Show your working', 'Judges reward a working demo on governed data over a slide deck. Tell teams to decide early what they will demo live.'),
    ('Stuck?', 'If a team has been stuck for more than ten minutes they should raise a hand in the Lab Companion so a human helper can come over.')
    AS v(TOPIC, NOTE)) s ON t.TOPIC = s.TOPIC
WHEN NOT MATCHED THEN INSERT (TOPIC, NOTE) VALUES (s.TOPIC, s.NOTE);

-- -----------------------------------------------------
-- Views. Owner's rights and filtered on the caller, so the app needs no checks of its own.
--   A team sees its own rows. Judges, helpers and the facilitator (HOL_ADMIN) see every team.
-- -----------------------------------------------------
CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_ME AS
SELECT UPPER(CURRENT_USER()) AS USER_NAME,
       m.TEAM_KEY, t.TEAM_NAME, t.TEAM_DB, t.TEAM_ROLE,
       COALESCE(m.IS_LEADER, FALSE) AS IS_LEADER,
       COALESCE(m.IS_JUDGE, FALSE) AS IS_JUDGE,
       COALESCE(a.IS_HELPER, FALSE) AS IS_HELPER,
       IS_ROLE_IN_SESSION('HOL_ADMIN') AS IS_ADMIN,
       COALESCE((SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_FLAVOUR'), 'LAB') AS FLAVOUR
FROM (SELECT 1 AS X) x
LEFT JOIN BANKING_HOL.LAB.HACK_MEMBERS m ON m.USER_NAME = UPPER(CURRENT_USER())
LEFT JOIN BANKING_HOL.LAB.HACK_TEAMS t ON t.TEAM_KEY = m.TEAM_KEY
LEFT JOIN BANKING_HOL.LAB.ATTENDEES a ON a.USER_NAME = UPPER(CURRENT_USER());

CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_SETTINGS_V AS
SELECT KEY, VALUE FROM BANKING_HOL.LAB.HACK_SETTINGS;

CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_BRIEFS_V AS
SELECT BRIEF_ID, TITLE, PERSONA, TRACK, PITCH, DATA_TO_USE, SUGGESTED_MODULES, STRETCH, REGULATORY_ANGLE, DIFFICULTY, ORDER_NO
FROM BANKING_HOL.LAB.HACK_BRIEFS WHERE ACTIVE;

CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_CRITERIA_V AS
SELECT CRITERION, LABEL, DESCRIPTION, MAX_SCORE, WEIGHT, ORDER_NO FROM BANKING_HOL.LAB.HACK_CRITERIA WHERE ACTIVE;

CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_TEAM_V AS
SELECT t.TEAM_KEY, t.TEAM_NAME, t.TEAM_DB, t.TEAM_ROLE, t.BRIEF_ID,
       COALESCE(b.TITLE, t.CUSTOM_TITLE) AS BRIEF_TITLE, COALESCE(b.PITCH, t.CUSTOM_SUMMARY) AS BRIEF_SUMMARY,
       b.TRACK, b.SUGGESTED_MODULES, t.MENTOR_AGENT,
       (SELECT COUNT(*) FROM BANKING_HOL.LAB.HACK_MEMBERS m WHERE m.TEAM_KEY = t.TEAM_KEY) AS MEMBERS
FROM BANKING_HOL.LAB.HACK_TEAMS t
LEFT JOIN BANKING_HOL.LAB.HACK_BRIEFS b ON b.BRIEF_ID = t.BRIEF_ID
WHERE EXISTS (SELECT 1 FROM BANKING_HOL.LAB.HACK_ME me WHERE me.IS_ADMIN OR me.IS_JUDGE OR me.IS_HELPER OR me.TEAM_KEY = t.TEAM_KEY);

CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_ROSTER_V AS
SELECT m.TEAM_KEY, t.TEAM_NAME,
       IFF(s.BLIND AND me.IS_JUDGE AND NOT me.IS_ADMIN, 'Hidden', m.USER_NAME) AS USER_NAME,
       IFF(s.BLIND AND me.IS_JUDGE AND NOT me.IS_ADMIN, 'Hidden', TRIM(COALESCE(a.FIRST_NAME, '') || ' ' || COALESCE(a.LAST_NAME, ''))) AS FULL_NAME,
       m.IS_LEADER, m.SKILLS, m.SUPERPOWER, m.ROLE_PREF, m.ABOUT
FROM BANKING_HOL.LAB.HACK_MEMBERS m
JOIN BANKING_HOL.LAB.HACK_TEAMS t ON t.TEAM_KEY = m.TEAM_KEY
LEFT JOIN BANKING_HOL.LAB.ATTENDEES a ON a.USER_NAME = m.USER_NAME
CROSS JOIN BANKING_HOL.LAB.HACK_ME me
CROSS JOIN (SELECT COALESCE(MAX(VALUE) = 'TRUE', FALSE) AS BLIND FROM BANKING_HOL.LAB.HACK_SETTINGS WHERE KEY = 'BLIND_JUDGING') s
WHERE me.IS_ADMIN OR me.IS_JUDGE OR me.IS_HELPER OR me.TEAM_KEY = m.TEAM_KEY;

CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_SUBMISSIONS_V AS
SELECT s.TEAM_KEY, t.TEAM_NAME, s.TITLE, s.SUMMARY, s.DEMO_URL, s.LINK, s.SUBMITTED_BY, s.SUBMITTED_AT,
       COALESCE(b.TITLE, t.CUSTOM_TITLE) AS BRIEF_TITLE
FROM BANKING_HOL.LAB.HACK_SUBMISSIONS s
JOIN BANKING_HOL.LAB.HACK_TEAMS t ON t.TEAM_KEY = s.TEAM_KEY
LEFT JOIN BANKING_HOL.LAB.HACK_BRIEFS b ON b.BRIEF_ID = t.BRIEF_ID
WHERE EXISTS (SELECT 1 FROM BANKING_HOL.LAB.HACK_ME me WHERE me.IS_ADMIN OR me.IS_JUDGE OR me.IS_HELPER OR me.TEAM_KEY = s.TEAM_KEY);

-- a judge's own scores (or every judge's, when the facilitator allows it); the facilitator sees all
CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_SCORE_DETAIL AS
SELECT sc.TEAM_KEY, t.TEAM_NAME, sc.JUDGE, sc.CRITERION, c.LABEL, sc.SCORE, c.MAX_SCORE, sc.COMMENT, sc.SCORED_AT
FROM BANKING_HOL.LAB.HACK_SCORES sc
JOIN BANKING_HOL.LAB.HACK_TEAMS t ON t.TEAM_KEY = sc.TEAM_KEY
JOIN BANKING_HOL.LAB.HACK_CRITERIA c ON c.CRITERION = sc.CRITERION
CROSS JOIN BANKING_HOL.LAB.HACK_ME me
WHERE me.IS_ADMIN
   OR (me.IS_JUDGE AND (sc.JUDGE = me.USER_NAME
        OR COALESCE((SELECT MAX(VALUE) FROM BANKING_HOL.LAB.HACK_SETTINGS WHERE KEY = 'SCORES_VISIBLE_TO_JUDGES'), 'OWN') = 'ALL'))
   OR (me.TEAM_KEY = sc.TEAM_KEY AND COALESCE((SELECT MAX(VALUE) FROM BANKING_HOL.LAB.HACK_SETTINGS WHERE KEY = 'LEADERBOARD_VISIBLE'), 'FALSE') = 'TRUE'
        AND COALESCE((SELECT MAX(VALUE) FROM BANKING_HOL.LAB.HACK_SETTINGS WHERE KEY = 'SHOW_JUDGE_COMMENTS'), 'FALSE') = 'TRUE');

-- weighted score out of 100: each criterion's score averaged over judges, then weighted; an unscored criterion counts as zero
CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_LEADERBOARD AS
WITH per AS (
    SELECT s.TEAM_KEY, s.CRITERION, AVG(s.SCORE) AS AVG_SCORE, COUNT(DISTINCT s.JUDGE) AS JUDGES
    FROM BANKING_HOL.LAB.HACK_SCORES s GROUP BY 1, 2
), agg AS (
    SELECT p.TEAM_KEY, SUM(c.WEIGHT * p.AVG_SCORE / NULLIF(c.MAX_SCORE, 0)) AS WEIGHTED, COUNT(*) AS CRITERIA_SCORED, MAX(p.JUDGES) AS JUDGES
    FROM per p JOIN BANKING_HOL.LAB.HACK_CRITERIA c ON c.CRITERION = p.CRITERION AND c.ACTIVE GROUP BY 1
), tot AS (
    SELECT SUM(WEIGHT) AS W, COUNT(*) AS N FROM BANKING_HOL.LAB.HACK_CRITERIA WHERE ACTIVE
), rows_ AS (
    SELECT t.TEAM_KEY, t.TEAM_NAME,
           ROUND(100 * COALESCE(a.WEIGHTED, 0) / NULLIF(tot.W, 0), 1) AS SCORE_OUT_OF_100,
           COALESCE(a.CRITERIA_SCORED, 0) AS CRITERIA_SCORED, tot.N AS CRITERIA_TOTAL, COALESCE(a.JUDGES, 0) AS JUDGES
    FROM BANKING_HOL.LAB.HACK_TEAMS t CROSS JOIN tot LEFT JOIN agg a ON a.TEAM_KEY = t.TEAM_KEY
)
SELECT RANK() OVER (ORDER BY r.SCORE_OUT_OF_100 DESC) AS POSITION, r.TEAM_NAME, r.SCORE_OUT_OF_100, r.CRITERIA_SCORED, r.CRITERIA_TOTAL, r.JUDGES
FROM rows_ r
WHERE EXISTS (SELECT 1 FROM BANKING_HOL.LAB.HACK_ME me WHERE me.IS_ADMIN OR me.IS_JUDGE OR me.IS_HELPER)
   OR COALESCE((SELECT MAX(VALUE) FROM BANKING_HOL.LAB.HACK_SETTINGS WHERE KEY = 'LEADERBOARD_VISIBLE'), 'FALSE') = 'TRUE';

-- how far each member has got in the lab, from the Lab Companion's check results
CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_PROGRESS_V AS
SELECT m.TEAM_KEY, m.USER_NAME, COUNT(DISTINCT IFF(p.PASSED, p.CHECK_ID, NULL)) AS CHECKS_PASSED,
       LISTAGG(DISTINCT IFF(p.PASSED, p.MODULE_CODE, NULL), ', ') WITHIN GROUP (ORDER BY IFF(p.PASSED, p.MODULE_CODE, NULL)) AS MODULES_WITH_PASSES
FROM BANKING_HOL.LAB.HACK_MEMBERS m
LEFT JOIN BANKING_HOL.LAB.LAB_PROGRESS p ON p.USER_NAME = m.USER_NAME
WHERE m.TEAM_KEY IS NOT NULL
  AND EXISTS (SELECT 1 FROM BANKING_HOL.LAB.HACK_ME me WHERE me.IS_ADMIN OR me.IS_JUDGE OR me.IS_HELPER OR me.TEAM_KEY = m.TEAM_KEY)
GROUP BY 1, 2;

CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_TEAM_OBJECTS_V AS
SELECT o.TEAM_KEY, o.OBJECT_TYPE, o.SCHEMA_NAME, o.OBJECT_NAME, o.ROW_COUNT, o.REFRESHED_AT
FROM BANKING_HOL.LAB.HACK_TEAM_OBJECTS o
WHERE EXISTS (SELECT 1 FROM BANKING_HOL.LAB.HACK_ME me WHERE me.IS_ADMIN OR me.IS_JUDGE OR me.IS_HELPER OR me.TEAM_KEY = o.TEAM_KEY);

CREATE OR REPLACE VIEW BANKING_HOL.LAB.HACK_EXPORTS_V AS
SELECT e.EXPORT_ID, e.TEAM_KEY, e.REQUESTED_BY, e.TARGET_DB, e.SOURCE_DB, e.STATUS, e.MESSAGE, e.REQUESTED_AT, e.FINISHED_AT
FROM BANKING_HOL.LAB.HACK_EXPORTS e
WHERE EXISTS (SELECT 1 FROM BANKING_HOL.LAB.HACK_ME me WHERE me.IS_ADMIN OR me.TEAM_KEY = e.TEAM_KEY);

GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_ME TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_ME TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_ME TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_SETTINGS_V TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_SETTINGS_V TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_SETTINGS_V TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_BRIEFS_V TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_BRIEFS_V TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_BRIEFS_V TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_CRITERIA_V TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_CRITERIA_V TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_CRITERIA_V TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_TEAM_V TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_TEAM_V TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_TEAM_V TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_ROSTER_V TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_ROSTER_V TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_ROSTER_V TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_SUBMISSIONS_V TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_SUBMISSIONS_V TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_SUBMISSIONS_V TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_SCORE_DETAIL TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_SCORE_DETAIL TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_LEADERBOARD TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_LEADERBOARD TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_LEADERBOARD TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_PROGRESS_V TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_PROGRESS_V TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_PROGRESS_V TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_TEAM_OBJECTS_V TO ROLE HOL_PARTICIPANT;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_TEAM_OBJECTS_V TO ROLE HOL_JUDGE;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_TEAM_OBJECTS_V TO ROLE HOL_HELPER;
GRANT SELECT ON VIEW BANKING_HOL.LAB.HACK_EXPORTS_V TO ROLE HOL_PARTICIPANT;

USE ROLE HOL_LAB_OPS;

-- -----------------------------------------------------
-- LAB.SET_FLAVOUR(FLAVOUR): LAB or HACKATHON. Hackathon needs the multi-user lab.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.SET_FLAVOUR(FLAVOUR VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: switch the lab between LAB and HACKATHON (needs the multi-user lab)'
EXECUTE AS OWNER
AS
$$
def run(session, flavour):
    f = (flavour or "").strip().upper()
    if f not in ("LAB", "HACKATHON"):
        return {"error": "Flavour must be LAB or HACKATHON"}
    mode = session.sql("SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_MODE'").collect()[0][0]
    if f == "HACKATHON" and mode != "MULTI":
        return {"error": "Hackathon mode needs the multi-user lab. Choose multi-user first (Facilitator > Admin)."}
    session.sql("MERGE INTO BANKING_HOL.LAB.SETUP_CONFIG t USING (SELECT 'LAB_FLAVOUR' AS KEY, ? AS VALUE) s ON t.KEY = s.KEY"
                " WHEN MATCHED THEN UPDATE SET VALUE = s.VALUE WHEN NOT MATCHED THEN INSERT (KEY, VALUE) VALUES (s.KEY, s.VALUE)",
                params=[f]).collect()
    return {"flavour": f}
$$;

-- -----------------------------------------------------
-- LAB.SET_HACK_SETTING(KEY, VALUE): the facilitator's switches (deadline, blind judging, leaderboard release, ...)
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.SET_HACK_SETTING(P_KEY VARCHAR, P_VALUE VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: change a facilitator setting'
EXECUTE AS OWNER
AS
$$
import re

BOOL = {"SUBMISSIONS_OPEN", "LEADERBOARD_VISIBLE", "BLIND_JUDGING", "SHOW_JUDGE_COMMENTS", "MENTOR_SEES_OTHER_TEAMS"}
INTS = {"TEAM_MAX_SIZE": (1, 50), "EXPORT_SAMPLE_ROWS": (0, 1000000)}
CHOICES = {"SCORES_VISIBLE_TO_JUDGES": {"OWN", "ALL"}}


def run(session, key, value):
    k, v = (key or "").strip().upper(), (value or "").strip()
    if k in BOOL:
        v = v.upper()
        if v not in ("TRUE", "FALSE"):
            return {"error": f"{k} must be TRUE or FALSE"}
    elif k in INTS:
        lo, hi = INTS[k]
        if not re.fullmatch(r"\d{1,7}", v) or not (lo <= int(v) <= hi):
            return {"error": f"{k} must be a whole number from {lo} to {hi}"}
    elif k in CHOICES:
        v = v.upper()
        if v not in CHOICES[k]:
            return {"error": f"{k} must be one of {', '.join(sorted(CHOICES[k]))}"}
    elif k == "SUBMISSION_DEADLINE":
        if v and not re.fullmatch(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})?", v):
            return {"error": "SUBMISSION_DEADLINE must be empty or a date and time such as 2026-12-10 16:00"}
    else:
        return {"error": f"{k} is not a hackathon setting"}
    me = session.sql("SELECT CURRENT_USER()").collect()[0][0]
    session.sql("MERGE INTO BANKING_HOL.LAB.HACK_SETTINGS t USING (SELECT ? AS KEY, ? AS VALUE, ? AS WHO) s ON t.KEY = s.KEY"
                " WHEN MATCHED THEN UPDATE SET VALUE = s.VALUE, UPDATED_AT = CURRENT_TIMESTAMP(), UPDATED_BY = s.WHO"
                " WHEN NOT MATCHED THEN INSERT (KEY, VALUE, UPDATED_BY) VALUES (s.KEY, s.VALUE, s.WHO)",
                params=[k, v, me]).collect()
    return {"key": k, "value": v}
$$;

-- -----------------------------------------------------
-- LAB.CREATE_HACK_TEAMS(ROWS_JSON): create teams, leaders, members and judges.
--   [{"first_name":"Ada","last_name":"Lovelace","email":"ada@example.com","username":"ADA.LOVELACE",
--     "team":"Blue Herons","leader":true},
--    {"first_name":"Joan","last_name":"Judge","email":"joan@example.com","username":"JOAN.JUDGE","judge":true}]
-- Each row goes through LAB.ADD_ATTENDEES (user, one-time password, LAB_<USER>, notebook pool); a team row also
-- gets the team's database TEAM_<TEAM> and role HOL_T_<TEAM>, and its mentor agent (18b). Passwords are returned
-- here once and never stored.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.CREATE_HACK_TEAMS(ROWS_JSON VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: create teams, leaders, members and judges (users, team database and role, mentor agent)'
EXECUTE AS OWNER
AS
$$
import json, re

SCHEMAS = ["ANALYTICS", "AGENTS", "APPS", "GOVERNANCE", "ML", "REALTIME", "SEARCH_LAB", "SPARK_LAB"]
TRUE = ("true", "yes", "y", "1")


def key(s):
    k = re.sub(r"_+", "_", re.sub(r"[^A-Z0-9_]", "_", (s or "").upper())).strip("_")[:60]
    return k


def flag(v):
    return str(v or "").strip().lower() in TRUE


def ensure_team(session, tkey, tname, who):
    db, role = f"TEAM_{tkey}", f"HOL_T_{tkey}"
    run = lambda s: session.sql(s).collect()
    run(f"CREATE ROLE IF NOT EXISTS {role} COMMENT = 'Banking HOL hackathon team {tname}: owns {db}'")
    run(f"GRANT ROLE {role} TO ROLE HOL_ADMIN")
    run(f"GRANT ROLE {role} TO ROLE HOL_LAB_OPS")
    run(f"CREATE DATABASE IF NOT EXISTS {db} COMMENT = 'Banking HOL hackathon: {tname}''s shared work'")
    for s in SCHEMAS:
        run(f"CREATE SCHEMA IF NOT EXISTS {db}.{s}")
    run(f"GRANT OWNERSHIP ON DATABASE {db} TO ROLE {role} COPY CURRENT GRANTS")
    run(f"GRANT OWNERSHIP ON ALL SCHEMAS IN DATABASE {db} TO ROLE {role} COPY CURRENT GRANTS")
    # a teammate who creates an object owns it, so give the team (and judges, read only) rights on whatever appears
    for g in (f"SELECT, INSERT, UPDATE, DELETE ON FUTURE TABLES IN DATABASE {db} TO ROLE {role}",
              f"SELECT ON FUTURE VIEWS IN DATABASE {db} TO ROLE {role}",
              f"SELECT ON FUTURE SEMANTIC VIEWS IN DATABASE {db} TO ROLE {role}",
              f"USAGE ON FUTURE PROCEDURES IN DATABASE {db} TO ROLE {role}",
              f"USAGE ON FUTURE FUNCTIONS IN DATABASE {db} TO ROLE {role}"):
        try:
            run(f"GRANT {g}")
        except Exception:
            pass
    judge_read(session, db)
    session.sql("MERGE INTO BANKING_HOL.LAB.HACK_TEAMS t USING (SELECT ? AS K, ? AS N, ? AS R, ? AS D, ? AS W) s ON t.TEAM_KEY = s.K"
                " WHEN MATCHED THEN UPDATE SET TEAM_NAME = s.N"
                " WHEN NOT MATCHED THEN INSERT (TEAM_KEY, TEAM_NAME, TEAM_ROLE, TEAM_DB, CREATED_BY) VALUES (s.K, s.N, s.R, s.D, s.W)",
                params=[tkey, tname, role, db, who]).collect()
    return db, role


def judge_read(session, db):
    run = lambda s: session.sql(s).collect()
    for g in (f"USAGE ON DATABASE {db}", f"USAGE ON ALL SCHEMAS IN DATABASE {db}", f"USAGE ON FUTURE SCHEMAS IN DATABASE {db}",
              f"SELECT ON ALL TABLES IN DATABASE {db}", f"SELECT ON FUTURE TABLES IN DATABASE {db}",
              f"SELECT ON ALL VIEWS IN DATABASE {db}", f"SELECT ON FUTURE VIEWS IN DATABASE {db}",
              f"SELECT ON ALL SEMANTIC VIEWS IN DATABASE {db}", f"SELECT ON FUTURE SEMANTIC VIEWS IN DATABASE {db}"):
        try:
            run(f"GRANT {g} TO ROLE HOL_JUDGE")
        except Exception:
            pass


def run(session, rows_json):
    flavour = session.sql("SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_FLAVOUR'").collect()[0][0]
    if flavour != "HACKATHON":
        return {"error": "Switch the lab to hackathon mode first (Facilitator > Hackathon)."}
    rows = json.loads(rows_json or "[]")
    if not isinstance(rows, list) or not rows:
        return {"error": "No people in the list"}
    who = session.sql("SELECT CURRENT_USER()").collect()[0][0]
    cap = session.sql("SELECT MAX(VALUE) FROM BANKING_HOL.LAB.HACK_SETTINGS WHERE KEY = 'TEAM_MAX_SIZE'").collect()[0][0]
    cap = int(cap) if cap and str(cap).isdigit() else 6

    people, errors = [], []
    adding = {}
    for r in rows:
        r = {str(k).strip().lower(): ("" if v is None else str(v).strip()) for k, v in (r or {}).items()}
        judge = flag(r.get("judge"))
        team = r.get("team", "")
        if not judge and not key(team):
            errors.append({"username": r.get("username") or r.get("email", ""), "status": "skipped", "message": "Needs a team name (or judge: true)"})
            continue
        if judge:
            team = "Judges"
        people.append({**r, "team": team, "judge": judge, "leader": flag(r.get("leader")) and not judge,
                       "helper": r.get("helper", "")})
        if not judge:
            adding.setdefault(key(team), []).append(r.get("username") or r.get("email", ""))
    # team size: existing members plus the new ones that are not already in the team
    for tk, names in adding.items():
        have = session.sql("SELECT COUNT(*) FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE TEAM_KEY = ?", params=[tk]).collect()[0][0]
        if have + len(names) > cap:
            return {"error": f"Team {tk} would have {have + len(names)} people. The limit is {cap} (setting TEAM_MAX_SIZE)."}
    if not people:
        return {"results": errors}

    res = session.call("BANKING_HOL.LAB.ADD_ATTENDEES", json.dumps(
        [{k: v for k, v in p.items() if k in ("first_name", "last_name", "email", "username", "team", "helper")} for p in people]))
    if isinstance(res, str):
        res = json.loads(res)
    if "error" in res:
        return res
    by_user = {}
    for p in people:
        u = (p.get("username") or (p.get("email", "").split("@")[0])).upper()
        by_user[u] = p

    out, teams_done = list(errors), {}
    for a in res.get("results", []):
        u = a.get("username", "")
        p = by_user.get(u)
        if not p or a.get("status") in ("failed", "skipped"):
            out.append(a)
            continue
        try:
            lab_role = session.sql("SELECT LAB_ROLE FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME = ?", params=[u]).collect()[0][0]
            if p["judge"]:
                session.sql(f"GRANT ROLE HOL_JUDGE TO ROLE {lab_role}").collect()
                tkey = None
            else:
                tkey = key(p["team"])
                if tkey not in teams_done:
                    teams_done[tkey] = ensure_team(session, tkey, p["team"], who)
                session.sql(f"GRANT ROLE {teams_done[tkey][1]} TO ROLE {lab_role}").collect()
            # a Python None binds as the text 'None' here: pass '' and let NULLIF make it a NULL
            session.sql("MERGE INTO BANKING_HOL.LAB.HACK_MEMBERS t USING (SELECT ? AS U, NULLIF(?, '') AS K, ?::BOOLEAN AS L, ?::BOOLEAN AS J) s ON t.USER_NAME = s.U"
                        " WHEN MATCHED THEN UPDATE SET TEAM_KEY = s.K, IS_LEADER = t.IS_LEADER OR s.L, IS_JUDGE = t.IS_JUDGE OR s.J"
                        " WHEN NOT MATCHED THEN INSERT (USER_NAME, TEAM_KEY, IS_LEADER, IS_JUDGE) VALUES (s.U, s.K, s.L, s.J)",
                        params=[u, tkey or "", p["leader"], p["judge"]]).collect()
            a = {**a, "team_key": tkey, "team_db": teams_done[tkey][0] if tkey else None, "leader": p["leader"], "judge": p["judge"]}
        except Exception as e:
            a = {**a, "status": "failed", "message": "Created the user but not the team: " + str(e)[:200]}
        out.append(a)

    mentors = {}
    for tk in teams_done:
        try:
            m = session.call("BANKING_HOL.LAB.CREATE_TEAM_MENTOR", tk)
            mentors[tk] = json.loads(m) if isinstance(m, str) else m
        except Exception as e:
            mentors[tk] = {"error": str(e)[:200]}
    return {"results": out, "teams": {tk: {"database": v[0], "role": v[1]} for tk, v in teams_done.items()}, "mentors": mentors}
$$;

-- -----------------------------------------------------
-- LAB.ADD_TEAM_MEMBERS(ROWS_JSON): a team leader adds people to their own team (up to TEAM_MAX_SIZE)
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.ADD_TEAM_MEMBERS(ROWS_JSON VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: a team leader adds members to their own team'
EXECUTE AS OWNER
AS
$$
import json


def run(session, rows_json):
    me = session.sql("SELECT UPPER(CURRENT_USER())").collect()[0][0]
    row = session.sql("SELECT m.TEAM_KEY, t.TEAM_NAME FROM BANKING_HOL.LAB.HACK_MEMBERS m JOIN BANKING_HOL.LAB.HACK_TEAMS t ON t.TEAM_KEY = m.TEAM_KEY"
                      " WHERE m.USER_NAME = ? AND m.IS_LEADER", params=[me]).collect()
    if not row:
        return {"error": "Only a team leader can add people to a team."}
    rows = json.loads(rows_json or "[]")
    if not isinstance(rows, list) or not rows:
        return {"error": "No people in the list"}
    clean = []
    for r in rows:
        r = {str(k).strip().lower(): ("" if v is None else str(v).strip()) for k, v in (r or {}).items()}
        clean.append({"first_name": r.get("first_name", ""), "last_name": r.get("last_name", ""), "email": r.get("email", ""),
                      "username": r.get("username", ""), "team": row[0]["TEAM_NAME"], "leader": False, "judge": False})
    # never move someone who is already on a different team
    for r in clean:
        u = (r["username"] or r["email"].split("@")[0]).upper()
        other = session.sql("SELECT TEAM_KEY FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE USER_NAME = ? AND COALESCE(TEAM_KEY, '') <> ?",
                            params=[u, row[0]["TEAM_KEY"]]).collect()
        if other:
            return {"error": f"{u} is already on another team or is a judge."}
    res = session.call("BANKING_HOL.LAB.CREATE_HACK_TEAMS", json.dumps(clean))
    return json.loads(res) if isinstance(res, str) else res
$$;

-- -----------------------------------------------------
-- LAB.PICK_BRIEF(BRIEF_ID, CUSTOM_TITLE, CUSTOM_SUMMARY): the leader picks a library brief, or writes their own
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.PICK_BRIEF(P_BRIEF_ID VARCHAR, P_CUSTOM_TITLE VARCHAR, P_CUSTOM_SUMMARY VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: a team leader chooses the team''s brief (and the mentor is told)'
EXECUTE AS OWNER
AS
$$
import json


def run(session, brief_id, title, summary):
    me = session.sql("SELECT UPPER(CURRENT_USER())").collect()[0][0]
    row = session.sql("SELECT TEAM_KEY FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE USER_NAME = ? AND IS_LEADER", params=[me]).collect()
    if not row:
        return {"error": "Only the team leader can choose the brief."}
    tk = row[0]["TEAM_KEY"]
    brief_id, title, summary = (brief_id or "").strip(), (title or "").strip(), (summary or "").strip()
    if brief_id:
        if not session.sql("SELECT 1 FROM BANKING_HOL.LAB.HACK_BRIEFS WHERE BRIEF_ID = ? AND ACTIVE", params=[brief_id]).collect():
            return {"error": f"There is no active brief {brief_id}."}
        title = summary = ""
    else:
        if len(title) < 3 or len(title) > 120 or len(summary) < 10 or len(summary) > 1500:
            return {"error": "Give your own brief a title (3 to 120 characters) and a summary (10 to 1500 characters)."}
        brief_id = ""
    # a Python None binds as the text 'None' here: pass '' and let NULLIF make it a NULL
    session.sql("UPDATE BANKING_HOL.LAB.HACK_TEAMS SET BRIEF_ID = NULLIF(?, ''), CUSTOM_TITLE = NULLIF(?, ''), CUSTOM_SUMMARY = NULLIF(?, '') WHERE TEAM_KEY = ?",
                params=[brief_id, title, summary, tk]).collect()
    try:
        m = session.call("BANKING_HOL.LAB.CREATE_TEAM_MENTOR", tk)
        mentor = json.loads(m) if isinstance(m, str) else m
    except Exception as e:
        mentor = {"error": str(e)[:200]}
    return {"team": tk, "brief_id": brief_id or None, "mentor": mentor}
$$;

-- -----------------------------------------------------
-- LAB.SAVE_MEMBER_PROFILE(SKILLS, SUPERPOWER, ROLE_PREF, ABOUT): what a member chooses to share with the team's mentor
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.SAVE_MEMBER_PROFILE(P_SKILLS VARCHAR, P_SUPERPOWER VARCHAR, P_ROLE_PREF VARCHAR, P_ABOUT VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: a member shares their skills with the team and its mentor'
EXECUTE AS OWNER
AS
$$
def clip(s, n=300):
    return (s or "").strip()[:n]


def run(session, skills, superpower, role_pref, about):
    me = session.sql("SELECT UPPER(CURRENT_USER())").collect()[0][0]
    if not session.sql("SELECT 1 FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE USER_NAME = ? AND TEAM_KEY IS NOT NULL", params=[me]).collect():
        return {"error": "You are not on a hackathon team."}
    session.sql("UPDATE BANKING_HOL.LAB.HACK_MEMBERS SET SKILLS = ?, SUPERPOWER = ?, ROLE_PREF = ?, ABOUT = ? WHERE USER_NAME = ?",
                params=[clip(skills), clip(superpower), clip(role_pref, 100), clip(about, 500), me]).collect()
    return {"saved": True}
$$;

-- -----------------------------------------------------
-- LAB.SUBMIT_PROJECT(TITLE, SUMMARY, DEMO_URL, LINK): any team member; replaces the team's earlier submission
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.SUBMIT_PROJECT(P_TITLE VARCHAR, P_SUMMARY VARCHAR, P_DEMO_URL VARCHAR, P_LINK VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: submit (or update) the team''s project, while submissions are open'
EXECUTE AS OWNER
AS
$$
import datetime


def setting(session, k, d=None):
    r = session.sql("SELECT MAX(VALUE) FROM BANKING_HOL.LAB.HACK_SETTINGS WHERE KEY = ?", params=[k]).collect()
    return r[0][0] if r and r[0][0] is not None else d


def run(session, title, summary, demo_url, link):
    me = session.sql("SELECT UPPER(CURRENT_USER())").collect()[0][0]
    row = session.sql("SELECT TEAM_KEY FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE USER_NAME = ? AND TEAM_KEY IS NOT NULL", params=[me]).collect()
    if not row:
        return {"error": "Only a team member can submit the team's project."}
    if setting(session, "SUBMISSIONS_OPEN", "TRUE") != "TRUE":
        return {"error": "Submissions are closed."}
    dl = setting(session, "SUBMISSION_DEADLINE", "")
    if dl:
        late = session.sql("SELECT CURRENT_TIMESTAMP() > TRY_TO_TIMESTAMP_LTZ(?)", params=[dl]).collect()[0][0]
        if late:
            return {"error": f"The deadline ({dl}) has passed."}
    title, summary = (title or "").strip(), (summary or "").strip()
    demo_url, link = (demo_url or "").strip(), (link or "").strip()
    if len(title) < 3 or len(title) > 120:
        return {"error": "Give the project a title (3 to 120 characters)."}
    if len(summary) < 10 or len(summary) > 2000:
        return {"error": "Describe the project in 10 to 2000 characters."}
    for u in (demo_url, link):
        if u and (not u.startswith("https://") or len(u) > 500 or " " in u):
            return {"error": "Links must start with https:// and have no spaces."}
    tk = row[0]["TEAM_KEY"]
    session.sql("MERGE INTO BANKING_HOL.LAB.HACK_SUBMISSIONS t USING (SELECT ? AS K, ? AS T, ? AS S, NULLIF(?, '') AS D, NULLIF(?, '') AS L, ? AS W) s ON t.TEAM_KEY = s.K"
                " WHEN MATCHED THEN UPDATE SET TITLE = s.T, SUMMARY = s.S, DEMO_URL = s.D, LINK = s.L, SUBMITTED_BY = s.W, SUBMITTED_AT = CURRENT_TIMESTAMP()"
                " WHEN NOT MATCHED THEN INSERT (TEAM_KEY, TITLE, SUMMARY, DEMO_URL, LINK, SUBMITTED_BY) VALUES (s.K, s.T, s.S, s.D, s.L, s.W)",
                params=[tk, title, summary, demo_url, link, me]).collect()
    return {"team": tk, "submitted": True}
$$;

-- -----------------------------------------------------
-- LAB.SCORE_TEAM(TEAM, CRITERION, SCORE, COMMENT): judges only; a rescore replaces the earlier one
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.SCORE_TEAM(P_TEAM VARCHAR, P_CRITERION VARCHAR, P_SCORE FLOAT, P_COMMENT VARCHAR)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: a judge scores a team on one criterion'
EXECUTE AS OWNER
AS
$$
import re


def run(session, team, criterion, score, comment):
    me = session.sql("SELECT UPPER(CURRENT_USER())").collect()[0][0]
    if not session.sql("SELECT 1 FROM BANKING_HOL.LAB.HACK_MEMBERS WHERE USER_NAME = ? AND IS_JUDGE", params=[me]).collect():
        return {"error": "Only judges can score."}
    tk = re.sub(r"_+", "_", re.sub(r"[^A-Z0-9_]", "_", (team or "").upper())).strip("_")
    if not session.sql("SELECT 1 FROM BANKING_HOL.LAB.HACK_TEAMS WHERE TEAM_KEY = ?", params=[tk]).collect():
        return {"error": f"There is no team {team}."}
    assigned = session.sql("SELECT COUNT(*) AS N, COUNT_IF(TEAM_KEY = ?) AS HIT FROM BANKING_HOL.LAB.HACK_JUDGE_ASSIGNMENTS WHERE JUDGE = ?",
                           params=[tk, me]).collect()[0]
    if assigned["N"] > 0 and assigned["HIT"] == 0:
        return {"error": "That team is not assigned to you."}
    c = session.sql("SELECT MAX_SCORE FROM BANKING_HOL.LAB.HACK_CRITERIA WHERE CRITERION = ? AND ACTIVE",
                    params=[(criterion or "").strip().upper()]).collect()
    if not c:
        return {"error": f"There is no active criterion {criterion}."}
    if score is None or score < 0 or score > c[0]["MAX_SCORE"]:
        return {"error": f"The score must be from 0 to {c[0]['MAX_SCORE']:g}."}
    session.sql("DELETE FROM BANKING_HOL.LAB.HACK_SCORES WHERE TEAM_KEY = ? AND JUDGE = ? AND CRITERION = ?",
                params=[tk, me, criterion.strip().upper()]).collect()
    session.sql("INSERT INTO BANKING_HOL.LAB.HACK_SCORES (TEAM_KEY, JUDGE, CRITERION, SCORE, COMMENT) VALUES (?, ?, ?, ?, ?)",
                params=[tk, me, criterion.strip().upper(), score, (comment or "").strip()[:1000]]).collect()
    return {"team": tk, "criterion": criterion.strip().upper(), "score": score}
$$;

-- -----------------------------------------------------
-- LAB.SYNC_JUDGE_ACCESS(): give judges read access to every team database that exists now
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.SYNC_JUDGE_ACCESS()
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: (re)grant HOL_JUDGE read access on every team database, and the role to every judge'
EXECUTE AS OWNER
AS
$$
def run(session):
    done = []
    for t in session.sql("SELECT TEAM_DB FROM BANKING_HOL.LAB.HACK_TEAMS").collect():
        db = t["TEAM_DB"]
        for g in (f"USAGE ON DATABASE {db}", f"USAGE ON ALL SCHEMAS IN DATABASE {db}", f"USAGE ON FUTURE SCHEMAS IN DATABASE {db}",
                  f"SELECT ON ALL TABLES IN DATABASE {db}", f"SELECT ON FUTURE TABLES IN DATABASE {db}",
                  f"SELECT ON ALL VIEWS IN DATABASE {db}", f"SELECT ON FUTURE VIEWS IN DATABASE {db}",
                  f"SELECT ON ALL SEMANTIC VIEWS IN DATABASE {db}", f"SELECT ON FUTURE SEMANTIC VIEWS IN DATABASE {db}"):
            try:
                session.sql(f"GRANT {g} TO ROLE HOL_JUDGE").collect()
            except Exception:
                pass
        done.append(db)
    judges = session.sql("SELECT a.LAB_ROLE FROM BANKING_HOL.LAB.HACK_MEMBERS m JOIN BANKING_HOL.LAB.ATTENDEES a ON a.USER_NAME = m.USER_NAME WHERE m.IS_JUDGE").collect()
    for j in judges:
        session.sql(f"GRANT ROLE HOL_JUDGE TO ROLE {j['LAB_ROLE']}").collect()
    return {"databases": done, "judges": len(judges)}
$$;

-- -----------------------------------------------------
-- LAB.RESET_HACKATHON(DRY_RUN): start the event again. Drops team databases, team roles, mentor agents, scores,
-- submissions and exports, and the team and member rows. Users, their LAB_<USER> databases and progress stay
-- (RESET_ATTENDEE does those). Briefs, criteria, settings and mentor notes stay.
-- -----------------------------------------------------
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.RESET_HACKATHON(DRY_RUN BOOLEAN DEFAULT TRUE)
RETURNS VARIANT
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'run'
COMMENT = 'Hackathon: clear teams, scores, submissions, mentor agents and exports (DRY_RUN lists it)'
EXECUTE AS OWNER
AS
$$
def run(session, dry_run):
    steps = []
    teams = session.sql("SELECT TEAM_KEY, TEAM_DB, TEAM_ROLE, MENTOR_AGENT FROM BANKING_HOL.LAB.HACK_TEAMS").collect()
    for t in teams:
        if t["MENTOR_AGENT"]:
            steps.append(f"DROP AGENT IF EXISTS {t['MENTOR_AGENT']}")
        steps.append(f"DROP DATABASE IF EXISTS {t['TEAM_DB']}")
        steps.append(f"DROP ROLE IF EXISTS {t['TEAM_ROLE']}")
    for tbl in ("HACK_SCORES", "HACK_SUBMISSIONS", "HACK_JUDGE_ASSIGNMENTS", "HACK_TEAM_OBJECTS", "HACK_EXPORT_FILES", "HACK_EXPORTS", "HACK_MEMBERS", "HACK_TEAMS"):
        steps.append(f"DELETE FROM BANKING_HOL.LAB.{tbl}")
    if not dry_run:
        for s in steps:
            try:
                session.sql(s).collect()
            except Exception:
                pass   # already gone
    return {"dry_run": dry_run, "steps": steps}
$$;

-- the facilitator calls these through the Lab Companion (HOL_ADMIN); members call the ones they may
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.SET_FLAVOUR(VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.SET_HACK_SETTING(VARCHAR, VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.CREATE_HACK_TEAMS(VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.SYNC_JUDGE_ACCESS() TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.RESET_HACKATHON(BOOLEAN) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.ADD_TEAM_MEMBERS(VARCHAR) TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.ADD_TEAM_MEMBERS(VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.PICK_BRIEF(VARCHAR, VARCHAR, VARCHAR) TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.PICK_BRIEF(VARCHAR, VARCHAR, VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.SAVE_MEMBER_PROFILE(VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.SUBMIT_PROJECT(VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.SUBMIT_PROJECT(VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO ROLE HOL_ADMIN;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.SCORE_TEAM(VARCHAR, VARCHAR, FLOAT, VARCHAR) TO ROLE HOL_JUDGE;

USE ROLE HOL_ADMIN;
