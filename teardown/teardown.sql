-- =====================================================
-- BANKING HOL PACK - TEARDOWN (facilitator)
-- Removes everything the lab created. Run as ACCOUNTADMIN.
-- First remove the Lab Companion app (from the repo root):
--   (cd lab-companion && snow app teardown --force --connection <conn> --role HOL_ADMIN)
-- To clear attendee work but keep the lab, use CALL BANKING_HOL.LAB.LOAD_LAB_DATA('RESET')
-- (Facilitator page > Reset attendee work) instead.
-- =====================================================

USE ROLE ACCOUNTADMIN;

-- Remove the provisioned shared demo. Use an explicit attendee reset before teardown
-- if known legacy attendee agents in the shared schema should also be removed.
DROP AGENT IF EXISTS SNOWFLAKE_INTELLIGENCE.AGENTS.PAYMENTS_OPS_COWORK;

-- GOV6 Business Ontology Domains ("Retail Bank <user>"): account-level, so they outlive the database
EXECUTE IMMEDIATE $$
DECLARE
  c CURSOR FOR SELECT D.VALUE:name::VARCHAR AS NAME FROM (SELECT PARSE_JSON(SYSTEM$GET_ONTOLOGY_SUMMARY()) AS S) X, LATERAL FLATTEN(INPUT => X.S:domains) D WHERE D.VALUE:name::VARCHAR LIKE 'Retail Bank %';
  filt VARCHAR;
  n INTEGER DEFAULT 0;
