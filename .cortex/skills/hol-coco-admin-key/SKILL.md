---
name: hol-coco-admin-key
description: "Create the HOL_COCO_ADMIN key pair (private PEM kept locally and gitignored, public key committed per event) so provisioning creates a key-pair service user with ACCOUNTADMIN in every account of an event, letting the lab owner use Cortex Code to change the app and labs although the event login FACILITATOR has no ACCOUNTADMIN. Use before provisioning an event, to add the user to an already-provisioned account, to connect with it, or to rotate or remove the key. Triggers: coco admin key, service user key pair, pem for the lab, admin access to event account, accountadmin for cortex code."
---

# HOL_COCO_ADMIN: Cortex Code admin key

`FACILITATOR` (the event login) has `HOL_ADMIN` only. To change the Lab Companion or any lab with Cortex Code after provisioning, the lab owner needs `ACCOUNTADMIN`. `HOL_COCO_ADMIN` gives that: a service user that signs in with a key pair only, with no password and no MFA prompt. Its private key never leaves the owner's laptop.

**Do this before provisioning.** Provisioning creates the user as its first step (`setup/00_service_user.sh`), from the event's public key. An account provisioned without a key can still get it later (step 4).

## Where things live

| What | Where |
|---|---|
| Key tool | `setup/tools/service_key.py` (`keygen`, `sql`, `connect`) |
| Private key | `.keys/<event-slug>/hol_coco_admin.pem` or `.keys/local/hol_coco_admin.pem`: mode 600, gitignored (`.keys/`) |
| Public key, event | `dataops-integration/service_keys/<event-slug>.pub`: committed, read by `configure_event_account.sh` |
| Public key, local runs | `.keys/local/hol_coco_admin.pub`: read by `provision_account.sh` when no `--service-key` is given |
| Creates the user | `setup/00_service_user.sh <connection> <pubfile>`: `CREATE OR REPLACE USER HOL_COCO_ADMIN`, `ACCOUNTADMIN`, `HOL_ADMIN` |
| Removed by | `teardown/teardown.sql` |

**Never in `INSTALL.sql`:** the repo is public, so anyone's install would otherwise get an admin that this key opens. Keep it to your events (committed key per slug) and your own local runs.

## Workflow

### 1. Choose the target

Ask with `ask_user_question`: the **event slug** (`go.dataops.live/<slug>`), or **local** for `provision_account.sh` runs from this laptop. Check `git remote get-url origin` is the repo the event installs.

### 2. Make the key pair

```bash
python3 setup/tools/service_key.py keygen <event-slug>      # or: keygen local
```

- It refuses to overwrite an existing key. `--force` makes a new pair, and the old PEM stops working at the next provisioning or apply.
- It warns if the PEM isn't gitignored: stop and fix `.gitignore` if it does.
- Tell the user where the PEM is, and to back it up in their password manager. Never print or paste its contents.

### 3. Commit only the public key (events)

```bash
git status --short                                   # only dataops-integration/service_keys/<slug>.pub
head -1 dataops-integration/service_keys/<slug>.pub  # -----BEGIN PUBLIC KEY-----
python3 .cortex/skills/hol-secret-scan/references/scan_secrets.py
git add dataops-integration/service_keys/<slug>.pub
git commit -m "HOL_COCO_ADMIN public key for event <slug>"
git push
```

**Stop** if anything under `.keys/`, any `.pem` or `.p8`, or anything containing `PRIVATE KEY` is staged. Push only when the user asks.

### 4. Get the user into the accounts

- **New accounts:** provision as usual (`provision_account.sh <conn>`, or DataOps Configure). Step 0 creates the user.
- **Already provisioned:** with the user's OK and a confirmed connection, run `bash setup/00_service_user.sh <connection> <pubfile>`. It is safe to re-run: `CREATE OR REPLACE` sets the current key.
- **DataOps events:** existing accounts pick up a new key on their next Configure run (`hol_event.py rerun <slug>`, which also gives the event login a new password). Applying the key directly is quicker.

### 5. Connect

```bash
python3 setup/tools/service_key.py connect SFSEHOL-<EVENT>_<ACCOUNT> <event-slug>
```

This prints a `snow sql --temporary-connection ... --authenticator SNOWFLAKE_JWT --private-key-file <pem>` command. Check that `CURRENT_ROLE()` is `ACCOUNTADMIN`. Use the same flags with `snow app deploy` (`--role HOL_ADMIN`) to redeploy the app.

### 6. Rotate or remove

- **Rotate:** `keygen <target> --force`, commit the new `.pub` for an event, then step 4.
- **Remove:** `DROP USER IF EXISTS HOL_COCO_ADMIN;` as ACCOUNTADMIN (teardown does this). For events, also delete `service_keys/<slug>.pub` and push.

## If a private key leaks

Treat every account with that key as exposed. Run `keygen --force` and apply the new key to every account (`CREATE OR REPLACE` drops the old one), or drop the user. See `hol-secret-scan` before cleaning Git history.

## Stopping points

- Before writing keys: the target confirmed (step 1).
- Before pushing: only the `.pub` staged and the secret scan clean (step 3).
- Before applying to an account: the connection and account confirmed (step 4).

## Output

The PEM path (local only), the public key path (and its commit, for events), the accounts the user was applied to, and the connect command.
