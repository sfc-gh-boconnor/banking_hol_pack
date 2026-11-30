#!/usr/bin/env bash
# =====================================================
# BANKING HOL PACK - INSTALL THE LAB COMPANION
#
# Builds and deploys the Lab Companion (React app on Snowflake App Runtime),
# shares it with attendees and prints its URL. Run after the lab objects
# exist (INSTALL.sql, or steps 1-5 of provision_account.sh):
#   ./setup/install_lab_companion.sh <snow-connection-name>
#
# Needs: Snowflake CLI 3.26+ (snow) and python3; Node.js is not needed locally -
# the app is built inside Snowflake. The connection must use a user with
# ACCOUNTADMIN, and the account must support Snowflake App Runtime.
# =====================================================
set -euo pipefail

CONN="${1:?usage: install_lab_companion.sh <snow-connection-name>}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Building and deploying the Lab Companion inside Snowflake (~5 min)..."
( cd "$ROOT/lab-companion" && snow app deploy --connection "$CONN" --role HOL_ADMIN ) > /tmp/hol_app.log 2>&1 || {
  echo "FAILED: Lab Companion deploy (see /tmp/hol_app.log)."
  echo "If the log mentions App Runtime not being available, this account does not support it."
  exit 1
}
# Every lab role opens the app (USAGE on the LAB schema comes from setup/04)
for ROLE in HOL_PARTICIPANT HOL_RESTRICTED; do
  snow sql -c "$CONN" --role HOL_ADMIN -q "GRANT USAGE ON APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION TO ROLE $ROLE" > /dev/null
done
# A deploy resets the instance count to app.yml's 1: put back what a multi-user lab sized it to (LAB.APPLY_CAPACITY)
INSTANCES=$(snow sql -c "$CONN" --role HOL_ADMIN --format json -q "SELECT MAX(VALUE) AS V FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'APP_INSTANCES'" 2>/dev/null \
      | python3 -c "import json,sys; v=(json.load(sys.stdin)[0]['V'] or ''); lo,hi=(v.split(',')+['',''])[:2]; print(f'{int(lo)} {int(hi)}' if lo.isdigit() and hi.isdigit() and 1<=int(lo)<=int(hi)<=10 else '')" 2>/dev/null || true)
if [ -n "$INSTANCES" ] && [ "$INSTANCES" != "1 1" ]; then
  set -- $INSTANCES
  snow sql -c "$CONN" --role HOL_ADMIN -q "ALTER APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION SET MIN_INSTANCES = $1 MAX_INSTANCES = $2" > /dev/null
  echo "Lab Companion instances: $1-$2"
fi

URL=$(snow sql -c "$CONN" --role HOL_ADMIN --format json -q "SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB" 2>/dev/null \
      | python3 -c "import json,sys; print(json.load(sys.stdin)[0]['url'])")
printf 'Lab Companion: https://%s\n' "$URL"