BEGIN
  FOR r IN c DO
    filt := '{"domainFilter":"' || r.NAME || '"}';
    EXECUTE IMMEDIATE 'SELECT SYSTEM$DELETE_ALL_ONTOLOGY_ASSOCIATIONS(''' || filt || ''')';
    EXECUTE IMMEDIATE 'SELECT SYSTEM$DELETE_ALL_ONTOLOGY_RELATIONSHIPS(''' || filt || ''')';
    EXECUTE IMMEDIATE 'SELECT SYSTEM$DELETE_ALL_ONTOLOGY_TERM_DRAFTS(''' || filt || ''')';
    EXECUTE IMMEDIATE 'SELECT SYSTEM$DELETE_ALL_ONTOLOGY_TERMS(''' || filt || ''')';
    EXECUTE IMMEDIATE 'SELECT SYSTEM$DELETE_ONTOLOGY_DOMAIN(''' || r.NAME || ''')';
    n := n + 1;
  END FOR;
  RETURN n || ' Business Ontology Domain(s) removed';
EXCEPTION WHEN OTHER THEN RETURN 'Business Ontology not available or already clear: ' || SQLERRM;
END;
$$;

-- DE3 Postgres source: mirror first (it drops its target database), then the instance, then the policy
EXECUTE IMMEDIATE $$
BEGIN
  CALL SNOWFLAKE.POSTGRES.DROP_MIRROR(mirror_name => 'payments_mirror', drop_target_database => TRUE);
EXCEPTION
  WHEN OTHER THEN RETURN 'no payments_mirror';
END;
$$;
DROP DATABASE IF EXISTS PAYMENTS_MIRROR;
DROP POSTGRES INSTANCE IF EXISTS HOL_PAYMENTS_PG;
DROP NETWORK POLICY IF EXISTS HOL_PG_POLICY;
DROP INTEGRATION IF EXISTS HOL_PG_SECRET_INTEGRATION;

-- Policies must be detached before the objects they protect can be dropped cleanly
ALTER TAG IF EXISTS BANKING_HOL.GOVERNANCE.DATA_SENSITIVITY UNSET MASKING POLICY BANKING_HOL.GOVERNANCE.MASK_RESTRICTED_STRING;
DROP TABLE IF EXISTS BANKING_HOL.GOVERNANCE.ACCOUNT_REGISTER;

-- Multi-user lab (setup/17): each attendee's database, role and user. Read the list before BANKING_HOL goes.
EXECUTE IMMEDIATE $$
DECLARE
    c CURSOR FOR SELECT USER_NAME, LAB_DB, LAB_ROLE FROM BANKING_HOL.LAB.ATTENDEES;
BEGIN
    FOR a IN c DO
        EXECUTE IMMEDIATE 'DROP DATABASE IF EXISTS ' || a.LAB_DB;
        EXECUTE IMMEDIATE 'DROP ROLE IF EXISTS ' || a.LAB_ROLE;
        EXECUTE IMMEDIATE 'DROP ROLE IF EXISTS HOL_R_' || SUBSTR(a.LAB_DB, 5);
        EXECUTE IMMEDIATE 'DROP USER IF EXISTS "' || REPLACE(a.USER_NAME, '"', '""') || '"';
    END FOR;
    RETURN 'attendees removed';
EXCEPTION
    WHEN OTHER THEN RETURN 'no multi-user attendees';   -- setup/17 never ran
END;
$$;

-- Hackathon mode (setup/18): each team's database, role and mentor agent. Read the list before BANKING_HOL goes.
EXECUTE IMMEDIATE $$
DECLARE
    c CURSOR FOR SELECT TEAM_DB, TEAM_ROLE, MENTOR_AGENT FROM BANKING_HOL.LAB.HACK_TEAMS;
BEGIN
    FOR t IN c DO
        IF (t.MENTOR_AGENT IS NOT NULL) THEN
            EXECUTE IMMEDIATE 'DROP AGENT IF EXISTS ' || t.MENTOR_AGENT;
        END IF;
        EXECUTE IMMEDIATE 'DROP DATABASE IF EXISTS ' || t.TEAM_DB;
        EXECUTE IMMEDIATE 'DROP ROLE IF EXISTS ' || t.TEAM_ROLE;
    END FOR;
    RETURN 'hackathon teams removed';
EXCEPTION
    WHEN OTHER THEN RETURN 'no hackathon teams';   -- setup/18 never ran
END;
$$;
DROP ROLE IF EXISTS HOL_JUDGE;
-- the lab owner's key-pair admin (setup/00_service_user.sh)
DROP USER IF EXISTS HOL_COCO_ADMIN;

-- Multi-user notebook pools: NOTEBOOK_POOL_2, _3, ... (one per 100 attendees) and their HOL_NB_ roles.
-- NOTEBOOK_POOL itself belongs to the event platform and stays.
EXECUTE IMMEDIATE $$
BEGIN
    FOR i IN 1 TO 20 DO
        IF (i > 1) THEN
            BEGIN
                EXECUTE IMMEDIATE 'ALTER COMPUTE POOL IF EXISTS NOTEBOOK_POOL_' || i || ' STOP ALL';
                EXECUTE IMMEDIATE 'DROP COMPUTE POOL IF EXISTS NOTEBOOK_POOL_' || i;
            EXCEPTION
                WHEN OTHER THEN NULL;   -- still stopping: re-run teardown in a minute
            END;
        END IF;
        EXECUTE IMMEDIATE 'DROP ROLE IF EXISTS HOL_NB_' || i;
    END FOR;
    RETURN 'notebook pools removed';
END;
$$;

-- Lab database (Iceberg tables on Snowflake-managed storage are dropped with it)
DROP APPLICATION SERVICE IF EXISTS BANKING_HOL.LAB.LAB_COMPANION;
DROP DATABASE IF EXISTS BANKING_HOL;

-- Executive demo (setup/12a-12e) and the map tiles integration it uses
DROP DATABASE IF EXISTS BANKING_DEMO;
DROP INTEGRATION IF EXISTS BASEMAP_ACCESS_INTEGRATION;

-- Marketplace knowledge extension (re-install with setup/00 if needed)
DROP DATABASE IF EXISTS SNOWFLAKE_DOCS_CKE;

DROP WAREHOUSE IF EXISTS BANKING_WH;

-- Lab Git repository (setup/git_repo.sql / INSTALL.sql)
DROP DATABASE IF EXISTS BANKING_HOL_SETUP;
DROP API INTEGRATION IF EXISTS BANKING_HOL_GITHUB;

DROP ROLE IF EXISTS HOL_RESTRICTED;
DROP ROLE IF EXISTS HOL_HELPER;
DROP ROLE IF EXISTS HOL_LAB_OPS;
DROP ROLE IF EXISTS HOL_PARTICIPANT;
DROP ROLE IF EXISTS HOL_ADMIN;

-- SNOWFLAKE_INTELLIGENCE database is shared account infrastructure - left in place.

SELECT 'Teardown complete' AS STATUS;
