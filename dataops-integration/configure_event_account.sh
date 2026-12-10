#!/usr/bin/env bash
# DataOps event account setup, owned by this repo. The DataOps project only
# deploys the bare account (warehouse, attendee role, database) and calls this
# script with a snow CLI connection. Everything else happens here: the attendee
# login, MFA policy, lab install, grants, password, Workspace, instructions page.
#
# usage: configure_event_account.sh <snow-connection-name>
# env (set by the DataOps project): EVENT_USER_PASSWORD, EVENT_ATTENDEE_ROLE,
#   EVENT_WAREHOUSE, EVENT_DATABASE, EVENT_SLUG, HOL_LAB_MODE (SINGLE|MULTI),
#   HOL_PRESEED_ATTENDEES (optional, MULTI: seats made in the background), HOL_ROOM_PASSWORD (optional: on),
#   WORKSPACE_REPO_URL, WORKSPACE_NAME, HOL_OUTPUT_ENV (dotenv for the
#   instructions page), HOL_EVENT_ADMIN_TOKEN[_B64]
set -euo pipefail

CONN="${1:?usage: configure_event_account.sh <snow-connection-name>}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The event login is owned here, not by the DataOps project (whose EVENT_USER_NAME
# still says USER). Override with HOL_EVENT_LOGIN if ever needed.
EU="${HOL_EVENT_LOGIN:-FACILITATOR}"
EU_FIRST="${HOL_EVENT_LOGIN_FIRST:-Event}"
EU_LAST="${HOL_EVENT_LOGIN_LAST:-Facilitator}"
ROLE="${EVENT_ATTENDEE_ROLE:-ATTENDEE_ROLE}"
WH="${EVENT_WAREHOUSE:-DEFAULT_WH}"
DB="${EVENT_DATABASE:-DEFAULT_DATABASE}"
OUT="${HOL_OUTPUT_ENV:-$ROOT/attendee_account_outputs.env}"

sql() { snow sql -c "$CONN" -q "$1"; }
sqlfile_checked() { # <file> <log>: fail on any SQL error
  if ! snow sql -c "$CONN" -f "$1" > "$2" 2>&1 || grep -q "─ Error" "$2"; then
    grep -A6 "─ Error" "$2" | head -12; return 1
  fi
}

echo "Snowflake CLI: $(snow --version)"
snow connection test -c "$CONN"

# ---- Bare account: warehouse, attendee role, database -----------------------
sql "USE ROLE ACCOUNTADMIN;
CREATE WAREHOUSE IF NOT EXISTS $WH AUTO_SUSPEND = 60;
USE ROLE SECURITYADMIN;
CREATE ROLE IF NOT EXISTS $ROLE;
GRANT ROLE $ROLE TO ROLE ACCOUNTADMIN;
USE ROLE ACCOUNTADMIN;
GRANT USAGE ON WAREHOUSE $WH TO ROLE $ROLE;
GRANT CREATE DATABASE, CREATE ROLE, CREATE WAREHOUSE, MANAGE GRANTS, CREATE INTEGRATION, CREATE APPLICATION PACKAGE, CREATE APPLICATION, IMPORT SHARE ON ACCOUNT TO ROLE $ROLE;
USE ROLE $ROLE;
CREATE DATABASE IF NOT EXISTS $DB;
CREATE SCHEMA IF NOT EXISTS $DB.${EVENT_SCHEMA:-DEFAULT_SCHEMA};" > /dev/null
# The connection opens with no warehouse (DataOps creates none); scripting blocks and DML
# below need one, so every later command uses the warehouse just made
export "SNOWFLAKE_CONNECTIONS_$(echo "$CONN" | tr '[:lower:]-' '[:upper:]_')_WAREHOUSE=$WH"

