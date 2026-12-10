#!/usr/bin/env bash
# Headless step-clip recordings without anyone at the keyboard (hol-step-clips).
#   create: a recorder user on a TEST account with HOL_PARTICIPANT only, a password kept in the macOS
#           keychain (never printed), its own authentication policy (password, Snowsight only, MFA
#           enrolment optional) and a 1-day MFA bypass; then signs in headless (media/login_headless.mjs).
#   drop:   removes the user, its policy and the keychain item. Run it when the recordings are done.
#   bash media/clip_recorder.sh create|drop <account> <admin args for snow sql...>
# e.g. bash media/clip_recorder.sh create SFSEHOL-TEST_X_ABC123 -x --account SFSEHOL-TEST_X_ABC123 \
#        --user HOL_COCO_ADMIN --authenticator SNOWFLAKE_JWT --private-key-file .keys/<slug>/hol_coco_admin.pem
# Never on an event account in use: the user is an extra sign-in to the account.
set -euo pipefail
ACTION="${1:?usage: clip_recorder.sh create|drop <account> <snow sql connection args...>}"
ACCOUNT="${2:?account}"; shift 2
USER_NAME=HOL_CLIP_RECORDER
SERVICE="banking-hol-clip-$(echo "$ACCOUNT" | tr 'A-Z' 'a-z')"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SQL=$(mktemp); trap 'rm -f "$SQL"' EXIT
case "$ACTION" in
  create)
    PW="Clip-$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 20)9a"
    security add-generic-password -U -a "$USER_NAME" -s "$SERVICE" -w "$PW"
    cat > "$SQL" <<EOF
USE ROLE ACCOUNTADMIN;
CREATE AUTHENTICATION POLICY IF NOT EXISTS BANKING_HOL.LAB.CLIP_RECORDER_AUTH
  AUTHENTICATION_METHODS = ('PASSWORD') CLIENT_TYPES = ('SNOWFLAKE_UI') MFA_ENROLLMENT = 'OPTIONAL'
  COMMENT = 'Temporary: headless step-clip recordings (media/clip_recorder.sh drop removes it)';
CREATE OR REPLACE USER $USER_NAME TYPE = PERSON PASSWORD = '$PW' MUST_CHANGE_PASSWORD = FALSE
  DEFAULT_ROLE = HOL_PARTICIPANT DEFAULT_WAREHOUSE = BANKING_WH MINS_TO_BYPASS_MFA = 1440
  COMMENT = 'Temporary: headless step-clip recordings (media/clip_recorder.sh drop removes it)';
GRANT ROLE HOL_PARTICIPANT TO USER $USER_NAME;
ALTER USER $USER_NAME SET AUTHENTICATION POLICY BANKING_HOL.LAB.CLIP_RECORDER_AUTH;
EOF
    unset PW
    snow sql "$@" -f "$SQL" > /dev/null
    echo "Created $USER_NAME on $ACCOUNT (password in the keychain as $SERVICE). Set media/config.json snowsightUrl to this account, then:"
    echo "  cd media && node login_headless.mjs $USER_NAME $SERVICE"
    echo "First recordings dismiss Snowsight's first-run tips for the new user (dismissTours in snowsight.mjs)."
    ;;
  drop)
    cat > "$SQL" <<EOF
USE ROLE ACCOUNTADMIN;
DROP USER IF EXISTS $USER_NAME;
DROP AUTHENTICATION POLICY IF EXISTS BANKING_HOL.LAB.CLIP_RECORDER_AUTH;
EOF
    snow sql "$@" -f "$SQL" > /dev/null
    security delete-generic-password -a "$USER_NAME" -s "$SERVICE" > /dev/null 2>&1 || true
    rm -rf "$HERE/.auth"
    echo "Dropped $USER_NAME and its policy on $ACCOUNT, and the keychain item and saved session."
    ;;
  *) echo "usage: clip_recorder.sh create|drop <account> <snow sql connection args...>"; exit 1 ;;
esac
