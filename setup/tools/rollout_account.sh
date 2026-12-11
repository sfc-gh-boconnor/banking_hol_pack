#!/bin/bash
# Roll the current build out to one provisioned event account (hol-update-accounts, scripted).
#   setup/tools/rollout_account.sh <ACCOUNT> <hol_coco_admin.pem> [app_min,app_max] [warehouse_max_clusters]
# Steps: refuse if provisioning is active -> 23 grant + 11 loader -> demo Rebuild (about 12 min) ->
# 12 files already run by the Rebuild -> app deploy -> re-grant USAGE -> instances -> warehouse ceiling -> report.
# Needs the HOL_COCO_ADMIN key. Safe to re-run. Logs go to /tmp/rollout_<code>_*.log.
set -uo pipefail
ACCT="$1"; KEY="$2"; INST="${3:-2,6}"; WHMAX="${4:-8}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; CODE="${ACCT##*_}"
X=(-x --account "$ACCT" --user HOL_COCO_ADMIN --authenticator SNOWFLAKE_JWT --private-key-file "$KEY" --warehouse BANKING_WH)
sql() { snow sql "${X[@]}" --role "$1" --enable-templating NONE --format CSV -q "$2" 2>&1 | grep -v -i "warn"; }
say() { echo "$(date +%H:%M:%S) [$CODE] $*"; }
cd "$ROOT"
say "identity: $(sql ACCOUNTADMIN "SELECT CURRENT_ACCOUNT_NAME() || ' / ' || CURRENT_USER() || ' / ' || CURRENT_ROLE()" | tail -1)"
ACTIVE=$(sql ACCOUNTADMIN "SELECT COUNT_IF(STATUS IN ('RUNNING','PENDING') AND UPDATED_AT > DATEADD(minute,-30,CURRENT_TIMESTAMP())) FROM BANKING_HOL.LAB.PROVISION_JOBS" | tail -1)
[[ "$ACTIVE" == "0" ]] || { say "STOP: $ACTIVE provisioning jobs touched in the last 30 minutes"; exit 3; }
sql HOL_ADMIN "GRANT USAGE ON PROCEDURE BANKING_HOL.MARKETS.IB_TRAIN_MOMENTUM(VARCHAR) TO ROLE HOL_ADMIN" >/dev/null
snow sql "${X[@]}" --role ACCOUNTADMIN --enable-templating NONE -f setup/11_lab_data_loader.sql > /tmp/rollout_${CODE}_loader.log 2>&1 || { say "loader install FAILED"; exit 4; }
say "loader installed; rebuilding the demo"
if [[ -z "${SKIP_REBUILD:-}" ]]; then
  snow sql "${X[@]}" --role HOL_ADMIN --format CSV -q "CALL BANKING_HOL.LAB.LOAD_LAB_DATA('DEMO')" > /tmp/rollout_${CODE}_rebuild.log 2>&1 || { say "demo rebuild FAILED"; tail -5 /tmp/rollout_${CODE}_rebuild.log; exit 5; }
  say "$(grep -o 'Loaded DEMO.*' /tmp/rollout_${CODE}_rebuild.log | head -1)"
fi
say "deploying the app"
( cd lab-companion && snow app deploy "${X[@]}" --role HOL_ADMIN > /tmp/rollout_${CODE}_deploy.log 2>&1 ) || { say "deploy FAILED"; tail -5 /tmp/rollout_${CODE}_deploy.log; exit 6; }
MIN="${INST%,*}"; MAX="${INST#*,}"
sql HOL_ADMIN "GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION TO ROLE HOL_PARTICIPANT; GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION TO ROLE HOL_RESTRICTED; DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY='APP_INSTANCES'; INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('APP_INSTANCES','$INST'); ALTER APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION SET MIN_INSTANCES = $MIN MAX_INSTANCES = $MAX" >/dev/null
sql ACCOUNTADMIN "ALTER WAREHOUSE BANKING_WH SET MAX_CLUSTER_COUNT = $WHMAX" >/dev/null
sql ACCOUNTADMIN "SELECT 'app', \"status\" FROM (SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB)" >/dev/null 2>&1
say "report:"
sql ACCOUNTADMIN "SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB; SELECT \"status\", \"min_instances\", \"max_instances\", REGEXP_SUBSTR(\"source\", 'VERSION\$[0-9]+') AS VERSION FROM TABLE(RESULT_SCAN(LAST_QUERY_ID())); SHOW WAREHOUSES LIKE 'BANKING_WH'; SELECT \"size\", \"min_cluster_count\", \"max_cluster_count\" FROM TABLE(RESULT_SCAN(LAST_QUERY_ID())); SELECT (SELECT COUNT(*) FROM BANKING_DEMO.INSIGHTS.DEMO_IB_PICKS) IB_PICKS, (SELECT COUNT(*) FROM BANKING_DEMO.EXEC.DEMO_LIVE_SEND) LIVE_SEND, (SELECT COUNT(*) FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME LIKE 'ATTENDEE\\_%') SEATS, (SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY='APP_INSTANCES') APP_INSTANCES" | grep -v "^name,\|^created_on"
say "done"
