#!/usr/bin/env python3
"""Secret scan for lab repos: no dependencies, Python 3.9+.

  scan_secrets.py                 changes not yet on the remote (staged, unstaged, untracked, unpushed commits)
  scan_secrets.py --staged        only what is staged (a pre-commit check)
  scan_secrets.py --all           every tracked and untracked file in the working tree
  scan_secrets.py --history       every commit reachable from HEAD (slow; for an audit before making a repo public)

Exit 1 when anything is found, 0 when clean. Findings show the file, line and rule, with the value masked: the
output is safe to paste into a chat. Allow a deliberate false positive by adding `secret-scan: allow` on the line.
"""
import argparse, math, os, re, subprocess, sys

RULES = [
    ("private key", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED |DSA )?PRIVATE KEY-----")),
    ("Snowflake programmatic access token", re.compile(r"\b(?:ver:\d+-hint:\d+-ETMsDgAAA[A-Za-z0-9+/=_-]{20,})")),
    ("JWT", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}")),
    ("AWS access key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b")),
    ("Slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("Slack webhook", re.compile(r"https://hooks\.slack\.com/services/[A-Za-z0-9/]{20,}")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("OpenAI or Anthropic key", re.compile(r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}")),
    # SQL: a literal password or secret string (binds, {{ }} templates and generated values are fine)
    ("SQL literal password", re.compile(r"\bPASSWORD\s*=\s*'(?!\{\{|not-set'|changeme'|placeholder')[^'\s]{6,}'", re.I)),
    ("SQL secret string", re.compile(r"\bSECRET_STRING\s*=\s*'(?!\{\{|not-set'|changeme'|placeholder')[^'\s]{6,}'", re.I)),
    # the lab's one-time password shape: Word-Word-Word-NN
    ("one-time password", re.compile(r"\b[A-Z][a-z]{2,6}-[A-Z][a-z]{2,6}-[A-Z][a-z]{2,6}-\d{2}\b")),
    ("connection string with password", re.compile(r"://[^/\s:@]+:[^/\s:@]{6,}@[A-Za-z0-9.-]+")),
]
# key = "value" style assignments: only flagged when the value looks random
ASSIGN = re.compile(r"""(?i)\b([A-Za-z0-9_]*(?:password|passwd|secret|token|api_?key|private_?key)[A-Za-z0-9_]*)\b\s*[:=]\s*["']([^"'\s]{12,})["']""")
PLACEHOLDER = re.compile(r"(?i)^(?:x+|\*+|<.*>|\$\{.*\}|\{\{.*\}\}|your[_-].*|example.*|changeme|placeholder|dummy|test.*|fake.*|redacted|none|null|true|false)$")

# files that should never be committed, whatever is inside them
BAD_FILES = [
    (re.compile(r"(^|/)\.env(\.|$)"), "environment file"),
    (re.compile(r"\.(pem|p8|p12|pfx|key)$"), "private key file"),
    (re.compile(r"(^|/)(\.snowflake/)?connections\.toml$|(^|/)\.snowflake/config\.toml$"), "Snowflake CLI config (can hold passwords and tokens)"),
    (re.compile(r"(^|/)\.streamlit/secrets\.toml$"), "Streamlit secrets file"),
    (re.compile(r"(^|/)(loadtest|slides-work)/"), "local attendee or slide working folder (passwords, photos)"),
    (re.compile(r"(^|/)lab-seat(s|-cards)-[\d-]+\.(csv|pdf)$"), "downloaded sign-in cards (one-time passwords)"),
    (re.compile(r"(^|/)tester-feedback/.*private"), "private tester feedback"),
]
SKIP = re.compile(r"(^|/)(node_modules|\.next|\.git|dbt/target|media/out|__pycache__)/|\.(png|jpe?g|gif|webp|mp4|webm|mov|pdf|woff2?|ttf|otf|ico|zip|gz|parquet|lock)$|package-lock\.json$")
MAX_BYTES = 2_000_000


def git(*args):
    out = subprocess.run(["git", *args], capture_output=True, check=False).stdout
    return out.decode("utf-8", "replace")


