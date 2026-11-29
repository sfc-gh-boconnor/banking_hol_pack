#!/usr/bin/env bash
# Test unpublished Fast-forward changes: upload the local setup/catchup/*.sql to a stage in the account
# and point RUN_CATCHUP at it (SETUP_CONFIG CATCHUP_SOURCE). Undo with --off, which goes back to the
# lab repo. Run as a role that can USE ROLE HOL_ADMIN.
#   bash setup/tools/stage_local_catchups.sh <connection> [--off]
set -euo pipefail
CONN="$1"; ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
if [[ "${2:-}" == "--off" ]]; then
  snow sql -c "$CONN" --enable-templating NONE -q "USE ROLE HOL_ADMIN; DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CATCHUP_SOURCE';" > /dev/null
  echo "Fast-forward reads the lab repo again"; exit 0
fi
snow sql -c "$CONN" --enable-templating NONE -q "USE ROLE HOL_ADMIN; CREATE STAGE IF NOT EXISTS BANKING_HOL.LAB.LOCAL_SETUP ENCRYPTION = (TYPE = 'SNOWFLAKE_SSE') COMMENT = 'Unpublished setup scripts under test (stage_local_catchups.sh)'; GRANT READ ON STAGE BANKING_HOL.LAB.LOCAL_SETUP TO ROLE HOL_PARTICIPANT;" > /dev/null
for f in "$ROOT"/setup/catchup/*.sql; do
  snow stage copy "$f" @BANKING_HOL.LAB.LOCAL_SETUP/setup/catchup/ -c "$CONN" --role HOL_ADMIN --overwrite > /dev/null
done
snow sql -c "$CONN" --enable-templating NONE -q "USE ROLE HOL_ADMIN; DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'CATCHUP_SOURCE'; INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('CATCHUP_SOURCE', '@BANKING_HOL.LAB.LOCAL_SETUP/');" > /dev/null
echo "Fast-forward now reads @BANKING_HOL.LAB.LOCAL_SETUP/setup/catchup/ (undo: --off)"
