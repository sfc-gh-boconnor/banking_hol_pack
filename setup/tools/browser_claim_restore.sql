-- Put spare seats back after a browser claim test (setup/tools/browser_claim_test.py).
-- A claim (LAB.CLAIM_SPARE) sets FIRST_NAME, LAST_NAME, EMAIL, TEAM and IS_SPARE = FALSE on the seat's row in
-- LAB.ATTENDEES, and FIRST_NAME, LAST_NAME and EMAIL on the Snowflake user. This puts both back to how an unclaimed spare
-- seat is made: 'Spare' 'seat', EMPTY STRINGS (not NULL) for email and team, spare. It touches only seats the test claimed
-- (their email is test-...@example.com), so real attendees are never changed. Run as ACCOUNTADMIN.
--   snow sql <connection args> --role ACCOUNTADMIN --enable-templating NONE -f setup/tools/browser_claim_restore.sql
EXECUTE IMMEDIATE $$
DECLARE
  c CURSOR FOR SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES
                WHERE USER_NAME LIKE 'ATTENDEE%' AND EMAIL LIKE 'test-%@example.com' ORDER BY 1;
  n INTEGER DEFAULT 0;
BEGIN
  FOR r IN c DO
    EXECUTE IMMEDIATE 'ALTER USER "' || r.USER_NAME || '" SET FIRST_NAME = ''Spare'' LAST_NAME = ''seat'' EMAIL = ''''';
    n := n + 1;
  END FOR;
  UPDATE BANKING_HOL.LAB.ATTENDEES
     SET FIRST_NAME = 'Spare', LAST_NAME = 'seat', EMAIL = '', TEAM = '', IS_SPARE = TRUE, UPDATED_AT = CURRENT_TIMESTAMP()
   WHERE USER_NAME LIKE 'ATTENDEE%' AND EMAIL LIKE 'test-%@example.com';
  RETURN 'restored ' || n || ' seats';
END;
$$;
SELECT COUNT(*) AS SEATS, COUNT_IF(IS_SPARE) AS SPARE, COUNT_IF(EMAIL LIKE 'test-%') AS TEST_EMAILS_LEFT,
       COUNT_IF(IS_SPARE AND FIRST_NAME = 'Spare' AND LAST_NAME = 'seat' AND EMAIL = '' AND TEAM = '') AS EXACT_SPARE
  FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME LIKE 'ATTENDEE%';