def entropy(s):
    n = len(s)
    return -sum(c / n * math.log2(c / n) for c in (s.count(ch) for ch in set(s))) if n else 0.0


def mask(v):
    return v[:4] + "*" * max(4, len(v) - 6) + v[-2:] if len(v) > 8 else "*" * len(v)


def scan_text(path, text, out):
    for no, line in enumerate(text.splitlines(), 1):
        if "secret-scan: allow" in line:
            continue
        for name, rx in RULES:
            for m in rx.finditer(line):
                out.append((path, no, name, mask(m.group(0))))
        for m in ASSIGN.finditer(line):
            val = m.group(2)
            if PLACEHOLDER.match(val) or val.startswith(("process.env", "os.environ")):
                continue
            if entropy(val) >= 3.5 and re.search(r"\d", val) and re.search(r"[A-Za-z]", val):
                out.append((path, no, f"{m.group(1)} assignment", mask(val)))


def check_name(path, out):
    for rx, why in BAD_FILES:
        if rx.search(path):
            out.append((path, 0, why, "(file name)"))


def scan_paths(paths, read, out):
    for p in sorted(set(paths)):
        if not p or SKIP.search(p):
            continue
        check_name(p, out)
        data = read(p)
        if data is None or len(data) > MAX_BYTES or b"\0" in data[:4096]:
            continue
        scan_text(p, data.decode("utf-8", "replace"), out)


def worktree(p):
    try:
        with open(p, "rb") as f:
            return f.read()
    except OSError:
        return None


def staged(p):
    r = subprocess.run(["git", "show", f":{p}"], capture_output=True, check=False)
    return r.stdout if r.returncode == 0 else None


def scan_added_lines(diff, out):
    """Only added lines of a diff, so old content isn't reported again."""
    path, no = None, 0
    for line in diff.splitlines():
        if line.startswith("+++ "):
            path = line[6:] if line.startswith("+++ b/") else None
            if path:
                check_name(path, out)
        elif line.startswith("@@"):
            m = re.search(r"\+(\d+)", line)
            no = int(m.group(1)) - 1 if m else 0
        elif path and not SKIP.search(path):
            if line.startswith("+"):
                no += 1
                found = []
                scan_text(path, line[1:], found)
                out.extend((p, no, n, v) for p, _, n, v in found)
            elif not line.startswith("-"):
                no += 1


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--staged", action="store_true")
    g.add_argument("--all", action="store_true")
    g.add_argument("--history", action="store_true")
    a = ap.parse_args()
    if not git("rev-parse", "--show-toplevel").strip():
        sys.exit("Run this inside a Git repository")
    os.chdir(git("rev-parse", "--show-toplevel").strip())
    out = []
    if a.staged:
        scan_paths(git("diff", "--cached", "--name-only", "--diff-filter=ACMR").split("\n"), staged, out)
        what = "staged changes"
    elif a.all:
        scan_paths(git("ls-files", "--cached", "--others", "--exclude-standard").split("\n"), worktree, out)
        what = "the working tree"
    elif a.history:
        scan_added_lines(git("log", "-p", "--no-color", "--no-textconv", "--unified=0", "--format=", "HEAD"), out)
        what = "every commit"
    else:
        upstream = git("rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}").strip()
        if upstream:
            scan_added_lines(git("diff", "--no-color", "--unified=0", upstream), out)
        else:
            scan_added_lines(git("diff", "--no-color", "--unified=0", "HEAD"), out)
        scan_paths(git("ls-files", "--others", "--exclude-standard").split("\n"), worktree, out)
        what = f"changes not on {upstream or 'HEAD'}"
    seen = set()
    findings = [f for f in out if not (f in seen or seen.add(f))]
    if not findings:
        print(f"No secrets found in {what}.")
        return 0
    print(f"{len(findings)} possible secret{'s' if len(findings) != 1 else ''} in {what}:")
    for p, no, name, val in findings:
        print(f"  {p}{':' + str(no) if no else ''}  {name}  {val}")
    return 1


if __name__ == "__main__":
    sys.exit(main())
