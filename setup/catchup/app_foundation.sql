-- =====================================================
-- CATCH-UP: the investigation data (for APP1)
-- Gives you everything APP0 builds: the review queue, the decisions table, where each
-- mention and customer is on the map, the fraud network, the case evidence with notes
-- protected, and the SV_FRAUD_INVESTIGATIONS semantic view, all in BANKING_HOL.APPS.
-- GENERATED from vignettes/app0_plan_an_app/app0.sql by setup/tools/build_app_foundation.py:
-- edit app0.sql, then re-run the tool. Run by the Fast-forward button (a Jinja template:
-- RUN_CATCHUP passes LAB_DB and LAB_ROLE). Safe to re-run.
-- =====================================================
USE ROLE {{ LAB_ROLE }};
USE SECONDARY ROLES NONE;
USE WAREHOUSE BANKING_WH;
USE SCHEMA {{ LAB_DB }}.APPS;


CALL BANKING_HOL.LAB.CATCHUP_STEP(1, 6, 'Scoring the name mentions against our customers');
-- 1. The review queue: each outside mention, its best candidate and the evidence.
--    Candidates share the first 3 letters of the surname; score = 50 for date of birth,
--    20 for town, plus 0.3 x name similarity (the same scoring as AI5, without search).
CREATE OR REPLACE TABLE FRAUD_REVIEW_QUEUE COMMENT = 'APP0: outside name mentions matched to customers, for investigator review' AS
WITH m AS (
    SELECT n.*, UPPER(REGEXP_REPLACE(n.NAME_AS_WRITTEN, '^([^,]+), (.+)$', '\\2 \\1')) AS Q
    FROM BANKING_HOL.RAW_DATA.RB_NAME_MENTIONS n),
cand AS (
    SELECT m.MENTION_ID, c.CUSTOMER_ID, c.FIRST_NAME || ' ' || c.LAST_NAME AS CUSTOMER_NAME, c.CITY, c.DATE_OF_BIRTH,
           (c.DATE_OF_BIRTH = TRY_TO_DATE(m.DOB_AS_WRITTEN, 'DD/MM/YYYY') OR c.DATE_OF_BIRTH = TRY_TO_DATE(m.DOB_AS_WRITTEN, 'MM/DD/YYYY')) AS DOB_MATCH,
           UPPER(c.CITY) = UPPER(m.TOWN) AS TOWN_MATCH,
           JAROWINKLER_SIMILARITY(UPPER(c.FIRST_NAME || ' ' || c.LAST_NAME), m.Q) AS NAME_SIM
    FROM m JOIN BANKING_HOL.RAW_DATA.RB_CUSTOMERS c ON LEFT(UPPER(c.LAST_NAME), 3) = LEFT(SPLIT_PART(m.Q, ' ', -1), 3)),
best AS (
    SELECT *, 50 * COALESCE(DOB_MATCH::INT, 0) + 20 * COALESCE(TOWN_MATCH::INT, 0) + 0.3 * NAME_SIM AS SCORE
    FROM cand QUALIFY ROW_NUMBER() OVER (PARTITION BY MENTION_ID ORDER BY SCORE DESC) = 1)
SELECT m.MENTION_ID, m.SOURCE, m.SOURCE_DESCRIPTION, m.NAME_AS_WRITTEN, m.DOB_AS_WRITTEN, m.TOWN,
       b.CUSTOMER_ID AS CANDIDATE_CUSTOMER_ID, b.CUSTOMER_NAME AS CANDIDATE_NAME, b.CITY AS CANDIDATE_CITY, b.DATE_OF_BIRTH AS CANDIDATE_DOB,
       b.DOB_MATCH, b.TOWN_MATCH, ROUND(b.NAME_SIM) AS NAME_SIM, ROUND(b.SCORE) AS SCORE,
       CASE WHEN b.SCORE >= 75 THEN 'MATCH' WHEN b.SCORE >= 45 THEN 'REVIEW' ELSE 'NO_MATCH' END AS SUGGESTED,
       (SELECT COUNT(*) FROM BANKING_HOL.RAW_DATA.RB_FRAUD_CASES f WHERE f.CUSTOMER_ID = b.CUSTOMER_ID) AS CANDIDATE_FRAUD_CASES
