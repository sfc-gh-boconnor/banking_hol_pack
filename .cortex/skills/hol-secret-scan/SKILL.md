---
name: hol-secret-scan
description: "Scan a lab repo for secrets before committing, pushing or making it public: private keys, Snowflake and other API tokens, literal passwords in SQL, the lab's one-time passwords (Word-Word-Word-NN), connection strings, .env and key files, downloaded sign-in cards, attendee lists and slide working folders. No dependencies. Use before every commit or push, when asked to check for secrets or credentials, before publishing a repo, or to install the scan as a pre-commit hook."
---

# Lab repos: secret scan

This repo is **public** on GitHub, and every event account reads it, so a leaked password or token is exposed at once. Run the scan before any commit or push, and always before telling the user something is safe to publish.

Scanner: `.cortex/skills/hol-secret-scan/references/scan_secrets.py` (Python 3.9+, standard library only). It works in any Git repo, so it can be copied into other lab projects.

## Commands (run from the repo root)

```bash
S=.cortex/skills/hol-secret-scan/references/scan_secrets.py
python3 $S              # everything not yet on the remote: unpushed commits, staged, unstaged and untracked files
python3 $S --staged     # only what is staged (what the next commit will hold)
python3 $S --all        # every tracked and untracked file in the working tree
python3 $S --history    # every commit reachable from HEAD: run before making a repo public
```

Exit code 1 means findings. Each finding shows the file, line and rule with the **value masked**, so the output is safe to show in the chat. Never print, copy or paste the unmasked value.

## What it looks for

- **Content:** private key blocks, Snowflake programmatic access tokens, JWTs, AWS, GitHub, Slack, Google and OpenAI/Anthropic keys, Slack webhooks, `PASSWORD = '...'` and `SECRET_STRING = '...'` literals in SQL, the lab's one-time passwords (`Amber-Robin-Lotus-42`), `user:password@host` connection strings, and random-looking values assigned to anything named password, secret, token or key. <!-- secret-scan: allow -->
- **Files that never belong in Git:** `.env*`, `*.pem`, `*.p8`, `*.p12`, `*.key`, Snowflake CLI `connections.toml` and `.snowflake/config.toml`, Streamlit `secrets.toml`, `loadtest/`, `slides-work/`, downloaded `lab-seat-cards-*.pdf` and `lab-seats-*.csv`, private tester feedback.
- **Not flagged:** Jinja templates (`'{{ ... }}'`), bind variables, `'not-set'` and other placeholders, and binary files (images, video, fonts, PDFs, lock files). Note that a PDF of seat cards is caught by its file name, not its content.

## When it finds something

1. **Stop.** Don't commit or push. Tell the user the file, line and rule (masked).
2. **Not yet committed:** remove the value from the file, use a bind variable, a Snowflake secret or a `{{ }}` template instead, and add the file pattern to `.gitignore` if it is a local file.
3. **Committed but not pushed:** fix it, then ask the user before rewriting their local commits (`git reset --soft` or an amend). Never rewrite without asking.
4. **Already pushed:** the value is public. **Rotate it first** (a new token, `ALTER USER ... SET PASSWORD`, `ALTER SECRET`, revoke the key pair), then remove it. Cleaning Git history (for example `git filter-repo`) and force pushing is the user's call, after rotation, and needs their explicit go-ahead.
5. **False positive** (a documented example, a test fixture): add `secret-scan: allow` as a comment on that line, and say so in the commit summary.

## Before every commit in this repo

1. `python3 $S` and fix anything it lists.
2. Check that `git status` does not stage `.snowflake/cortex/plans/`, `slides-work/`, `loadtest/` or `media/config.json`.
3. Then follow the usual commit rules: only when the user asks, never `--no-verify`.

## Optional: a pre-commit hook

Only if the user asks. The hook is local to their clone (`.git/hooks` is not committed):

```bash
printf '#!/bin/sh\nexec python3 .cortex/skills/hol-secret-scan/references/scan_secrets.py --staged\n' > .git/hooks/pre-commit
chmod +x .git/hooks/pre-commit
```

A deliberate commit despite a finding needs `secret-scan: allow` on the line, not skipping the hook.

## Limits

Pattern matching, not a guarantee. It can miss a secret with no recognisable shape, and it doesn't look inside images or PDFs. For a release or before making a repo public, also run `--history` and read the diff yourself.

## Output

The command run, the scope (unpushed, staged, all or history), the count of findings with masked values and what was done about each, or "No secrets found".
