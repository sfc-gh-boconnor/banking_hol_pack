#!/usr/bin/env python3
"""HOL_COCO_ADMIN: a key-pair service user with ACCOUNTADMIN, so Cortex Code can change the app and the labs in an
event account (the event login FACILITATOR has HOL_ADMIN but not ACCOUNTADMIN).

  service_key.py keygen <target> [--force]   make the key pair. <target> is a DataOps event slug or "local".
      private key  .keys/<target>/hol_coco_admin.pem            (mode 600, gitignored: never commit it)
      public key   dataops-integration/service_keys/<slug>.pub   for an event: commit it, Configure reads it
                   .keys/local/hol_coco_admin.pub                for local provision_account.sh runs (gitignored)
  service_key.py sql <pubfile>               print the SQL that (re)creates the user with that public key
  service_key.py connect <account> <target>  print the snow command that signs in as HOL_COCO_ADMIN
  service_key.py install <target> [<pem>]    check the key is in place; with a path, check that key matches the
                                             event's public key and copy it to .keys/<target>/ (for a facilitator
                                             or second laptop given the PEM)
  service_key.py connections <slug> [--accounts A,B] [--dry-run]
                                             one snow connection per account of the event (<slug>-<code>), all
                                             with this PEM, then a sign-in test. Accounts come from the DataOps
                                             event API with your own DataOps token, or --accounts

Only public keys are read or written into SQL; the private key is made by openssl and never printed.
"""
import argparse, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
USER = "HOL_COCO_ADMIN"
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,79}$")


def paths(target: str) -> tuple[Path, Path]:
    if target != "local" and not SLUG.match(target):
        sys.exit(f"Not an event slug or 'local': {target}")
    pem = ROOT / ".keys" / target / "hol_coco_admin.pem"
    pub = ROOT / ".keys" / "local" / "hol_coco_admin.pub" if target == "local" else ROOT / "dataops-integration" / "service_keys" / f"{target}.pub"
    return pem, pub


def key_body(pubfile: Path) -> str:
    """The base64 body of a PEM public key, checked so nothing but key text can reach the SQL."""
    text = pubfile.read_text()
    if "PRIVATE KEY" in text:
        sys.exit(f"{pubfile} holds a private key: use the .pub file")
    if not text.lstrip().startswith("-----BEGIN PUBLIC KEY-----"):
        sys.exit(f"{pubfile} is not a public key (no BEGIN PUBLIC KEY header)")
    body = "".join(l.strip() for l in text.splitlines() if l.strip() and not l.startswith("-----"))
    if not re.fullmatch(r"[A-Za-z0-9+/]{200,}={0,2}", body):
        sys.exit(f"{pubfile} is not a public key")
    return body


def sql(pubfile: Path) -> str:
    body = key_body(pubfile)
    return "\n".join([
        "-- HOL_COCO_ADMIN: key-pair service user with ACCOUNTADMIN for Cortex Code (setup/tools/service_key.py).",
        "-- CREATE OR REPLACE: each run sets the current key and drops any older one.",
        "USE ROLE ACCOUNTADMIN;",
        f"CREATE OR REPLACE USER {USER}",
        "    TYPE = SERVICE",
        f"    RSA_PUBLIC_KEY = '{body}'",
        "    DEFAULT_ROLE = ACCOUNTADMIN",
        "    DEFAULT_WAREHOUSE = BANKING_WH",
        "    COMMENT = 'Banking HOL: key-pair admin for Cortex Code (private key held by the lab owner only)';",
        f"GRANT ROLE ACCOUNTADMIN TO USER {USER};",
        "-- HOL_ADMIN exists from setup 00 onwards; on a brand-new account this grant waits for it",
        "EXECUTE IMMEDIATE $$",
        "BEGIN",
        f"    GRANT ROLE HOL_ADMIN TO USER {USER};",
        "    RETURN 'HOL_ADMIN granted';",
        "EXCEPTION",
        "    WHEN OTHER THEN RETURN 'HOL_ADMIN not there yet: setup 00 grants it';",
        "END;",
        "$$;",
        "",
    ])


def keygen(target: str, force: bool) -> None:
    pem, pub = paths(target)
    if (pem.exists() or pub.exists()) and not force:
        sys.exit(f"A key already exists ({pem} or {pub}). --force makes a new pair; the old private key stops working at the next run.")
    pem.parent.mkdir(parents=True, exist_ok=True)
    pub.parent.mkdir(parents=True, exist_ok=True)
    try:
        subprocess.run(["openssl", "genrsa", "-out", str(pem), "2048"], check=True, capture_output=True)
        pem.chmod(0o600)
        subprocess.run(["openssl", "rsa", "-in", str(pem), "-pubout", "-out", str(pub)], check=True, capture_output=True)
    except (OSError, subprocess.CalledProcessError) as e:
        sys.exit(f"openssl failed: {e}")
    check = subprocess.run(["git", "-C", str(ROOT), "check-ignore", "-q", str(pem)])
    print(f"Private key (keep it, never commit or send it): {pem}{'' if check.returncode == 0 else '  WARNING: not gitignored'}")
    print(f"Public key: {pub}" + ("  (commit this file)" if target != "local" else "  (local only)"))


