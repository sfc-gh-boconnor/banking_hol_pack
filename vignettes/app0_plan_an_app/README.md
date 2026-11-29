# APP0: Build the investigation data with Cortex Code

| | |
|---|---|
| **Persona** | App Builder |
| **Time** | ~40 min |
| **Prerequisites** | Facilitator setup complete. No Git account needed. |

## Business question
> Fraud investigators get names from police reports, other banks and dispute forms, spelt every which way. They need one screen to see who each name probably is, where they are, who they're linked to and what we already know, and to record a decision. What should that app do, and what data does it need?

## What you'll build
- A one-page plan for a fraud investigator app, written with Cortex Code: who uses it, the screens, the data, the actions, and who can see what
- `APPS.FRAUD_REVIEW_QUEUE` and `APPS.MATCH_DECISIONS`: every outside name mention with its best candidate customer, and an empty table the app saves decisions to
- `APPS.CASE_LOCATIONS`: where each mention and candidate is, for the app's map
- `APPS.FRAUD_NETWORK_NODES` and `FRAUD_NETWORK_EDGES`: who each mention is linked to, for the app's network graph
- `APPS.CASE_EVIDENCE` with its notes protected, and the `APPS.SV_FRAUD_INVESTIGATIONS` semantic view for the app's Ask panel

## Steps
### Open Cortex Code
Where: Snowsight home page, the **Home / CoCo** toggle (top left) > **CoCo**
Media: app0_open_coco.mp4 | Home/CoCo toggle > CoCo > New session, then paste the planning prompt
1. At the top left of Snowsight, switch the toggle from **Home** to **CoCo**.
2. Close the **CoCo mode (preview)** pop-up if it appears.
3. Press **New session**.
**Tip:** everything in this pathway stays in your own Snowflake account. You don't need a Git account: Cortex Code and your workspace keep the code.
Expect: the Cortex Code screen with a **How can I help?** box

### Plan the app
```prompt
I want to build a web app for fraud investigators with Snowflake App Runtime (a Next.js app built in a Snowsight workspace). They receive names from police reports, other banks' mule referrals, dispute forms and our watchlist, in BANKING_HOL.RAW_DATA.RB_NAME_MENTIONS (NAME_AS_WRITTEN, DOB_AS_WRITTEN, TOWN, SOURCE_DESCRIPTION), and need to decide which of our customers in BANKING_HOL.RAW_DATA.RB_CUSTOMERS each one is, using that customer's fraud cases in BANKING_HOL.RAW_DATA.RB_FRAUD_CASES, SARs in RB_SAR_NARRATIVES and scam payments in RB_TRANSACTIONS. Look at those tables, then write a one-page plan: who uses the app, the screens (a queue, and a case view with a map, a network of who they're linked to, the evidence and a place to ask questions), the data each screen needs, the actions (confirm, reject, escalate), what gets saved and where (schema BANKING_HOL.APPS), which queries should run as the app and which as the person using it, and who should be able to see what. Write it in markdown with short headings, so I can save it as a file for when we build the app. Don't build anything yet.
```
**Tip:** planning first is the quickest way to a good app. Push back on the plan in plain English ("investigators also need the customer's branch") before anything is built.
**Important:** keep this plan. In APP1 you save it in your workspace and Cortex Code builds the app to it, so anything you change here ends up in the app.
Expect: a short plan with a queue, a case view, three decision buttons, a decisions table in `BANKING_HOL.APPS`, evidence read as the person using the app, and a note that a name match is a lead, not a fact

### Build the review queue
```prompt
Build the data for the plan as BANKING_HOL.APPS.FRAUD_REVIEW_QUEUE, one row per name mention. Find candidate customers whose LAST_NAME starts with the same 3 letters as the mention's surname (turn "SURNAME, First" round first). Score each candidate: 50 points if DATE_OF_BIRTH matches DOB_AS_WRITTEN (try DD/MM/YYYY and MM/DD/YYYY), 20 if the city matches TOWN, plus 0.3 times JAROWINKLER_SIMILARITY of the upper-cased names. Keep the best candidate per mention as CANDIDATE_CUSTOMER_ID, CANDIDATE_NAME, CANDIDATE_CITY and CANDIDATE_DOB, the mention's columns (MENTION_ID, SOURCE, SOURCE_DESCRIPTION, NAME_AS_WRITTEN, DOB_AS_WRITTEN, TOWN), DOB_MATCH, TOWN_MATCH, NAME_SIM, SCORE, SUGGESTED (MATCH at 75 or more, REVIEW from 45, otherwise NO_MATCH) and CANDIDATE_FRAUD_CASES (how many RB_FRAUD_CASES that customer has). Then show the count of mentions by SUGGESTED.
```
Expect: about 300 mentions: around 165 MATCH, 60 REVIEW and 70 NO_MATCH, with a handful of candidates who already have fraud cases
Check: app0_queue

### Create the decisions table
```prompt
Create an empty table BANKING_HOL.APPS.MATCH_DECISIONS for the app to save to: MENTION_ID, CUSTOMER_ID, DECISION (CONFIRMED, REJECTED or ESCALATED), NOTE, DECIDED_BY and DECIDED_AT defaulting to the current timestamp. Add a comment that DECIDED_BY is the investigator using the app, not the app owner.
```
**Important:** the app saves decisions with its own rights, so `CURRENT_USER()` in that insert would be the app. In APP1 the app looks up who is signed in with the viewer's rights and records them.
Expect: an empty `MATCH_DECISIONS` table in `BANKING_HOL.APPS`

