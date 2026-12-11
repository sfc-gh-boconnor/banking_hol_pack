-- =====================================================
-- 25: Snowflake CoCo for Excel, for IB4's optional last step ("Ask Holly from Excel").
--
-- Based on step 10 of Colm Moynihan's holly-labs (https://github.com/sfc-gh-cmoynihan/holly-labs).
-- An OAuth integration is the one account-level piece the Excel add-in needs. Attendees can't create
-- it, so setup/00_admin_provision.sql makes it once (owned by HOL_ADMIN, so this file can read its ID). Attendees sign in to Excel with their own user and role
-- (HOL_U_<USER>, which is not an admin role, so the add-in accepts it).
--   COCO_EXCEL_OAUTH                  public OAuth client for the add-in, with PKCE (made in 00)
--   LAB.EXCEL_CONNECTION_INFO()       the account name and OAuth client ID to type into the add-in
--                                     (a public client ID is not a secret: it is kept in SETUP_CONFIG,
--                                     because a procedure can't call SYSTEM$SHOW_OAUTH_CLIENT_SECRETS)
-- =====================================================
USE ROLE HOL_ADMIN;
-- a public client's ID is not a secret; the secret stays out of the table
DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'EXCEL_OAUTH_CLIENT_ID';
INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE)
  SELECT 'EXCEL_OAUTH_CLIENT_ID', PARSE_JSON(SYSTEM$SHOW_OAUTH_CLIENT_SECRETS('COCO_EXCEL_OAUTH')):OAUTH_CLIENT_ID::VARCHAR;

CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.EXCEL_CONNECTION_INFO()
  RETURNS VARIANT
  LANGUAGE SQL
  COMMENT = 'IB4: what to enter in the Snowflake CoCo for Excel add-in (account, OAuth client ID)'
  EXECUTE AS OWNER
AS
$$
DECLARE
    client_id VARCHAR;
BEGIN
    SELECT MAX(VALUE) INTO :client_id FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'EXCEL_OAUTH_CLIENT_ID';
    RETURN OBJECT_CONSTRUCT(
        'account', CURRENT_ORGANIZATION_NAME() || '-' || CURRENT_ACCOUNT_NAME(),
        'oauth_client_id', :client_id,
        'manifest_url', 'https://ai.snowflake.com/static/excel/releases/prod/manifest.xml');
END;
$$;
GRANT USAGE ON PROCEDURE BANKING_HOL.LAB.EXCEL_CONNECTION_INFO() TO ROLE HOL_PARTICIPANT;
