#!/usr/bin/env bash
# Load this checkout's lab content (content/lab-content.json and media/clips/) into an account's
# BANKING_HOL.CONTENT, before it's published to the public repo. Testing only: accounts normally
# load from their own copy of the repo (Reload lab content, or the 5am refresh).
#   bash setup/tools/load_local_content.sh <snow connection>
set -euo pipefail
CONN="${1:?usage: load_local_content.sh <snow connection>}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
STAGE="BANKING_HOL.LAB.TMP_CONTENT_SRC"
snow sql -c "$CONN" --format csv -q "
USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;
CREATE STAGE IF NOT EXISTS $STAGE ENCRYPTION = (TYPE = 'SNOWFLAKE_SSE');
PUT file://$ROOT/content/lab-content.json @$STAGE/content AUTO_COMPRESS = FALSE OVERWRITE = TRUE;
PUT 'file://$ROOT/media/clips/*' @$STAGE/media/clips AUTO_COMPRESS = FALSE OVERWRITE = TRUE PARALLEL = 8;
CALL BANKING_HOL.CONTENT.LOAD_CONTENT('@$STAGE/');
DROP STAGE $STAGE;" 2>&1 | grep -E "Loaded|No lab content|rejected|Error|error" || true
