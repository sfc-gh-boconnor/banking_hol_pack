"""Banking HOL room load test: attendees sign in with the room password and work through DA1, GOV1 and DS1
as that attendee would, in their own LAB_<USER> database and role, through the Snowflake CLI.

  python3 setup/tools/room_load_test.py --account <ACCOUNT> --key <hol_coco_admin.pem> --password-file ~/.room_pw \
      --users 150 [--parallel 45] [--steps core,da1,gov1,ds1,train]

Each attendee is one `snow sql -x` process: one password sign-in (SNOWFLAKE_PASSWORD in that process's
environment only, never on a command line, in a file or in the output), then every step in that session:
  core   the DE1 Fast-forward (setup/catchup/core_analytics.sql): the staging tables DA1 and GOV1 read
  da1    DA1's answer key (AI SQL over the feedback)     gov1   GOV1's answer key (tags, masking, row access)
  ds1    DS1's point-in-time features view               train  DS1's reference training (ds1_reference.main:
         two models tracked in the attendee's experiment, the best registered and every customer scored),
         as an anonymous procedure on BANKING_WH. The notebook runs the same code as an ML Job on
         DS_TRAINING_POOL, which needs the ML Jobs Python API: this test doesn't load the pool.
Files are scoped to the attendee with the Lab Companion's own rules (render_catchup.sh, scope_for_user.ts), as
setup/tools/e2e_run.sh does. Each step sets QUERY_TAG <tag>:<step>, and the report reads per-step times and
warehouse queueing from query history. A snow process takes about 230 MB, so --parallel caps how many attendees
run at once (45 on a 16 GB laptop). Before the run the admin key calls LAB.EASY_SIGN_IN (MFA skipped for the
attendees for 4 hours, never for anyone holding ACCOUNTADMIN). Nothing is cleaned up: afterwards run the
facilitator Reset (LOAD_LAB_DATA('RESET')) so the event starts clean. It spends credits: confirm first.
"""
import argparse, concurrent.futures as cf, json, os, re, subprocess, sys, threading, time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
FILES = {
    "core": ("setup/catchup/core_analytics.sql", "DE1"),
    "da1": ("vignettes/da1_aisql_feedback/da1.sql", "DA1"),
    "gov1": ("vignettes/gov1_pii_policies/gov1.sql", "GOV1"),
    "ds1": ("vignettes/ds1_attrition_model/ds1.sql", "DS1"),
}
TRAIN_PACKAGES = "'snowflake-snowpark-python', 'snowflake-ml-python==2.9.0', 'scikit-learn', 'xgboost', 'pandas', 'numpy'"


def admin_sql(a, sql):
    cmd = ["snow", "sql", "-x", "--account", a.account, "--user", "HOL_COCO_ADMIN", "--authenticator", "SNOWFLAKE_JWT",
           "--private-key-file", a.key, "--warehouse", "BANKING_WH", "--role", "ACCOUNTADMIN", "--format", "json",
           "--enable-templating", "NONE", "-q", sql]
    out = subprocess.run(cmd, capture_output=True, text=True)
    if out.returncode:
        raise RuntimeError((out.stderr or out.stdout)[-600:])
    rows = json.loads(out.stdout)
    return rows[-1] if rows and isinstance(rows[0], list) else rows


def key_of(user):
    return re.sub(r"^_+|_+$", "", re.sub(r"[^A-Z0-9_]+", "_", user.upper()))


def scoped(user, path, module):
    k = key_of(user)
    sql = subprocess.run(["bash", "setup/tools/render_catchup.sh", path, f"LAB_{k}", f"HOL_U_{k}"], cwd=ROOT,
                         capture_output=True, text=True, check=True).stdout
    if path.endswith("ds1.sql"):  # the rest of ds1.sql reads what the training writes
        sql = sql.split("-- After the notebook")[0]
    return subprocess.run(["node", "--experimental-strip-types", "--no-warnings", "setup/tools/scope_for_user.ts", user,
                           "--module", module], cwd=ROOT, input=sql, capture_output=True, text=True, check=True).stdout