def public_of(pem: Path) -> str:
    """The public key body that a private key gives (openssl), for comparing against an event's .pub."""
    out = subprocess.run(["openssl", "rsa", "-in", str(pem), "-pubout"], capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit(f"{pem} is not a private key openssl can read")
    return "".join(l.strip() for l in out.stdout.splitlines() if l.strip() and not l.startswith("-----"))


def install(target: str, source: Path | None) -> None:
    """Puts a private key someone was given at .keys/<target>/hol_coco_admin.pem, after checking it matches the
    event's public key. Without a source it reports whether the key is already in place."""
    pem, pub = paths(target)
    if source is None:
        if not pem.exists():
            sys.exit(f"MISSING: no key at {pem}. Run: service_key.py install {target} <path-to-pem>, or keygen {target} --force for a new one")
        source = pem
    if not source.is_file():
        sys.exit(f"MISSING: {source} not found")
    if not pub.exists():
        sys.exit(f"No public key for {target} ({pub}): pull the repo, or ask whoever made the key")
    if public_of(source) != key_body(pub):
        sys.exit(f"MISMATCH: {source} is not the key for {target}: it won't sign in. Ask for the right one, or keygen {target} --force")
    if source.resolve() != pem.resolve():
        pem.parent.mkdir(parents=True, exist_ok=True)
        pem.write_bytes(source.read_bytes())
    pem.chmod(0o600)
    ignored = subprocess.run(["git", "-C", str(ROOT), "check-ignore", "-q", str(pem)]).returncode == 0
    print(f"OK: {pem} matches {pub}{'' if ignored else '  WARNING: not gitignored'}")


def event_accounts(slug: str, org: str) -> list[str]:
    """The event's ready accounts as identifiers (ORG-EVENT_NAME_CODE), read from the DataOps event admin API with
    the caller's own DataOps token (hol_event.py: DATAOPS_TOKEN or the keychain item dataops-token)."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("hol_event", ROOT / "dataops-integration" / "hol_event.py")
    he = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(he)
    he.TOKEN = he.token()
    name = he.call("GET", f"{he.ADMIN}/events/{slug}/details").get("name") or slug
    event = re.sub(r"[^A-Z0-9]+", "_", name.upper()).strip("_")
    rows = [a for a in he.accounts(slug) if a.get("status") == "ready"]
    return [f"{org}-{event}_{a['slug'].upper()}" for a in rows]


def connections(target: str, accounts: list[str] | None, org: str, dry_run: bool) -> None:
    """One snow connection per account of the event, all signing in as HOL_COCO_ADMIN with the event's PEM."""
    pem, _ = paths(target)
    if not pem.exists():
        sys.exit(f"MISSING: no key at {pem}. Run: service_key.py install {target} <path-to-pem>")
    if target == "local" and not accounts:
        sys.exit("For local, list the accounts: --accounts ORG-ACCT1,ORG-ACCT2")
    accts = accounts or event_accounts(target, org)
    if not accts:
        sys.exit(f"No ready accounts found for {target}")
    for a in accts:
        if not re.fullmatch(r"[A-Za-z0-9_.-]{3,255}", a):
            sys.exit(f"Not an account identifier: {a}")
    listed = subprocess.run(["snow", "connection", "list", "--format", "json"], capture_output=True, text=True)
    have = {c.get("connection_name") for c in (json.loads(listed.stdout) if listed.returncode == 0 and listed.stdout.strip() else [])}
    for a in accts:
        name = f"{target}-{a.rsplit('_', 1)[-1].lower()}"
        if dry_run:
            print(f"would add {name}  ->  {a}")
            continue
        if name not in have:
            add = subprocess.run(["snow", "connection", "add", "--connection-name", name, "--account", a, "--user", USER,
                                  "--authenticator", "SNOWFLAKE_JWT", "--private-key-file", str(pem), "--role", "ACCOUNTADMIN",
                                  "--warehouse", "BANKING_WH", "--no-interactive"], capture_output=True, text=True)
            if add.returncode != 0:
                print(f"FAILED to add {name} ({a}): {(add.stderr or add.stdout).strip()[:200]}")
                continue
        test = subprocess.run(["snow", "sql", "-c", name, "--format", "json", "-q", "SELECT CURRENT_ROLE() AS R"], capture_output=True, text=True)
        ok = test.returncode == 0 and "ACCOUNTADMIN" in test.stdout
        print(f"{'OK    ' if ok else 'NO SIGN-IN'} {name}  ->  {a}{'' if ok else '  (HOL_COCO_ADMIN missing there? apply 00_service_user.sh)'}")


def connect(account: str, target: str) -> None:
    if not re.fullmatch(r"[A-Za-z0-9_.-]{3,255}", account):
        sys.exit("Not an account identifier")
    pem, _ = paths(target)
    if not pem.exists():
        sys.exit(f"MISSING: no key at {pem}. Run: service_key.py install {target} <path-to-pem>")
    print(f"snow sql --temporary-connection --account {account} --user {USER} --authenticator SNOWFLAKE_JWT \\\n"
          f"  --private-key-file {pem} -q \"SELECT CURRENT_USER(), CURRENT_ROLE()\"")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    k = sub.add_parser("keygen"); k.add_argument("target"); k.add_argument("--force", action="store_true")
    s = sub.add_parser("sql"); s.add_argument("pubfile", type=Path)
    c = sub.add_parser("connect"); c.add_argument("account"); c.add_argument("target")
    i = sub.add_parser("install"); i.add_argument("target"); i.add_argument("source", type=Path, nargs="?")
    n = sub.add_parser("connections"); n.add_argument("target"); n.add_argument("--accounts"); n.add_argument("--org", default="SFSEHOL"); n.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    if a.cmd == "connections":
        connections(a.target, [x.strip() for x in a.accounts.split(",") if x.strip()] if a.accounts else None, a.org, a.dry_run)
        return
    if a.cmd == "keygen":
        keygen(a.target, a.force)
    elif a.cmd == "sql":
        sys.stdout.write(sql(a.pubfile))
    elif a.cmd == "install":
        install(a.target, a.source)
    else:
        connect(a.account, a.target)


if __name__ == "__main__":
    main()