# ---- Attendee login ------------------------------------------------------
# Created with the event's initial password, then given a random one below.
# IF NOT EXISTS: a rerun never recreates the user.
sql "USE ROLE USERADMIN;
CREATE USER IF NOT EXISTS \"$EU\" PASSWORD = '${EVENT_USER_PASSWORD:-$(python3 -c 'import secrets;print(secrets.token_urlsafe(24)+"aA1")')}'
  LOGIN_NAME = \"$EU\" FIRST_NAME = '${EU_FIRST}' LAST_NAME = '${EU_LAST}'
  MUST_CHANGE_PASSWORD = FALSE TYPE = PERSON;
ALTER USER \"$EU\" SET FIRST_NAME = '${EU_FIRST}' LAST_NAME = '${EU_LAST}';
USE ROLE SECURITYADMIN;
GRANT ROLE $ROLE TO USER \"$EU\";
USE ROLE USERADMIN;
ALTER USER \"$EU\" SET DEFAULT_ROLE = $ROLE DEFAULT_WAREHOUSE = $WH;" > /dev/null

# ---- No mandatory MFA for event logins ---------------------------------
sql "USE ROLE ACCOUNTADMIN;
CREATE DATABASE IF NOT EXISTS policy_db;
CREATE SCHEMA IF NOT EXISTS policy_db.policies;
CREATE AUTHENTICATION POLICY IF NOT EXISTS policy_db.policies.event_authentication_policy;
ALTER AUTHENTICATION POLICY policy_db.policies.event_authentication_policy SET
  MFA_ENROLLMENT = OPTIONAL CLIENT_TYPES = ('ALL') AUTHENTICATION_METHODS = ('ALL');" > /dev/null
# Errors on reruns (the account already has a policy): caught inside Snowflake so the log stays clean
sql "USE ROLE ACCOUNTADMIN; EXECUTE IMMEDIATE \$\$
BEGIN
  ALTER ACCOUNT SET AUTHENTICATION POLICY policy_db.policies.event_authentication_policy;
  RETURN 'set';
EXCEPTION
  WHEN STATEMENT_ERROR THEN RETURN 'already set';
