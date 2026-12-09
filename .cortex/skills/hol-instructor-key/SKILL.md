---
name: hol-instructor-key
description: "Give an SE or instructor their own key-pair sign-in (ACCOUNTADMIN) to every account of a Banking HOL DataOps event. Creates the key pair on this laptop, keeps the private PEM local, and commits only the public key to this repo, which the event installs. Use when an instructor needs access to their event's accounts. Triggers: instructor key, instructor access, PEM for event, key pair for event, SE access to attendee accounts."
---

# Instructor key for a DataOps event

Each instructor gets a service user `HOL_INSTRUCTOR_<NAME>` with `ACCOUNTADMIN` in every account of the event, signed in with a key pair that only they hold. The private key (PEM) is created here and **never leaves this laptop**: not committed, not emailed, not pasted into chat. Only the public key goes into the repo.

Related: `hol-coco-admin-key` gives the **lab owner** one key-pair admin, `HOL_COCO_ADMIN`, per event (created at provisioning from `service_keys/<slug>.pub`). This skill gives **each instructor** listed on the event their own user.

## How access is granted (read once)

On every Configure run, `dataops-integration/configure_event_account.sh` reads the event's **Instructors** field from the DataOps API. Each email listed there that has a public key at `dataops-integration/instructor_keys/<event-slug>/<email>.pub` **in the repo the event installs** gets the user. Emails taken off the event lose it on the next run. So access needs all three:

1. The `.pub` committed and pushed to **this repo** (a public copy of the pack).
2. The event installing **this repo**: whoever provisions the event runs `hol_event.py create ... --repo <this repo URL>` (or `hol_event.py set-repo <slug> <url>` for an existing event).
3. The instructor's email in the event's **Instructors** field, then a Configure run (new accounts get it automatically; existing ones need `hol_event.py rerun <slug>`, which also gives each account's `USER` a new password).

## Workflow

### 1. Gather details

Ask with `ask_user_question`:
- **event slug** (`go.dataops.live/<slug>`), and
- **instructor email**, exactly as it appears (or will appear) in the event's Instructors field.

Check this repo is the one the event installs: `git remote get-url origin` must be a **public** GitHub repo. If it is the shared pack and the instructor isn't its maintainer, stop: they need their own copy of the pack, given to the provisioner as `--repo`.

### 2. Create the key pair

```bash
python3 dataops-integration/hol_event.py keygen <slug> <email>
```

- Private key: `~/pems/<slug>/<email>.pem` (mode 600). Tell the user to keep it and back it up in their password manager if needed.
- Public key: `dataops-integration/instructor_keys/<slug>/<email>.pub`.
- It refuses to overwrite an existing key. `--force` makes a new pair; the old PEM then stops working after the next Configure run.

### 3. Commit only the public key

```bash
git check-ignore -q ~/pems/<slug>/<email>.pem || true   # outside the repo anyway
git status --short                                       # must show only the .pub
git add dataops-integration/instructor_keys/<slug>/<email>.pub
git commit -m "Instructor key for <email> (event <slug>)"
git push
```

**Stop** if `git status` shows any `.pem`, `.p8` or file containing `PRIVATE KEY`: never commit it. Before pushing, confirm the staged file starts with `-----BEGIN PUBLIC KEY-----`.

### 4. Hand over to the provisioner

Tell the user what to send the event provisioner (no secrets involved):
- the repo URL, for `hol_event.py create ... --repo <url>` or `hol_event.py set-repo <slug> <url>`;
- their email, to add to the event's **Instructors** field;
- a request to rerun Configure if the accounts already exist.

### 5. Connect

Once Configure has run, the instructor signs in to any account of the event. Account identifiers come from `hol_event.py status <slug>` (or the DataOps event page): `SFSEHOL-<EVENT_NAME>_<ACCOUNT_SLUG>`.

```bash
snow sql --temporary-connection --account SFSEHOL-<EVENT_NAME>_<ACCOUNT_SLUG> \
  --user HOL_INSTRUCTOR_<NAME> --authenticator SNOWFLAKE_JWT \
  --private-key-file ~/pems/<slug>/<email>.pem -q "SELECT CURRENT_USER(), CURRENT_ROLE()"
```

`<NAME>` is the part of the email before `@`, upper case, with anything other than letters and digits as `_` (becky.oconnor@... is `HOL_INSTRUCTOR_BECKY_OCONNOR`).

## Stopping points

- After step 1 if this repo is not the event's repo or is not public.
- Before `git push` in step 3 if anything but the `.pub` is staged.

## Output

The PEM path (local only), the committed `.pub` path and commit, and the three things to send the provisioner.
