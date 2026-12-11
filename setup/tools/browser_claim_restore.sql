-- Put spare seats back after a browser claim test (setup/tools/browser_claim_test.py).
-- A claim (LAB.CLAIM_SPARE) sets FIRST_NAME, LAST_NAME, EMAIL, TEAM and IS_SPARE = FALSE on the seat's row in
-- LAB.ATTENDEES, and FIRST_NAME, LAST_NAME and EMAIL on the Snowflake user. This puts both back to how an unclaimed spare
-- seat is made: 'Spare' 'seat', EMPTY STRINGS (not NULL) for email and team, spare. Only seats the test claimed are touched
-- (their email is test-...@example.com). Edit the range to the seats the test used. Run as ACCOUNTADMIN.
--   snow sql <connection args> --role ACCOUNTADMIN --enable-templating NONE -f setup/tools/browser_claim_restore.sql
UPDATE BANKING_HOL.LAB.ATTENDEES
   SET FIRST_NAME = 'Spare', LAST_NAME = 'seat', EMAIL = '', TEAM = '', IS_SPARE = TRUE, UPDATED_AT = CURRENT_TIMESTAMP()
 WHERE USER_NAME BETWEEN 'ATTENDEE_002' AND 'ATTENDEE_011' AND EMAIL LIKE 'test-%@example.com';
ALTER USER ATTENDEE_002 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_003 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_004 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_005 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_006 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_007 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_008 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_009 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_010 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
ALTER USER ATTENDEE_011 SET FIRST_NAME = 'Spare' LAST_NAME = 'seat' EMAIL = '';
SELECT USER_NAME, FIRST_NAME, LAST_NAME, EMAIL, TEAM, IS_SPARE, EMAIL IS NULL AS EMAIL_NULL FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME BETWEEN 'ATTENDEE_002' AND 'ATTENDEE_011' ORDER BY 1;