def train_sql(user):
    code = open(os.path.join(ROOT, "vignettes/ds1_attrition_model/ds1_reference.py")).read()
    code = code.split('\nif __name__ == "__main__":')[0]
    code = code.replace('DB, SCHEMA = "BANKING_HOL", "ML"', f'DB, SCHEMA = "LAB_{key_of(user)}", "ML"')
    assert "$$" not in code and f"LAB_{key_of(user)}" in code
    return (f"WITH TRAIN_DS1 AS PROCEDURE () RETURNS VARIANT LANGUAGE PYTHON RUNTIME_VERSION = '3.11'\n"
            f"  PACKAGES = ({TRAIN_PACKAGES}) HANDLER = 'main'\nAS\n$$\n{code}\n$$\nCALL TRAIN_DS1();\n")


def attendee_sql(user, steps, tag):
    k = key_of(user)
    parts = [f"ALTER SESSION SET QUERY_TAG = '{tag}:signin';",
             f"USE ROLE HOL_U_{k};", "USE SECONDARY ROLES NONE;", "USE WAREHOUSE BANKING_WH;",
             "SELECT CURRENT_USER() AS U, CURRENT_ROLE() AS R;"]
    for s in steps:
        parts.append(f"ALTER SESSION SET QUERY_TAG = '{tag}:{s}';")
        parts.append(train_sql(user) if s == "train" else scoped(user, *FILES[s]))
    return "\n".join(parts)