END;
\$\$;" > /dev/null
sql "USE ROLE ACCOUNTADMIN; CREATE OR REPLACE TASK policy_db.policies.MFA_USERS_BYPASS
  SCHEDULE = '23 HOURS' USER_TASK_MANAGED_INITIAL_WAREHOUSE_SIZE = 'XSMALL'
  AS EXECUTE IMMEDIATE \$\$
  DECLARE c RESULTSET; n STRING;
  BEGIN
    SHOW GRANTS OF ROLE ACCOUNTADMIN;
    c := (SELECT u.NAME FROM SNOWFLAKE.ACCOUNT_USAGE.USERS u WHERE u.DELETED_ON IS NULL AND u.TYPE = 'PERSON' AND u.NAME NOT IN (SELECT \"grantee_name\" FROM TABLE(RESULT_SCAN(LAST_QUERY_ID()))));
    FOR r IN c DO n := r.NAME; ALTER USER IDENTIFIER(:n) SET MINS_TO_BYPASS_MFA = 1440; END FOR;
  END; \$\$;
ALTER TASK policy_db.policies.MFA_USERS_BYPASS RESUME;
EXECUTE TASK policy_db.policies.MFA_USERS_BYPASS;" > /dev/null

# ---- Cortex for the attendee role ------------------------------------------
sql "USE ROLE ACCOUNTADMIN;
ALTER ACCOUNT SET CORTEX_ENABLED_CROSS_REGION = 'ANY_REGION';
ALTER ACCOUNT SET ENABLE_UNREDACTED_QUERY_SYNTAX_ERROR = TRUE;
GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE $ROLE;
GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE PUBLIC;" > /dev/null

# ---- The lab ---------------------------------------------------------------
# The Lab Companion build (6-10 minutes on a new account) is started here instead, in the
# background, so the rest of this script runs while it builds
# HOL_COCO_ADMIN, the lab owner's key-pair admin for Cortex Code (FACILITATOR has no ACCOUNTADMIN), comes first:
# only when this event has a public key committed (setup/tools/service_key.py keygen <slug>)
SERVICE_PUB="$ROOT/dataops-integration/service_keys/${EVENT_SLUG:-none}.pub"
if [ -f "$SERVICE_PUB" ]; then
  HOL_APP_DEFERRED=1 bash "$ROOT/setup/provision_account.sh" "$CONN" --service-key "$SERVICE_PUB"
else
  echo "No service key for event ${EVENT_SLUG:-unknown} ($SERVICE_PUB): HOL_COCO_ADMIN not created"
  HOL_APP_DEFERRED=1 bash "$ROOT/setup/provision_account.sh" "$CONN"
fi
# The rest needs a warehouse and the connection has none; provision_account.sh's own
# setting ends with that script, so set it again here (BANKING_WH exists from setup 00)
export "SNOWFLAKE_CONNECTIONS_$(echo "$CONN" | tr '[:lower:]-' '[:upper:]_')_WAREHOUSE=BANKING_WH"

APP_LOG=$(mktemp)
snow sql -c "$CONN" --role HOL_ADMIN --format json -q "USE WAREHOUSE BANKING_SETUP_WH; CALL BANKING_HOL.LAB.DEPLOY_LAB_COMPANION()" > "$APP_LOG" 2>&1 &
APP_PID=$!
echo "==> [$(date -u +%H:%M:%S) UTC] Lab Companion building in the background; setting up the rest of the account meanwhile"

# The attendee works as HOL_PARTICIPANT from sign-in; no secondary roles so
# the attendee role's privileges don't leak in
sql "GRANT ROLE HOL_PARTICIPANT TO USER \"$EU\";
ALTER USER \"$EU\" SET DEFAULT_ROLE = HOL_PARTICIPANT, DEFAULT_WAREHOUSE = BANKING_WH, DEFAULT_NAMESPACE = BANKING_HOL, DEFAULT_SECONDARY_ROLES = ();
GRANT MODIFY PROGRAMMATIC AUTHENTICATION METHODS ON USER \"$EU\" TO ROLE HOL_PARTICIPANT;" > /dev/null

# Lab mode. SINGLE (default): one attendee per account. MULTI: the event login
# is the facilitator and the Lab Companion asks how the lab runs. The facilitator
# must sign in with HOL_ADMIN in their session (the app checks CURRENT_AVAILABLE_ROLES):
# a HOL_PARTICIPANT default with no secondary roles locks them out of the console.
case "${HOL_LAB_MODE:-SINGLE}" in
  MULTI) sql "GRANT ROLE HOL_ADMIN TO USER \"$EU\";
ALTER USER \"$EU\" SET DEFAULT_ROLE = HOL_ADMIN, DEFAULT_SECONDARY_ROLES = ('ALL');" > /dev/null ;;
  *) sql "DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'LAB_MODE'; INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('LAB_MODE', 'SINGLE');" > /dev/null ;;
esac

# Optional, MULTI only: arrive with the room ready. HOL_PRESEED_ATTENDEES=<n> makes the lab multi-user, sizes it
# for n and queues n numbered seats (ATTENDEE_001...) for the background runner (setup/21, task PROVISION_RUNNER),
# so the facilitator only prints cards. HOL_ROOM_PASSWORD=on gives every seat one generated room password
# (Admin and the projector show it); without it the facilitator issues passwords in the wizard's step 5.
PRESEED="${HOL_PRESEED_ATTENDEES:-0}"
if [[ "${HOL_LAB_MODE:-SINGLE}" == "MULTI" && "$PRESEED" =~ ^[0-9]+$ && "$PRESEED" -gt 0 ]]; then
  (( PRESEED > 500 )) && PRESEED=500
  INST_MAX=$(( (PRESEED + 39) / 40 )); (( INST_MAX > 10 )) && INST_MAX=10; (( INST_MAX < 1 )) && INST_MAX=1
  INST_MIN=1; (( PRESEED >= 40 )) && INST_MIN=2; (( INST_MAX < INST_MIN )) && INST_MAX=$INST_MIN
  ROOM_SQL=""
  [[ "${HOL_ROOM_PASSWORD:-}" == "on" ]] && ROOM_SQL="CALL BANKING_HOL.LAB.ROOM_PASSWORD('SET', '');"
  PRESEED_SQL=$(mktemp)
  cat > "$PRESEED_SQL" <<SQL
USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;
DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY IN ('LAB_MODE', 'MODE_SET_BY', 'MODE_SET_AT', 'APP_INSTANCES');
INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE)
  SELECT 'LAB_MODE', 'MULTI' UNION ALL SELECT 'MODE_SET_BY', 'provisioning (pre-seeded for $PRESEED)'
  UNION ALL SELECT 'MODE_SET_AT', CURRENT_TIMESTAMP()::VARCHAR UNION ALL SELECT 'APP_INSTANCES', '$INST_MIN,$INST_MAX';
CALL BANKING_HOL.LAB.APPLY_CAPACITY($PRESEED);
$ROOM_SQL
SET JOB = (SELECT UUID_STRING());
INSERT INTO BANKING_HOL.LAB.PROVISION_JOBS (JOB_ID, BATCH_NO, USERNAMES, STATUS, CREATED_BY, BACKGROUND)
  SELECT \$JOB, b + 1, ARRAY_AGG('ATTENDEE_' || LPAD(n::VARCHAR, 3, '0')) WITHIN GROUP (ORDER BY n), 'PENDING', 'provisioning', TRUE
    FROM (SELECT SEQ4() + 1 AS n, FLOOR(SEQ4() / 25) AS b FROM TABLE(GENERATOR(ROWCOUNT => $PRESEED)))
   WHERE NOT EXISTS (SELECT 1 FROM BANKING_HOL.LAB.ATTENDEES) AND NOT EXISTS (SELECT 1 FROM BANKING_HOL.LAB.PROVISION_JOBS)
   GROUP BY b;
MERGE INTO BANKING_HOL.LAB.ONBOARDING_STATE t USING (SELECT 'attendees' AS S) s ON t.STEP_ID = s.S
  WHEN MATCHED THEN UPDATE SET STATUS = 'IN_PROGRESS', DETAIL = OBJECT_CONSTRUCT('target', $PRESEED, 'jobId', \$JOB, 'background', TRUE), UPDATED_BY = 'provisioning', UPDATED_AT = CURRENT_TIMESTAMP()
  WHEN NOT MATCHED THEN INSERT (STEP_ID, STATUS, DETAIL, UPDATED_BY) VALUES (s.S, 'IN_PROGRESS', OBJECT_CONSTRUCT('target', $PRESEED, 'jobId', \$JOB, 'background', TRUE), 'provisioning');
CALL BANKING_HOL.LAB.START_BACKGROUND_JOB();
SQL
  if sqlfile_checked "$PRESEED_SQL" "$PRESEED_SQL.log"; then
    echo "==> [$(date -u +%H:%M:%S) UTC] $PRESEED attendee seats queued (made in the background, about 10 minutes for 150)${ROOM_SQL:+; room password on}"
  else
    echo "WARNING: pre-seeding attendees failed; the facilitator can add them in Get ready for your lab"
  fi
  rm -f "$PRESEED_SQL" "$PRESEED_SQL.log"
fi

# Lab Companion GOV2 check reads the user's Cortex Code automations via caller's rights
sql "GRANT INHERITED CALLER USAGE ON ALL DATABASES IN ACCOUNT TO ROLE HOL_ADMIN; GRANT INHERITED CALLER USAGE ON ALL SCHEMAS IN ACCOUNT TO ROLE HOL_ADMIN; GRANT INHERITED CALLER MONITOR ON ALL TASKS IN ACCOUNT TO ROLE HOL_ADMIN;" > /dev/null

