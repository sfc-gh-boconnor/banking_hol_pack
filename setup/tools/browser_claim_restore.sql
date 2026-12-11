-- Put spare seats back after a browser claim test (setup/tools/browser_claim_test.py).
-- A claim (LAB.CLAIM_SPARE) sets FIRST_NAME, LAST_NAME, EMAIL, TEAM and IS_SPARE = FALSE on the seat's row in
-- LAB.ATTENDEES, and FIRST_NAME, LAST_NAME and EMAIL on the Snowflake user. This puts both back to how ZTGETH's
-- unclaimed spare seats were on 11 Dec 2026 ('Spare' 'seat', no email, no team, spare), for the seats named below only.
-- Edit the IN list to the seats the test used. Run as ACCOUNTADMIN.
--   snow sql <connection args> --role ACCOUNTADMIN --enable-templating NONE -f setup/tools/browser_claim_restore.sql
UPDATE BANKING_HOL.LAB.ATTENDEES
   SET FIRST_NAME = 'Spare', LAST_NAME = 'seat', EMAIL = NULL, TEAM = NULL, IS_SPARE = TRUE, UPDATED_AT = CURRENT_TIMESTAMP()
 WHERE USER_NAME IN ('ATTENDEE_002', 'ATTENDEE_003') AND EMAIL LIKE 'test-%@example.com';
ALTER USER ATTENDEE_002 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_003 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
SELECT USER_NAME, FIRST_NAME, LAST_NAME, EMAIL, TEAM, IS_SPARE FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME IN ('ATTENDEE_002', 'ATTENDEE_003') ORDER BY 1;
