-- Remove what setup/tools/browser_actions_test.py wrote: its messages and profile job titles (tagged
-- [loadtest]) and the raise-hand requests of the seats the test claimed (fake test email). Run BEFORE the restore, as
-- ACCOUNTADMIN, then put the seats back with setup/tools/browser_claim_restore.sql.
--   snow sql <connection args> --role ACCOUNTADMIN --enable-templating NONE -f setup/tools/browser_actions_cleanup.sql
DELETE FROM BANKING_HOL.LAB.MESSAGE_READS WHERE MESSAGE_ID IN (SELECT MESSAGE_ID FROM BANKING_HOL.LAB.MESSAGES WHERE BODY LIKE '[loadtest]%');
DELETE FROM BANKING_HOL.LAB.MESSAGES WHERE BODY LIKE '[loadtest]%';
DELETE FROM BANKING_HOL.LAB.HELP_REQUESTS
 WHERE USER_NAME IN (SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES WHERE EMAIL LIKE 'test-%@example.com');
DELETE FROM BANKING_HOL.LAB.PEOPLE WHERE JOB_TITLE = '[loadtest]';
SELECT (SELECT COUNT(*) FROM BANKING_HOL.LAB.MESSAGES) AS MESSAGES_LEFT,
       (SELECT COUNT(*) FROM BANKING_HOL.LAB.HELP_REQUESTS) AS HELP_REQUESTS_LEFT,
       (SELECT COUNT(*) FROM BANKING_HOL.LAB.PEOPLE) AS PEOPLE_LEFT;
