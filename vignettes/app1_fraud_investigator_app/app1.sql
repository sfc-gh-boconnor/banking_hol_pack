-- =====================================================
-- APP1: BUILD AND SHIP THE FRAUD INVESTIGATOR APP - reference deploy and checks
-- The app is built in a workspace (+ Add new > Next.js App, Preview, Deploy). If that
-- isn't possible, deploy the finished version in reference/ from a terminal, as
-- HOL_PARTICIPANT, with the Snowflake CLI (3.26 or later):
--
--   cd vignettes/app1_fraud_investigator_app/reference
--   snow app deploy --role HOL_PARTICIPANT
--
-- reference/app.yml deploys FRAUD_INVESTIGATOR to BANKING_HOL.APPS on warehouse BANKING_WH
-- with BASEMAP_ACCESS_INTEGRATION (delete those two lines on an account without it).
-- Then run the statements below. Needs APP0's objects (or the app_foundation Fast-forward)
-- and the caller grants in setup/00_admin_provision.sql.
-- =====================================================
USE ROLE HOL_PARTICIPANT;
USE SECONDARY ROLES NONE;
USE WAREHOUSE BANKING_WH;
USE SCHEMA BANKING_HOL.APPS;

-- 1. Is it running, and where?
SHOW APPLICATION SERVICES LIKE 'FRAUD_INVESTIGATOR' IN SCHEMA BANKING_HOL.APPS;

-- 2. Share it with restricted investigators (USAGE on the app; they already have USAGE on
--    BANKING_HOL and APPS, and SELECT on what the app shows them)
GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.APPS.FRAUD_INVESTIGATOR TO ROLE HOL_RESTRICTED;
SHOW GRANTS ON APPLICATION SERVICE BANKING_HOL.APPS.FRAUD_INVESTIGATOR;

-- 3. Check: decisions are being saved, with the investigator's name (not the app's)
SELECT DECISION, COUNT(*) AS DECISIONS, MAX(DECIDED_AT) AS LATEST, LISTAGG(DISTINCT DECIDED_BY, ', ') AS BY_WHOM
FROM MATCH_DECISIONS GROUP BY 1;

-- 4. What the app's caller's-rights queries see for a restricted investigator
USE ROLE HOL_RESTRICTED;
SELECT EVIDENCE_TYPE, REF_ID, LEFT(TEXT, 60) AS TEXT FROM CASE_EVIDENCE LIMIT 3;
USE ROLE HOL_PARTICIPANT;