FROM m LEFT JOIN best b USING (MENTION_ID);

CALL BANKING_HOL.LAB.CATCHUP_STEP(2, 6, 'Creating the table the app saves decisions to');
-- 2. Where the app saves what the investigator decided (one row per decision; the latest wins)
CREATE TABLE IF NOT EXISTS MATCH_DECISIONS (
    MENTION_ID   VARCHAR,
    CUSTOMER_ID  VARCHAR,
    DECISION     VARCHAR COMMENT 'CONFIRMED, REJECTED or ESCALATED',
    NOTE         VARCHAR,
    DECIDED_BY   VARCHAR COMMENT 'The signed-in investigator (the app viewer), not the app owner',
    DECIDED_AT   TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'APP1: investigator decisions saved by the FRAUD_INVESTIGATOR app';

CALL BANKING_HOL.LAB.CATCHUP_STEP(3, 6, 'Placing each mention and customer on the map');
-- 3. Where each mention and candidate is: the mention's town, the candidate's home
--    (with its neighbourhood H3 cell) and home branch, and how far apart they are.
--    A town is placed at the average home location of our customers in it.
CREATE OR REPLACE TABLE TOWN_LOCATIONS COMMENT = 'APP0: a point for each town, from where our customers live' AS
SELECT CITY AS TOWN, ROUND(AVG(HOME_LAT), 5) AS LAT, ROUND(AVG(HOME_LON), 5) AS LON, COUNT(*) AS CUSTOMERS
FROM BANKING_HOL.RAW_DATA.RB_CUSTOMERS GROUP BY CITY;

CREATE OR REPLACE TABLE CASE_LOCATIONS COMMENT = 'APP0: the mention town, candidate home and home branch for each mention, for the app map' AS
SELECT q.MENTION_ID, q.TOWN AS MENTION_TOWN, t.LAT AS MENTION_LAT, t.LON AS MENTION_LON,
       q.CANDIDATE_CUSTOMER_ID, c.HOME_LAT, c.HOME_LON, c.HOME_H3_CELL,
       b.BRANCH_ID AS HOME_BRANCH_ID, b.BRANCH_NAME AS HOME_BRANCH, b.LAT AS BRANCH_LAT, b.LON AS BRANCH_LON,
       ROUND(c.HOME_BRANCH_DRIVE_S / 60) AS DRIVE_TO_BRANCH_MIN,
       ROUND(ST_DISTANCE(ST_MAKEPOINT(t.LON, t.LAT), ST_MAKEPOINT(c.HOME_LON, c.HOME_LAT)) / 1000, 1) AS MENTION_TO_HOME_KM
FROM FRAUD_REVIEW_QUEUE q
LEFT JOIN TOWN_LOCATIONS t ON UPPER(t.TOWN) = UPPER(q.TOWN)
LEFT JOIN BANKING_HOL.RAW_DATA.RB_CUSTOMERS c ON c.CUSTOMER_ID = q.CANDIDATE_CUSTOMER_ID
LEFT JOIN BANKING_HOL.RETAIL.BRANCHES b ON b.BRANCH_ID = c.HOME_BRANCH_ID;

CALL BANKING_HOL.LAB.CATCHUP_STEP(4, 6, 'Linking victims, mule accounts and devices (the fraud network)');
-- 4. Who they're linked to: the fraud network. The lab's payee names are generic, so
--    scam payments get a deterministic, synthetic beneficiary layer: mule accounts that
--    receive from several victims, the controllers they pay on to, and the devices they
--    share. Then nodes (people, accounts, devices, cases, SARs) and the edges between them.
CREATE OR REPLACE TABLE FRAUD_MULE_PAYMENTS COMMENT = 'APP0, synthetic: mule accounts behind scam and account takeover payments' AS
WITH f AS (
    SELECT t.TXN_ID, t.CUSTOMER_ID, t.TXN_TS, ABS(t.AMOUNT_GBP) AS AMOUNT_GBP, t.FRAUD_TYPE
    FROM BANKING_HOL.RAW_DATA.RB_TRANSACTIONS t
    WHERE t.IS_FRAUD AND t.CHANNEL = 'FPS_OUT')
SELECT f.*,
       -- 36 mule accounts; victims in the same fortnight tend to share one, like a real ring
       'MULE-' || LPAD(MOD(ABS(HASH(f.FRAUD_TYPE, DATE_TRUNC('week', f.TXN_TS), MOD(ABS(HASH(f.CUSTOMER_ID)), 3))), 36)::VARCHAR, 3, '0') AS MULE_ACCOUNT
FROM f;

CREATE OR REPLACE TABLE FRAUD_NETWORK_NODES COMMENT = 'APP0: mentions, people, mule accounts, controllers, devices, cases and SARs in the fraud network' AS
WITH people AS (
    SELECT CUSTOMER_ID, SUM(AMOUNT_GBP) AS AMOUNT_GBP FROM FRAUD_MULE_PAYMENTS GROUP BY 1
    UNION
    SELECT CANDIDATE_CUSTOMER_ID, NULL::NUMBER FROM FRAUD_REVIEW_QUEUE WHERE CANDIDATE_CUSTOMER_ID IS NOT NULL)
SELECT 'CUSTOMER' AS NODE_TYPE, c.CUSTOMER_ID AS NODE_ID, c.FIRST_NAME || ' ' || c.LAST_NAME AS LABEL, c.CITY AS DETAIL, MAX(p.AMOUNT_GBP) AS AMOUNT_GBP
FROM people p JOIN BANKING_HOL.RAW_DATA.RB_CUSTOMERS c USING (CUSTOMER_ID) GROUP BY ALL
UNION ALL
SELECT 'MENTION', MENTION_ID, NAME_AS_WRITTEN, SOURCE || ' · ' || TOWN, NULL::NUMBER FROM FRAUD_REVIEW_QUEUE
UNION ALL
SELECT 'MULE', MULE_ACCOUNT, MULE_ACCOUNT, COUNT(DISTINCT CUSTOMER_ID) || ' victims', SUM(AMOUNT_GBP) FROM FRAUD_MULE_PAYMENTS GROUP BY MULE_ACCOUNT
UNION ALL
SELECT 'CONTROLLER', 'CTRL-' || MOD(ABS(HASH(MULE_ACCOUNT)), 6), 'Controller ' || MOD(ABS(HASH(MULE_ACCOUNT)), 6), 'onward transfers', SUM(AMOUNT_GBP) * 0.85
FROM FRAUD_MULE_PAYMENTS GROUP BY 2, 3
UNION ALL
SELECT DISTINCT 'DEVICE', 'DEV-' || MOD(ABS(HASH(MULE_ACCOUNT, 'd')), 14), 'Device ' || MOD(ABS(HASH(MULE_ACCOUNT, 'd')), 14), 'shared login device', NULL::NUMBER
FROM FRAUD_MULE_PAYMENTS
UNION ALL
SELECT 'CASE', f.CASE_ID, f.CASE_ID, f.FRAUD_TYPE || ' · ' || f.DECISION, f.LOSS_GBP FROM BANKING_HOL.RAW_DATA.RB_FRAUD_CASES f
UNION ALL
SELECT 'SAR', s.SAR_ID, s.SAR_ID, s.PATTERN, NULL::NUMBER FROM BANKING_HOL.RAW_DATA.RB_SAR_NARRATIVES s;

CREATE OR REPLACE TABLE FRAUD_NETWORK_EDGES COMMENT = 'APP0: links in the fraud network (MAY_BE, PAID, MOVED_ON, SAME_DEVICE, REPORTED, SAR_FILED, NEIGHBOUR)' AS
-- the outside mention and the customer it may refer to
SELECT MENTION_ID AS SOURCE, CANDIDATE_CUSTOMER_ID AS TARGET, 'MAY_BE' AS EDGE_TYPE, NULL::NUMBER AS AMOUNT_GBP, NULL::NUMBER AS TXNS
FROM FRAUD_REVIEW_QUEUE WHERE CANDIDATE_CUSTOMER_ID IS NOT NULL
UNION ALL
SELECT CUSTOMER_ID, MULE_ACCOUNT, 'PAID', SUM(AMOUNT_GBP), COUNT(*)
FROM FRAUD_MULE_PAYMENTS GROUP BY 1, 2
UNION ALL
SELECT MULE_ACCOUNT, 'CTRL-' || MOD(ABS(HASH(MULE_ACCOUNT)), 6), 'MOVED_ON', SUM(AMOUNT_GBP) * 0.85, COUNT(*) FROM FRAUD_MULE_PAYMENTS GROUP BY 1, 2
UNION ALL
SELECT DISTINCT MULE_ACCOUNT, 'DEV-' || MOD(ABS(HASH(MULE_ACCOUNT, 'd')), 14), 'SAME_DEVICE', NULL::NUMBER, NULL::NUMBER FROM FRAUD_MULE_PAYMENTS
UNION ALL
SELECT f.CUSTOMER_ID, f.CASE_ID, 'REPORTED', f.LOSS_GBP, 1 FROM BANKING_HOL.RAW_DATA.RB_FRAUD_CASES f
UNION ALL
SELECT s.CUSTOMER_ID, s.SAR_ID, 'SAR_FILED', NULL::NUMBER, 1 FROM BANKING_HOL.RAW_DATA.RB_SAR_NARRATIVES s
UNION ALL
-- known scam victims living in the candidate's neighbourhood (same H3 cell, resolution 7), up to 5
SELECT q.CANDIDATE_CUSTOMER_ID, v.CUSTOMER_ID, 'NEIGHBOUR', NULL::NUMBER, NULL::NUMBER
FROM (SELECT DISTINCT q.CANDIDATE_CUSTOMER_ID, H3_CELL_TO_PARENT(c.HOME_H3_CELL, 7) AS H7
      FROM FRAUD_REVIEW_QUEUE q JOIN BANKING_HOL.RAW_DATA.RB_CUSTOMERS c ON c.CUSTOMER_ID = q.CANDIDATE_CUSTOMER_ID) q
JOIN (SELECT DISTINCT p.CUSTOMER_ID, H3_CELL_TO_PARENT(c.HOME_H3_CELL, 7) AS H7
      FROM FRAUD_MULE_PAYMENTS p JOIN BANKING_HOL.RAW_DATA.RB_CUSTOMERS c USING (CUSTOMER_ID)) v
  ON v.H7 = q.H7 AND v.CUSTOMER_ID <> q.CANDIDATE_CUSTOMER_ID
QUALIFY ROW_NUMBER() OVER (PARTITION BY q.CANDIDATE_CUSTOMER_ID ORDER BY v.CUSTOMER_ID) <= 5;

CALL BANKING_HOL.LAB.CATCHUP_STEP(5, 6, 'Gathering the case evidence and protecting the notes');
-- 5. The case evidence the app reads, with the free text protected: only full
--    investigators (HOL_PARTICIPANT) see case notes, SAR narratives and complaint text;
--    a restricted investigator (HOL_RESTRICTED) sees that the evidence exists, not what it says.
CREATE OR REPLACE TABLE CASE_EVIDENCE COMMENT = 'APP0: case notes, SAR narratives and complaints per customer, text protected by MASK_CASE_TEXT' AS
SELECT CUSTOMER_ID, 'CASE_NOTE' AS EVIDENCE_TYPE, CASE_ID AS REF_ID, REPORTED_TS AS EVIDENCE_TS, FRAUD_TYPE AS TOPIC, INVESTIGATOR_NOTES AS TEXT
FROM BANKING_HOL.RAW_DATA.RB_FRAUD_CASES WHERE INVESTIGATOR_NOTES IS NOT NULL
UNION ALL
SELECT CUSTOMER_ID, 'SAR', SAR_ID, FILED_TS, PATTERN, NARRATIVE FROM BANKING_HOL.RAW_DATA.RB_SAR_NARRATIVES
UNION ALL
SELECT CUSTOMER_ID, 'COMPLAINT', COMPLAINT_ID, RECEIVED_TS, CATEGORY, COMPLAINT_TEXT FROM BANKING_HOL.RAW_DATA.RB_COMPLAINTS;

CREATE OR REPLACE MASKING POLICY MASK_CASE_TEXT AS (val VARCHAR) RETURNS VARCHAR ->
  CASE WHEN IS_ROLE_IN_SESSION('HOL_PARTICIPANT') OR IS_ROLE_IN_SESSION('HOL_ADMIN') THEN val
       ELSE '[restricted: full investigators only]' END
  COMMENT = 'APP0: case notes, SARs and complaint text only for full investigators';
ALTER TABLE CASE_EVIDENCE MODIFY COLUMN TEXT SET MASKING POLICY MASK_CASE_TEXT;

-- What a restricted investigator can open in the app (the queue, map, network and the
-- fact that evidence exists); MATCH_DECISIONS is written by the app, not by them directly.
-- (USAGE on the APPS schema for HOL_RESTRICTED is granted at setup.)
GRANT SELECT ON TABLE FRAUD_REVIEW_QUEUE TO ROLE HOL_RESTRICTED;
GRANT SELECT ON TABLE CASE_LOCATIONS TO ROLE HOL_RESTRICTED;
GRANT SELECT ON TABLE FRAUD_NETWORK_NODES TO ROLE HOL_RESTRICTED;
GRANT SELECT ON TABLE FRAUD_NETWORK_EDGES TO ROLE HOL_RESTRICTED;
GRANT SELECT ON TABLE CASE_EVIDENCE TO ROLE HOL_RESTRICTED;

CALL BANKING_HOL.LAB.CATCHUP_STEP(6, 6, 'Building the fraud investigations semantic view');
-- 6. A semantic layer for the app's Ask panel: plain-English questions about the queue,
--    decisions, fraud cases, SARs and mule payments, answered by Cortex Analyst.
--    The app runs Analyst's SQL with the viewer's rights, so it reads APPS views that leave
--    out the free text (notes and narratives stay behind MASK_CASE_TEXT in CASE_EVIDENCE).
CREATE OR REPLACE VIEW INVESTIGATION_CUSTOMERS COMMENT = 'APP0: customers for the Ask panel (no contact details)' AS
SELECT CUSTOMER_ID, FIRST_NAME || ' ' || LAST_NAME AS CUSTOMER_NAME, CITY, SEGMENT FROM BANKING_HOL.RAW_DATA.RB_CUSTOMERS;
CREATE OR REPLACE VIEW INVESTIGATION_CASES COMMENT = 'APP0: fraud cases for the Ask panel (no investigator notes)' AS
SELECT CASE_ID, CUSTOMER_ID, FRAUD_TYPE, REPORTED_TS, LOSS_GBP, DECISION, STATUS FROM BANKING_HOL.RAW_DATA.RB_FRAUD_CASES;
CREATE OR REPLACE VIEW INVESTIGATION_SARS COMMENT = 'APP0: SARs for the Ask panel (no narrative)' AS
SELECT SAR_ID, CUSTOMER_ID, FILED_TS, PATTERN, ACTION FROM BANKING_HOL.RAW_DATA.RB_SAR_NARRATIVES;
GRANT SELECT ON VIEW INVESTIGATION_CUSTOMERS TO ROLE HOL_RESTRICTED;
GRANT SELECT ON VIEW INVESTIGATION_CASES TO ROLE HOL_RESTRICTED;
GRANT SELECT ON VIEW INVESTIGATION_SARS TO ROLE HOL_RESTRICTED;
GRANT SELECT ON TABLE FRAUD_MULE_PAYMENTS TO ROLE HOL_RESTRICTED;
GRANT SELECT ON TABLE MATCH_DECISIONS TO ROLE HOL_RESTRICTED;

CREATE OR REPLACE SEMANTIC VIEW SV_FRAUD_INVESTIGATIONS
  TABLES (
    customers AS {{ LAB_DB }}.APPS.INVESTIGATION_CUSTOMERS PRIMARY KEY (CUSTOMER_ID)
      WITH SYNONYMS = ('customers', 'victims') COMMENT = 'Retail customers',
    mentions AS {{ LAB_DB }}.APPS.FRAUD_REVIEW_QUEUE PRIMARY KEY (MENTION_ID)
      WITH SYNONYMS = ('name mentions', 'review queue', 'alerts') COMMENT = 'Outside name mentions and their best candidate customer',
    decisions AS {{ LAB_DB }}.APPS.MATCH_DECISIONS
      WITH SYNONYMS = ('investigator decisions') COMMENT = 'Decisions investigators recorded in the app',
    cases AS {{ LAB_DB }}.APPS.INVESTIGATION_CASES PRIMARY KEY (CASE_ID)
      WITH SYNONYMS = ('fraud cases', 'scams', 'investigations') COMMENT = 'One row per fraud investigation',
    sars AS {{ LAB_DB }}.APPS.INVESTIGATION_SARS PRIMARY KEY (SAR_ID)
      WITH SYNONYMS = ('suspicious activity reports') COMMENT = 'Suspicious Activity Reports filed',
    payments AS {{ LAB_DB }}.APPS.FRAUD_MULE_PAYMENTS PRIMARY KEY (TXN_ID)
      WITH SYNONYMS = ('scam payments', 'mule payments') COMMENT = 'Scam payments and the mule account that received them (synthetic)'
  )
  RELATIONSHIPS (
    mention_customer AS mentions (CANDIDATE_CUSTOMER_ID) REFERENCES customers,
    decision_mention AS decisions (MENTION_ID) REFERENCES mentions,
    case_customer AS cases (CUSTOMER_ID) REFERENCES customers,
    sar_customer AS sars (CUSTOMER_ID) REFERENCES customers,
    payment_customer AS payments (CUSTOMER_ID) REFERENCES customers
  )
  FACTS (
    mentions.score AS SCORE, cases.loss AS LOSS_GBP, payments.amount AS AMOUNT_GBP
  )
  DIMENSIONS (
    customers.customer_id AS CUSTOMER_ID, customers.customer_name AS CUSTOMER_NAME WITH SYNONYMS = ('name'),
    customers.city AS CITY WITH SYNONYMS = ('town'), customers.segment AS SEGMENT,
    mentions.mention_id AS MENTION_ID, mentions.source AS SOURCE WITH SYNONYMS = ('list', 'where the name came from'),
    mentions.suggested AS SUGGESTED WITH SYNONYMS = ('suggested decision', 'match status'), mentions.mention_town AS TOWN,
    decisions.decision AS DECISION WITH SYNONYMS = ('outcome'), decisions.decided_by AS DECIDED_BY WITH SYNONYMS = ('investigator'),
    decisions.decided_day AS DECIDED_AT::DATE,
    cases.case_id AS CASE_ID, cases.fraud_type AS FRAUD_TYPE WITH SYNONYMS = ('scam type'), cases.case_decision AS DECISION,
    cases.case_status AS STATUS, cases.reported_month AS DATE_TRUNC('month', REPORTED_TS)::DATE,
    sars.sar_pattern AS PATTERN, sars.sar_action AS ACTION, sars.filed_month AS DATE_TRUNC('month', FILED_TS)::DATE,
    payments.mule_account AS MULE_ACCOUNT WITH SYNONYMS = ('beneficiary', 'mule'), payments.payment_fraud_type AS FRAUD_TYPE
  )
  METRICS (
    mentions.mention_count AS COUNT(mentions.mention_id) COMMENT = 'Number of name mentions in the queue',
    mentions.to_review AS COUNT_IF(mentions.suggested = 'REVIEW') COMMENT = 'Mentions suggested for review',
    mentions.suggested_matches AS COUNT_IF(mentions.suggested = 'MATCH') COMMENT = 'Mentions suggested as a match',
    decisions.decision_count AS COUNT(decisions.decision) COMMENT = 'Decisions recorded',
    decisions.escalations AS COUNT_IF(decisions.decision = 'ESCALATED') COMMENT = 'Decisions escalated',
    cases.case_count AS COUNT(cases.case_id) COMMENT = 'Number of fraud cases',
    cases.total_loss AS SUM(cases.loss) WITH SYNONYMS = ('fraud losses') COMMENT = 'Total fraud loss in GBP',
    sars.sar_count AS COUNT(sars.sar_id) COMMENT = 'Number of SARs filed',
    payments.scam_value AS SUM(payments.amount) COMMENT = 'Value of scam payments to mule accounts in GBP',
    payments.mule_accounts AS COUNT(DISTINCT payments.mule_account) COMMENT = 'Number of mule accounts paid'
  )
  COMMENT = 'APP0: fraud investigations for the APP1 Ask panel: queue, decisions, cases, SARs and mule payments'
  AI_SQL_GENERATION 'Amounts are GBP. A mention is an outside name mention; its candidate is the customer it may refer to. Mule accounts are synthetic.';

GRANT SELECT ON SEMANTIC VIEW SV_FRAUD_INVESTIGATIONS TO ROLE HOL_RESTRICTED;
