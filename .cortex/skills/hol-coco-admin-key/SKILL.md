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
| Key tool | `setup/tools/service_key.py` (`keygen`, `install`, `sql`, `connect`) |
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

### 5. Find the key (always, before connecting)

On any laptop other than the one that made the key (for example a facilitator you handed the PEM to), the key must be in `.keys/<event-slug>/hol_coco_admin.pem` in their clone of the repo. Check:

```bash
python3 setup/tools/service_key.py install <event-slug>
```

- **`OK`:** the key is in place and matches the event's public key. Go to step 6.
- **`MISSING`:** ask with `ask_user_question` (header "Key"): "Where is the HOL_COCO_ADMIN key for <event-slug>?" Offer **I have the file (I'll give the path)**, **I don't have it: make a new key**, and **Cancel**.
  - **The path:** run `python3 setup/tools/service_key.py install <event-slug> <path>`. It checks the key matches the event's public key, copies it into `.keys/<event-slug>/` with access for the owner only (gitignored), and leaves the original where it was. Suggest they delete any copy in Downloads or a chat once it's installed.
  - **`MISMATCH`:** it's the wrong key (another event's, or an old one). Ask again, or offer a new key.
  - **A new key:** say plainly that `keygen <event-slug> --force` replaces the key for **every account in the event**, and that whoever holds the old PEM loses access. Get a yes, then do steps 2, 3 and 4 (commit the new `.pub`, apply it to each account).
- **No public key for the event:** pull the repo first (`git pull`). If it still isn't there, the event never had a key: step 2.

### 6. Connect

**Every account of the event (recommended for a facilitator):** saved `snow` connections, one per account, all with this PEM.

```bash
python3 setup/tools/service_key.py connections <event-slug> --dry-run   # show the plan
python3 setup/tools/service_key.py connections <event-slug>             # add and test
```

- **Where the accounts come from:** the provisioning service's event API, using the facilitator's **own** token; they must be an instructor on the event. The tool supports DataOps (`DATAOPS_TOKEN`, or the keychain item `dataops-token`, which needs `api` scope; add instructors with `hol_event.py instructor <slug> <email>`). The facilitator doesn't need the event owner's token. With another provisioning service, or none, or if the API can't be reached, pass `--accounts SFSEHOL-<EVENT>_<A>,SFSEHOL-<EVENT>_<B>`.
- **Confirm first:** show the dry run and get a yes before adding, because this writes to the user's `connections.toml`.
- **Names:** connections are named `<event-slug>-<code>`, for example `test-banking-hol-facilitator-uxgbam`. Names that already exist are kept and only tested.
- **Results:** each line ends `OK` (signed in as ACCOUNTADMIN) or `NO SIGN-IN`. `NO SIGN-IN` means that account doesn't have `HOL_COCO_ADMIN` yet, so apply step 4 to it.
- **Afterwards:** use `-c <name>` with `snow sql` and `snow app deploy --role HOL_ADMIN`.

**One account, without saving anything:**

```bash
python3 setup/tools/service_key.py connect SFSEHOL-<EVENT>_<ACCOUNT> <event-slug>
```

This prints a `snow sql --temporary-connection ... --authenticator SNOWFLAKE_JWT --private-key-file <pem>` command. Check that `CURRENT_ROLE()` is `ACCOUNTADMIN`. Use the same flags with `snow app deploy` (`--role HOL_ADMIN`) to redeploy the app.

### 7. Rotate or remove

- **Rotate:** `keygen <target> --force`, commit the new `.pub` for an event, then step 4.
- **Remove:** `DROP USER IF EXISTS HOL_COCO_ADMIN;` as ACCOUNTADMIN (teardown does this). For events, also delete `service_keys/<slug>.pub` and push.

## Handing the key to a facilitator

The PEM is a full ACCOUNTADMIN sign-in to every account in the event, so hand it over only to someone who should have that, and only through a private channel (a password manager share, not Slack or email). On their laptop: clone the repo, then follow step 5 with the path they saved it to. For people who only need their own access, `hol-instructor-key` gives each one a separate key instead, so one person leaving or one leak doesn't mean rotating everyone's key.

## If a private key leaks

Treat every account with that key as exposed. Run `keygen --force` and apply the new key to every account (`CREATE OR REPLACE` drops the old one), or drop the user. See `hol-secret-scan` before cleaning Git history.

## Stopping points

- Before writing keys: the target confirmed (step 1).
- Before replacing an event's key with `--force`: the user agrees that the old PEM stops working for every account (step 5).
- Before pushing: only the `.pub` staged and the secret scan clean (step 3).
- Before applying to an account: the connection and account confirmed (step 4).

## Output

The PEM path (local only), the public key path (and its commit, for events), the accounts the user was applied to, and the connect command.
