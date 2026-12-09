#!/usr/bin/env bash
# =====================================================
# BANKING HOL PACK - KEY-PAIR SERVICE USER HOL_COCO_ADMIN
#
# Creates (or replaces) HOL_COCO_ADMIN with the given public key, ACCOUNTADMIN and HOL_ADMIN, so the lab owner can
# change the app and labs with Cortex Code in an account where the event login has no ACCOUNTADMIN.
#   bash setup/00_service_user.sh <snow-connection> <public-key-file>
# provision_account.sh runs this first (--service-key, or .keys/local/hol_coco_admin.pub); DataOps Configure passes
# dataops-integration/service_keys/<event-slug>.pub. Make keys with setup/tools/service_key.py keygen.
# INSTALL.sql never runs it: the repo is public, so other people's installs must not get this user.
# =====================================================
set -euo pipefail
CONN="${1:?usage: 00_service_user.sh <snow-connection> <public-key-file>}"
PUB="${2:?usage: 00_service_user.sh <snow-connection> <public-key-file>}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SQL=$(mktemp) LOG=$(mktemp)
trap 'rm -f "$SQL" "$LOG"' EXIT
python3 "$ROOT/setup/tools/service_key.py" sql "$PUB" > "$SQL"
if ! snow sql -c "$CONN" -f "$SQL" > "$LOG" 2>&1 || grep -q "─ Error" "$LOG"; then
  # the log can echo the SQL, which holds only the public key
  echo "FAILED: HOL_COCO_ADMIN"; grep -A6 "─ Error" "$LOG" | head -12 || tail -12 "$LOG"
  exit 1
fi
echo "HOL_COCO_ADMIN ready (key-pair sign-in, ACCOUNTADMIN)"