### Put the mentions on the map
```prompt
For the app's map, create BANKING_HOL.APPS.TOWN_LOCATIONS: one point per town (TOWN, LAT, LON, CUSTOMERS), placed at the average HOME_LAT and HOME_LON of our customers in that CITY. Then create BANKING_HOL.APPS.CASE_LOCATIONS with one row per mention in FRAUD_REVIEW_QUEUE: MENTION_ID, MENTION_TOWN, MENTION_LAT, MENTION_LON (from TOWN_LOCATIONS), CANDIDATE_CUSTOMER_ID, the candidate's HOME_LAT, HOME_LON and HOME_H3_CELL, their home branch from BANKING_HOL.RETAIL.BRANCHES (HOME_BRANCH_ID, HOME_BRANCH, BRANCH_LAT, BRANCH_LON), DRIVE_TO_BRANCH_MIN from HOME_BRANCH_DRIVE_S, and MENTION_TO_HOME_KM, the distance in km between the mention's town and the candidate's home. Then show how many mentions have both points.
```
**Tip:** a mention in a town far from where the candidate lives is worth a second look; the app's map shows the two points side by side with the branch's drive-time catchment.
Expect: about 250 of the 300 mentions placed, with the distance from the mention's town to the candidate's home
Check: app0_locations

### Build the fraud network
Paste: a new SQL file in your workspace (**Projects > Workspaces > + Add new > SQL file**), then **Run all**
```sql
-- APP0 section 4: generated from app0.sql
USE SECONDARY ROLES NONE;
USE WAREHOUSE BANKING_WH;
USE SCHEMA BANKING_HOL.APPS;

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
```
**Tip:** the lab's payment names are generic, so this adds a synthetic layer of mule accounts that receive from several victims, the controllers they pay on to and the devices they share. Ask Cortex Code "Who is the top REVIEW mention linked to in FRAUD_NETWORK_EDGES?" to see it in words.
Expect: `FRAUD_NETWORK_NODES` with mentions, customers, mule accounts, controllers, devices, cases and SARs, and about 1,500 links in `FRAUD_NETWORK_EDGES`
Check: app0_network

### Protect the case evidence
Paste: the same SQL file, replacing what's there, then **Run all**
```sql
-- APP0 section 5: generated from app0.sql
USE SECONDARY ROLES NONE;
USE WAREHOUSE BANKING_WH;
USE SCHEMA BANKING_HOL.APPS;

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
```
**Important:** the masking policy decides per person. In APP1 the app reads this table as whoever is using it, so a restricted investigator sees that a note exists but not what it says.
Expect: `CASE_EVIDENCE` with about 560 notes, SARs and complaints, and `TEXT` masked for anyone without `HOL_PARTICIPANT`

### Give it a semantic layer
Paste: the same SQL file, replacing what's there, then **Run all**
```sql
-- APP0 section 6: generated from app0.sql
USE SECONDARY ROLES NONE;
USE WAREHOUSE BANKING_WH;
USE SCHEMA BANKING_HOL.APPS;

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
    customers AS BANKING_HOL.APPS.INVESTIGATION_CUSTOMERS PRIMARY KEY (CUSTOMER_ID)
      WITH SYNONYMS = ('customers', 'victims') COMMENT = 'Retail customers',
    mentions AS BANKING_HOL.APPS.FRAUD_REVIEW_QUEUE PRIMARY KEY (MENTION_ID)
      WITH SYNONYMS = ('name mentions', 'review queue', 'alerts') COMMENT = 'Outside name mentions and their best candidate customer',
    decisions AS BANKING_HOL.APPS.MATCH_DECISIONS
      WITH SYNONYMS = ('investigator decisions') COMMENT = 'Decisions investigators recorded in the app',
    cases AS BANKING_HOL.APPS.INVESTIGATION_CASES PRIMARY KEY (CASE_ID)
      WITH SYNONYMS = ('fraud cases', 'scams', 'investigations') COMMENT = 'One row per fraud investigation',
    sars AS BANKING_HOL.APPS.INVESTIGATION_SARS PRIMARY KEY (SAR_ID)
      WITH SYNONYMS = ('suspicious activity reports') COMMENT = 'Suspicious Activity Reports filed',
    payments AS BANKING_HOL.APPS.FRAUD_MULE_PAYMENTS PRIMARY KEY (TXN_ID)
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
```
**Tip:** the app's Ask panel sends questions to Cortex Analyst with this semantic view, then runs the SQL Analyst writes as the person asking. The views leave out the free text, so answers never include notes or narratives.
Expect: a semantic view that answers "fraud cases and losses by city": London first with 75 cases
Check: app0_semantic_view

## Check your work
`BANKING_HOL.APPS` has the review queue, the map locations, the fraud network, the protected evidence and `SV_FRAUD_INVESTIGATIONS`. APP1 builds the app on top of them.

## In your bank
In production the queue would come from AI5's Cortex Search matching once it's approved, and the network from your payments and device data rather than a synthetic layer. The pattern is the same: prepare and govern the data first, then the app is a thin, safe layer over it. A reference version of everything here is in `app0.sql`.
