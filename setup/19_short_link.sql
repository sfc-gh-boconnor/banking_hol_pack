-- =====================================================
-- BANKING HOL PACK - FACILITATOR SETUP
-- STEP 19: SHORT LINK FOR THE LAB COMPANION (TinyURL)
--
-- The Lab Companion's address is long (https://<id>-<org>-<account>.snowflakecomputing.app). With a
-- TinyURL account, Facilitator > Admin > Short link turns it into tinyurl.com/<alias> for the seat
-- cards, the projector and the welcome email. The QR codes keep the direct address.
--
--   TINYURL_TOKEN               a secret holding your TinyURL API token (starts as 'not-set')
--   TINYURL_EGRESS_RULE         lets procedures reach api.tinyurl.com:443 only
--   TINYURL_ACCESS_INTEGRATION  external access integration for the two (skipped where the account
--                               can't create one, for example a trial)
--   LAB.SHORT_LINK(ACTION, VALUE)  STATUS: is the token saved? SAVE_TOKEN: store the token (VALUE). CREATE:
--                               make the link (VALUE = optional alias) and save it as SETUP_CONFIG SHORT_URL.
--                               Owned by HOL_ADMIN (the app's role).
--
-- The facilitator pastes the token once, in Facilitator > Admin > Short link (never in the chat, git or a
-- file). Make one at https://tinyurl.com/app/settings/api.
--
-- Run as ACCOUNTADMIN after 17_multi_user.sql. Safe to re-run: the saved token is kept.
-- =====================================================

USE ROLE ACCOUNTADMIN;
USE WAREHOUSE BANKING_WH;

CREATE NETWORK RULE IF NOT EXISTS BANKING_HOL.LAB.TINYURL_EGRESS_RULE
  TYPE = HOST_PORT MODE = EGRESS VALUE_LIST = ('api.tinyurl.com:443')
  COMMENT = 'Lab Companion short link: TinyURL API only';

-- IF NOT EXISTS: a rerun must never wipe a saved token
CREATE SECRET IF NOT EXISTS BANKING_HOL.LAB.TINYURL_TOKEN
  TYPE = GENERIC_STRING SECRET_STRING = 'not-set'
  COMMENT = 'TinyURL API token for the Lab Companion short link (ALTER SECRET ... SET SECRET_STRING)';
GRANT OWNERSHIP ON SECRET BANKING_HOL.LAB.TINYURL_TOKEN TO ROLE HOL_ADMIN COPY CURRENT GRANTS;

-- trial accounts can't create external access integrations: the short link card then says so
EXECUTE IMMEDIATE $$
BEGIN
  EXECUTE IMMEDIATE 'CREATE EXTERNAL ACCESS INTEGRATION IF NOT EXISTS TINYURL_ACCESS_INTEGRATION ALLOWED_NETWORK_RULES = (BANKING_HOL.LAB.TINYURL_EGRESS_RULE) ALLOWED_AUTHENTICATION_SECRETS = (BANKING_HOL.LAB.TINYURL_TOKEN) ENABLED = TRUE COMMENT = ''Lab Companion short link: TinyURL API''';
  GRANT USAGE ON INTEGRATION TINYURL_ACCESS_INTEGRATION TO ROLE HOL_ADMIN;
  RETURN 'TINYURL_ACCESS_INTEGRATION ready';
EXCEPTION
  WHEN OTHER THEN RETURN 'TINYURL_ACCESS_INTEGRATION not created (short links need external access): ' || LEFT(SQLERRM, 200);
END;
$$;

USE ROLE HOL_ADMIN;

-- Created without the integration first, so the procedure exists on every account; the integration and
-- secret are attached below where they exist.
CREATE OR REPLACE PROCEDURE BANKING_HOL.LAB.SHORT_LINK(ACTION VARCHAR, VALUE VARCHAR)
  RETURNS VARIANT LANGUAGE PYTHON RUNTIME_VERSION = '3.11' PACKAGES = ('snowflake-snowpark-python', 'requests')
  HANDLER = 'run'
  COMMENT = 'Lab Companion short link: STATUS, SAVE_TOKEN (the TinyURL API token), or CREATE a TinyURL for the app'
  EXECUTE AS OWNER
AS $$
import json, re
import requests   # brings its own CA bundle (certifi): urllib here has none and fails TLS verification

API = "https://api.tinyurl.com/create"
ALIAS_RE = re.compile(r"^[A-Za-z0-9_-]{5,30}$")
TOKEN_RE = re.compile(r"^[A-Za-z0-9._~+/=-]{20,300}$")


def config(session, key):
    v = session.sql("SELECT MAX(VALUE) FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = ?", params=[key]).collect()[0][0]
    return v


def token():
    try:
        import _snowflake
        t = _snowflake.get_generic_secret_string("tinyurl")
    except Exception:
        return None, "This account has no TinyURL access yet: ask an ACCOUNTADMIN to run setup/19_short_link.sql."
    if not t or t == "not-set":
        return None, "Paste your TinyURL API token in Facilitator > Admin > Short link first."
    return t, None


def run(session, action, value):
    action = (action or "STATUS").upper()
    if action == "SAVE_TOKEN":
        tok = (value or "").strip()
        if not TOKEN_RE.match(tok):
            return {"error": "That doesn't look like a TinyURL API token (copy it from tinyurl.com/app/settings/api)."}
        # Snowflake shows SECRET_STRING as ☺☺☺☺☺ in query history (checked 8 Dec 2026); the app passes the token as a
        # bind, so its own log only shows the CALL. TOKEN_RE keeps quotes and backslashes out of the literal.
        session.sql(f"ALTER SECRET BANKING_HOL.LAB.TINYURL_TOKEN SET SECRET_STRING = '{tok}'").collect()
        return {"saved": True}
    alias = value
    app = config(session, "APP_URL")
    app = app if not app or app.startswith("http") else "https://" + app
    t, problem = token()
    if action == "STATUS":
        return {"ready": t is not None, "message": problem, "short_url": config(session, "SHORT_URL"), "app_url": app}
    if action != "CREATE":
        return {"error": "ACTION must be STATUS, SAVE_TOKEN or CREATE"}
    if problem:
        return {"error": problem}
    if not app:
        return {"error": "The Lab Companion's address isn't known yet (SETUP_CONFIG APP_URL)."}
    alias = (alias or "").strip()
    if alias and not ALIAS_RE.match(alias):
        return {"error": "The short name needs 5 to 30 letters, digits, - or _."}
    body = {"url": app, "domain": "tinyurl.com", "description": "Banking HOL Lab Companion"}
    if alias:
        body["alias"] = alias
    try:
        r = requests.post(API, json=body, timeout=20,
                          headers={"Authorization": "Bearer " + t, "Accept": "application/json"})
    except Exception as e:
        return {"error": "Couldn't reach TinyURL: " + str(e)[:150]}
    if r.status_code != 200:
        try:
            errors = r.json().get("errors") or []
        except Exception:
            errors = []
        if r.status_code == 401:
            return {"error": "TinyURL didn't accept the token: paste a new one in Facilitator > Admin > Short link."}
        if r.status_code == 422:
            return {"error": "TinyURL turned that down" + (": " + "; ".join(map(str, errors)) if errors else " (the short name may be taken: try another).")}
        return {"error": f"TinyURL answered {r.status_code}" + (": " + "; ".join(map(str, errors)) if errors else "")}
    try:
        data = r.json()
    except Exception:
        return {"error": "TinyURL's answer wasn't readable."}
    short = (data.get("data") or {}).get("tiny_url")
    if not short:
        return {"error": "TinyURL didn't return a link."}
    session.sql("DELETE FROM BANKING_HOL.LAB.SETUP_CONFIG WHERE KEY = 'SHORT_URL'").collect()
    session.sql("INSERT INTO BANKING_HOL.LAB.SETUP_CONFIG (KEY, VALUE) VALUES ('SHORT_URL', ?)", params=[short]).collect()
    return {"short_url": short, "app_url": app}
$$;

EXECUTE IMMEDIATE $$
BEGIN
  ALTER PROCEDURE BANKING_HOL.LAB.SHORT_LINK(VARCHAR, VARCHAR)
    SET EXTERNAL_ACCESS_INTEGRATIONS = (TINYURL_ACCESS_INTEGRATION) SECRETS = ('tinyurl' = BANKING_HOL.LAB.TINYURL_TOKEN);
  RETURN 'SHORT_LINK can reach TinyURL';
EXCEPTION
  WHEN OTHER THEN RETURN 'SHORT_LINK left without TinyURL access: ' || LEFT(SQLERRM, 200);
END;
$$;