def pct(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(p / 100 * (len(xs) - 1))))] if xs else None


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--account", required=True)
    p.add_argument("--key", required=True, help="HOL_COCO_ADMIN private key (ACCOUNTADMIN): EASY_SIGN_IN and the report")
    p.add_argument("--users", type=int, default=10)
    p.add_argument("--parallel", type=int, default=45)
    p.add_argument("--seats", default="ATTENDEE\\_%")
    p.add_argument("--steps", default="core,da1,gov1,ds1,train")
    p.add_argument("--password-file", help="a file (outside the repo, mode 600) holding the room password; or set ROOM_PASSWORD")
    a = p.parse_args()
    if a.password_file:
        with open(os.path.expanduser(a.password_file)) as f:
            os.environ["ROOM_PASSWORD"] = f.read().rstrip("\r\n")
    if not os.environ.get("ROOM_PASSWORD"):
        sys.exit("Give --password-file or set ROOM_PASSWORD (the room password)")
    if not re.fullmatch(r"[A-Za-z0-9_\\%-]+", a.seats):
        sys.exit("bad --seats")
    steps = [s for s in a.steps.split(",") if s in FILES or s == "train"]
    tag = f"hol_room_{int(time.time())}"
    work = os.path.join("/tmp", tag)
    os.makedirs(work, mode=0o700)

    users = [r["USER_NAME"] for r in admin_sql(a, f"SELECT USER_NAME FROM BANKING_HOL.LAB.ATTENDEES WHERE USER_NAME LIKE '{a.seats}' ORDER BY 1 LIMIT {a.users}")]
    print(f"{time.strftime('%H:%M:%S')} {a.account}: {len(users)} attendees, {a.parallel} at once, steps {','.join(steps)}, tag {tag}", flush=True)
    r = admin_sql(a, f"CALL BANKING_HOL.LAB.EASY_SIGN_IN('{json.dumps(users)}', 240, TRUE)")
    print("EASY_SIGN_IN:", json.dumps(list(r[0].values())[0] if r else r)[:400], flush=True)

    print(f"{time.strftime('%H:%M:%S')} rendering each attendee's SQL", flush=True)

    def write(u):
        path = os.path.join(work, f"{key_of(u)}.sql")
        with open(path, "w") as f:
            f.write(attendee_sql(u, steps, tag))
        return path
    with cf.ThreadPoolExecutor(8) as ex:
        files = dict(zip(users, ex.map(write, users)))

    env = {**os.environ, "SNOWFLAKE_PASSWORD": os.environ["ROOM_PASSWORD"]}
    env.pop("ROOM_PASSWORD", None)
    lock, done = threading.Lock(), []
    t0 = time.time()

    def run(u):
        t = time.time()
        out = subprocess.run(["snow", "sql", "-x", "--account", a.account, "--user", u, "--warehouse", "BANKING_WH",
                              "--format", "CSV", "--enable-templating", "NONE", "-f", files[u]],
                             env=env, capture_output=True, text=True)
        err = ""
        if out.returncode:
            m = re.findall(r"│ (.*?) *│", out.stdout + out.stderr)
            err = " ".join(m)[:300] or (out.stderr or out.stdout)[-300:]
        res = {"user": u, "ok": out.returncode == 0, "s": round(time.time() - t, 1), "error": err}
        with lock:
            done.append(res)
            print(f"\r{time.strftime('%H:%M:%S')} {len(done)}/{len(users)} attendees finished, {sum(not d['ok'] for d in done)} with an error   ", end="", flush=True)
        return res

    with cf.ThreadPoolExecutor(a.parallel) as ex:
        results = list(ex.map(run, users))
    print()
    for f in files.values():
        os.remove(f)
    os.rmdir(work)

    report = {"account": a.account, "users": len(users), "parallel": a.parallel, "minutes": round((time.time() - t0) / 60, 1), "tag": tag,
              "attendees_ok": sum(r["ok"] for r in results), "attendee_p50_s": pct([r["s"] for r in results], 50), "attendee_max_s": max(r["s"] for r in results)}
    errs = {}
    for r in results:
        if not r["ok"]:
            errs[r["error"][:140]] = errs.get(r["error"][:140], 0) + 1
    report["errors"] = sorted(errs.items(), key=lambda e: -e[1])[:6]
    try:
        rows = admin_sql(a, f"""SELECT SPLIT_PART(QUERY_TAG, ':', 2) AS STEP, USER_NAME,
                                  DATEDIFF('millisecond', MIN(START_TIME), MAX(END_TIME)) / 1000 AS SECS,
                                  SUM(QUEUED_OVERLOAD_TIME) / 1000 AS QUEUED_S, COUNT_IF(EXECUTION_STATUS <> 'SUCCESS') AS FAILED
                                FROM TABLE(SNOWFLAKE.INFORMATION_SCHEMA.QUERY_HISTORY(END_TIME_RANGE_START => DATEADD('hour', -3, CURRENT_TIMESTAMP()), RESULT_LIMIT => 10000))
                                WHERE STARTSWITH(QUERY_TAG, '{tag}:') GROUP BY 1, 2""")
        steps_out = {}
        for s in ["signin", *steps]:
            xs = [x for x in rows if x["STEP"] == s]
            secs = [float(x["SECS"]) for x in xs]
            steps_out[s] = {"attendees": len(xs), "p50_s": pct(secs, 50), "p95_s": pct(secs, 95), "max_s": max(secs) if secs else None,
                            "queued_p95_s": pct([float(x["QUEUED_S"]) for x in xs], 95), "failed_queries": sum(int(x["FAILED"]) for x in xs)}
        report["steps"] = steps_out
        report["history_note"] = "INFORMATION_SCHEMA.QUERY_HISTORY as ACCOUNTADMIN (up to 10,000 queries); procedure-internal queries count in train"
    except Exception as e:
        report["steps"] = f"(couldn't read query history: {str(e)[:160]})"
    print(json.dumps(report, indent=1))
    os.makedirs(os.path.join(ROOT, "loadtest"), exist_ok=True)
    out = os.path.join(ROOT, "loadtest", f"room_{a.account.split('_')[-1]}_{len(users)}_{int(time.time())}.json")
    with open(out, "w") as f:
        json.dump({"report": report, "results": results}, f, indent=1)
    print("written", out)


if __name__ == "__main__":
    main()
