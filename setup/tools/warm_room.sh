#!/bin/bash
# Warm a lab account for a big room, by hand (hol-warm-room). The scheduled WAKE task does the same on its own.
#   setup/tools/warm_room.sh <ACCOUNT> <hol_coco_admin.pem> <install|warm|status|cool|schedule>
#   install   (re)create the wake procedures from setup/05_wake_schedule.sql (ROOM_WARMTH and the steps that call it)
#   warm      CALL WAKE_LAB() now: app resumed and kept awake, every app instance up, warehouse clusters held,
#             notebook pools warmed; then waits until every instance is running (each warms the demo as it starts)
#   status    app instances (current of min..max), BANKING_WH clusters, the wake/settle/sleep tasks and the sessions
#   cool      ROOM_WARMTH('SLEEP') only: app back to its usual range, BANKING_WH to 1 cluster. Unlike SLEEP_LAB it
#             leaves the room password, attendee apps and auto-suspend alone, so it is safe before the event
#   schedule  rebuild the wake/settle/sleep tasks from LAB_SESSIONS with WAKE_LEAD_MINUTES (default 60)
# Needs the HOL_COCO_ADMIN key. Run it after any app deploy: a deploy resets the instances to app.yml.
set -uo pipefail
ACCT="$1"; KEY="$2"; MODE="${3:-status}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; CODE="${ACCT##*_}"
X=(-x --account "$ACCT" --user HOL_COCO_ADMIN --authenticator SNOWFLAKE_JWT --private-key-file "$KEY" --warehouse BANKING_WH)
sql() { snow sql "${X[@]}" --role "$1" --enable-templating NONE --format CSV -q "$2" 2>&1 | grep -v -i "warn"; }
last() { grep -v '^[[:space:]]*$' | tail -1; }
say() { echo "$(date +%H:%M:%S) [$CODE] $*"; }
APP="SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB; SELECT \"status\" || ' ' || \"current_instances\" || ' of ' || \"min_instances\" || '..' || \"max_instances\" FROM TABLE(RESULT_SCAN(LAST_QUERY_ID()))"
WH="SHOW WAREHOUSES LIKE 'BANKING_WH'; SELECT \"state\" || ' ' || \"size\" || ', clusters ' || \"started_clusters\" || ' running, ' || \"min_cluster_count\" || '..' || \"max_cluster_count\" FROM TABLE(RESULT_SCAN(LAST_QUERY_ID()))"
cd "$ROOT"
say "identity: $(sql ACCOUNTADMIN "SELECT CURRENT_ACCOUNT_NAME() || ' / ' || CURRENT_USER()" | last)"
case "$MODE" in
  install)
    snow sql "${X[@]}" --role ACCOUNTADMIN --enable-templating NONE -f setup/05_wake_schedule.sql > /tmp/warm_${CODE}_install.log 2>&1 || { say "install FAILED"; tail -5 /tmp/warm_${CODE}_install.log; exit 4; }
    say "wake procedures installed (existing tasks keep their times)" ;;
  warm)
    say "$(sql HOL_ADMIN "CALL BANKING_HOL.LAB.WAKE_LAB()" | last)"
    for _ in $(seq 1 60); do
      S=$(sql HOL_ADMIN "$APP" | last); say "app $S"
      read -r ST CUR _ RANGE <<< "$S"
      [[ "$ST" == "RUNNING" && "$CUR" == "${RANGE%%..*}" ]] && break
      sleep 20
    done
    say "warehouse $(sql ACCOUNTADMIN "$WH" | last)" ;;
  status)
    say "app $(sql HOL_ADMIN "$APP" | last)"
    say "warehouse $(sql ACCOUNTADMIN "$WH" | last)"
    sql HOL_ADMIN "SHOW TASKS LIKE 'LAB_%TASK%' IN SCHEMA BANKING_HOL.LAB; SELECT \"name\" || ' ' || \"state\" || ' ' || \"schedule\" FROM TABLE(RESULT_SCAN(LAST_QUERY_ID())) ORDER BY 1" | grep "^LAB_" | sed "s/^/  task /"
    sql HOL_ADMIN "SELECT 'session ' || START_AT::STRING || ' to ' || END_AT::STRING FROM BANKING_HOL.LAB.LAB_SESSIONS ORDER BY START_AT" | grep "^session" | sed "s/^/  /" ;;
  cool)
    say "$(sql HOL_ADMIN "CALL BANKING_HOL.LAB.ROOM_WARMTH('SLEEP')" | last)" ;;
  schedule)
    LEAD=$(sql HOL_ADMIN "SELECT COALESCE(MAX(TRY_TO_NUMBER(VALUE)), 60) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'WAKE_LEAD_MINUTES'" | last)
    say "$(sql HOL_ADMIN "CALL BANKING_HOL.LAB.SCHEDULE_SESSIONS($LEAD)" | tail -n +2 | tr -s ' \n' ' ' | cut -c1-400)" ;;
  *) echo "mode: install | warm | status | cool | schedule"; exit 2 ;;
esac