# ---- Outputs for the event instructions page ---------------------------------
# The password now; the Lab Companion URL at the end, once its build is done
touch "$OUT"
sed -i.bak -e '/^LAB_COMPANION_URL=/d' -e '/^SNOWFLAKE_PASSWORD=/d' -e '/^SNOWFLAKE_USER=/d' "$OUT" && rm -f "$OUT.bak"
[ -s "$OUT" ] && [ "$(tail -c1 "$OUT")" != "" ] && echo >> "$OUT"

# Random password on every run, shown on the instructions page, never echoed
PW=$(python3 -c "
import secrets, string
a = string.ascii_letters + string.digits
while True:
    p = ''.join(secrets.choice(a) for _ in range(20))
    if any(c.isupper() for c in p) and any(c.islower() for c in p) and any(c.isdigit() for c in p): print(p); break")
LOG=$(mktemp)
if ! snow sql -c "$CONN" -q "ALTER USER \"$EU\" SET PASSWORD = '$PW' MUST_CHANGE_PASSWORD = FALSE" > "$LOG" 2>&1 || grep -q "─ Error" "$LOG"; then
  echo "FAILED: could not set the attendee password"; grep -A4 "─ Error" "$LOG" | grep -v "$PW" | head -6; rm -f "$LOG"; exit 1
fi
rm -f "$LOG"
echo "SNOWFLAKE_USER=$EU" >> "$OUT"
echo "SNOWFLAKE_PASSWORD=$PW" >> "$OUT"
echo "Attendee password set for $EU and exported to the instructions page"

# ---- Event instructions page (needs a masked DataOps token) ----------------
INSTR="$ROOT/dataops-integration/event_instructions.md"
if [ -z "${HOL_EVENT_ADMIN_TOKEN:-}" ] && [ -n "${HOL_EVENT_ADMIN_TOKEN_B64:-}" ]; then
  HOL_EVENT_ADMIN_TOKEN=$(printf '%s' "$HOL_EVENT_ADMIN_TOKEN_B64" | base64 -d 2>/dev/null) && export HOL_EVENT_ADMIN_TOKEN
fi
if [ -n "${HOL_EVENT_ADMIN_TOKEN:-}" ] && [ -n "${EVENT_SLUG:-}" ] && [ -f "$INSTR" ]; then
  python3 - "$EVENT_SLUG" "$INSTR" <<'PY' || echo "WARNING: could not update the event instructions (the lab still works)"
import json, os, sys, urllib.request
slug, path = sys.argv[1], sys.argv[2]
api = f"https://admin.dataops.live/api/v1/event_management/{slug}"
details = f"https://admin.dataops.live/api/v1/event_management/events/{slug}/details"
auth = {"Authorization": "Bearer " + os.environ["HOL_EVENT_ADMIN_TOKEN"], "Content-Type": "application/json"}
want = open(path).read()
have = json.load(urllib.request.urlopen(urllib.request.Request(details, headers=auth), timeout=30)).get("instructions")
if have == want:
    print("Event instructions already up to date")
else:
    req = urllib.request.Request(api, data=json.dumps({"instructions": want}).encode(), headers=auth, method="PATCH")
    urllib.request.urlopen(req, timeout=30)
    print(f"Event instructions set for {slug}")
PY
else
  echo "Event instructions not managed by this pipeline (no token, EVENT_SLUG or $INSTR)"
fi

# ---- Instructor access (key pair per event) ----------------------------------
# Each email in the event's Instructors field with a public key at
# instructor_keys/<slug>/<email>.pub (made by `hol_event.py keygen`) gets a service user
# HOL_INSTRUCTOR_<NAME> with ACCOUNTADMIN; instructors taken off the event lose theirs.
# Only public keys are read here; private keys never leave the instructor's laptop.
KEYS="$ROOT/dataops-integration/instructor_keys/${EVENT_SLUG:-none}"
if [ -n "${HOL_EVENT_ADMIN_TOKEN:-}" ] && [ -n "${EVENT_SLUG:-}" ]; then
  INS_SQL=$(mktemp)
  python3 - "$EVENT_SLUG" "$KEYS" "$CONN" > "$INS_SQL" <<'PY' || { echo "WARNING: instructor access not updated (the lab still works)"; : > "$INS_SQL"; }
import json, os, re, subprocess, sys, urllib.request
slug, keys, conn = sys.argv[1:4]
url = f"https://admin.dataops.live/api/v1/event_management/events/{slug}/details"
req = urllib.request.Request(url, headers={"Authorization": "Bearer " + os.environ["HOL_EVENT_ADMIN_TOKEN"]})
emails = [e.strip().lower() for e in json.load(urllib.request.urlopen(req, timeout=30)).get("instructors") or []]
def name(e): return "HOL_INSTRUCTOR_" + re.sub(r"[^A-Z0-9]", "_", e.split("@")[0].upper())
want = {}
for e in emails:
    p = os.path.join(keys, e + ".pub")
    if not os.path.isfile(p):
        print(f"-- no public key for {e} ({p}): skipped", file=sys.stderr); continue
    body = "".join(l.strip() for l in open(p) if l.strip() and not l.startswith("-----"))
    if not re.fullmatch(r"[A-Za-z0-9+/=]{200,}", body):
        print(f"-- {p} is not a public key: skipped", file=sys.stderr); continue
    want[name(e)] = (e, body)
out = subprocess.run(["snow", "sql", "-c", conn, "--format", "json", "-q", "SHOW USERS LIKE 'HOL_INSTRUCTOR_%'"],
                     capture_output=True, text=True, check=True).stdout
have = {u["name"] for u in json.loads(out)}
print("USE ROLE ACCOUNTADMIN;")
for u, (e, body) in want.items():
    print(f"CREATE USER IF NOT EXISTS {u} TYPE = SERVICE;")
    print(f"ALTER USER {u} SET TYPE = SERVICE RSA_PUBLIC_KEY = '{body}' DEFAULT_ROLE = ACCOUNTADMIN "
          f"DEFAULT_WAREHOUSE = BANKING_WH COMMENT = 'HOL instructor {e} (event {slug})';")
    print(f"GRANT ROLE ACCOUNTADMIN TO USER {u};")
for u in sorted(have - set(want)):
    print(f"DROP USER IF EXISTS {u};")
print(f"instructors with access: {', '.join(e for e, _ in want.values()) or 'none'}", file=sys.stderr)
PY
  if [ -s "$INS_SQL" ]; then
    LOG=$(mktemp)
    sqlfile_checked "$INS_SQL" "$LOG" || echo "WARNING: instructor access SQL failed (the lab still works)"
    rm -f "$LOG"
  fi
  rm -f "$INS_SQL"
else
  echo "Instructor access not managed (no HOL_EVENT_ADMIN_TOKEN or EVENT_SLUG)"
fi

# ---- banking-hol-pack Workspace --------------------------------------------
if [ -n "${WORKSPACE_REPO_URL:-}" ]; then
  REPO_BASENAME=$(basename "$WORKSPACE_REPO_URL" .git)
  WS_NAME="${WORKSPACE_NAME:-banking-hol-pack}"
  REPO_OWNER_URL=$(dirname "$WORKSPACE_REPO_URL")
  REPO_IDENTIFIER=$(echo "$WS_NAME" | tr '-' '_' | tr '[:upper:]' '[:lower:]')
  INTEGRATION_NAME="${REPO_IDENTIFIER}_git_integration"
  WS_SQL=$(mktemp)
  cat > "$WS_SQL" <<EOF
USE ROLE ACCOUNTADMIN;
CREATE COMPUTE POOL IF NOT EXISTS NOTEBOOK_POOL MIN_NODES = 1 MAX_NODES = 2 INSTANCE_FAMILY = CPU_X64_XS;
GRANT USAGE, MONITOR ON COMPUTE POOL NOTEBOOK_POOL TO ROLE $ROLE;
CREATE OR REPLACE API INTEGRATION $INTEGRATION_NAME
  API_PROVIDER = git_https_api API_ALLOWED_PREFIXES = ('$REPO_OWNER_URL') ENABLED = TRUE;
GRANT USAGE ON INTEGRATION $INTEGRATION_NAME TO ROLE $ROLE;
GRANT ROLE HOL_PARTICIPANT TO ROLE $ROLE;
USE ROLE $ROLE;
USE WAREHOUSE $WH;
USE DATABASE $DB;
USE SCHEMA PUBLIC;
CREATE OR REPLACE GIT REPOSITORY $DB.PUBLIC.$REPO_IDENTIFIER
  API_INTEGRATION = $INTEGRATION_NAME ORIGIN = '$WORKSPACE_REPO_URL';
CREATE OR REPLACE WORKSPACE $DB.PUBLIC."$WS_NAME";
ALTER WORKSPACE $DB.PUBLIC."$WS_NAME" ADD LIVE VERSION FROM LAST;
COPY FILES INTO snow://workspace/$DB.PUBLIC."$WS_NAME"/versions/live/
  FROM @$DB.PUBLIC.$REPO_IDENTIFIER/branches/main/;
ALTER WORKSPACE $DB.PUBLIC."$WS_NAME" COMMIT;
GRANT READ, WRITE ON WORKSPACE $DB.PUBLIC."$WS_NAME" TO ROLE PUBLIC;
GRANT OWNERSHIP ON WORKSPACE $DB.PUBLIC."$WS_NAME" TO ROLE HOL_PARTICIPANT COPY CURRENT GRANTS;
USE ROLE ACCOUNTADMIN;
GRANT USAGE ON DATABASE $DB TO ROLE HOL_PARTICIPANT;
GRANT USAGE ON SCHEMA $DB.PUBLIC TO ROLE HOL_PARTICIPANT;
GRANT USAGE, MONITOR ON COMPUTE POOL NOTEBOOK_POOL TO ROLE HOL_PARTICIPANT;
USE ROLE HOL_ADMIN;
USE WAREHOUSE BANKING_WH;
DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'WORKSPACE';
INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('WORKSPACE', '$DB.PUBLIC."$WS_NAME"');
EOF
  echo "Deploying the $WS_NAME Workspace"
  LOG=$(mktemp)
  sqlfile_checked "$WS_SQL" "$LOG" || { echo "FAILED: Workspace deploy"; rm -f "$WS_SQL" "$LOG"; exit 1; }
  rm -f "$WS_SQL" "$LOG"
  echo "Workspace $WS_NAME deployed"
fi

# ---- Lab Companion: wait for the build, then export its URL ---------------------
# Last, because the instructions page needs the URL and the job must not end without it
echo "==> [$(date -u +%H:%M:%S) UTC] Waiting for the Lab Companion build (6-10 minutes on a new account)"
if ! wait "$APP_PID" || grep -q "─ Error" "$APP_LOG"; then
  echo "FAILED: Lab Companion build. Fallback: setup/install_lab_companion.sh $CONN"
  grep -A8 "─ Error\|Error" "$APP_LOG" | head -12; rm -f "$APP_LOG"; exit 1
fi
rm -f "$APP_LOG"
URL=$(snow sql -c "$CONN" --format json -q "SHOW APPLICATION SERVICES LIKE 'LAB_COMPANION' IN SCHEMA BANKING_HOL.LAB" \
  | python3 -c "import json,sys; print(json.load(sys.stdin)[0]['url'])")
[[ -n "$URL" ]] || { echo "FAILED: the Lab Companion has no URL yet"; exit 1; }
echo "LAB_COMPANION_URL=https://$URL" >> "$OUT"
echo "==> [$(date -u +%H:%M:%S) UTC] Lab Companion URL exported: https://$URL"
echo "Banking HOL pack installed."
