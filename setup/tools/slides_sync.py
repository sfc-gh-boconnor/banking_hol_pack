#!/usr/bin/env python3
"""Edit the Lab Companion's opening slides locally and push them back, with no app redeploy.

The deck lives in Snowflake (BANKING_HOL.CONTENT.SLIDE_DECKS, one row per saved version) and the app reads it on every
page load, so a push shows up the next time the slides are opened. Pictures and videos live in CONTENT.SLIDE_IMAGES.

  python3 setup/tools/slides_sync.py <snow-connection> export [folder]
      Writes <folder>/deck.json (default: ./slides-work), the data the app shows around it (data.json: pathways, use cases,
      who is on the team) and a media/ folder with the pictures and videos the deck already uses.
  python3 setup/tools/slides_sync.py <snow-connection> check [folder]
      Checks deck.json with the app's own validator, brand lint and page splitting. Nothing is changed in Snowflake.
  python3 setup/tools/slides_sync.py <snow-connection> push [folder] [--note "what changed"] [--dry-run] [--force]
      Checks, uploads any new media, then saves deck.json as a new version. Undo and Reset in the slide editor still work.
      Refuses if anyone saved a newer version since you exported (so you never overwrite their work); --force overrides.
  python3 setup/tools/slides_sync.py <snow-connection> reset
      Saves a "Reset to default" version (the built-in deck). Undo in the slide editor brings back the last one.

In deck.json, a picture or video slide points at a local file instead of an id, and push swaps it for the uploaded id:

  { "id": "intro-clip", "layout": "video", "title": "Welcome", "file": "media/welcome.mp4" }
  { "id": "poster",     "layout": "picture", "title": "Team", "file": "media/team.png" }

Files: PNG, JPEG, GIF, WebP (pictures) or MP4, WebM (videos), 8 MB at most. The same bytes are only stored once.
Connection: a `snow` connection name from ~/.snowflake/connections.toml. The role is HOL_ADMIN; the facilitator's user holds it.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CHECK = os.path.join(ROOT, "lab-companion", "scripts", "slides-check.mjs")
TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".mp4": "video/mp4", ".webm": "video/webm"}
EXT = {v: k for k, v in TYPES.items() if k not in (".jpeg",)}
MAX_BYTES = 8 * 1024 * 1024
DECK = "opening"


def die(msg, code=1):
    print(msg, file=sys.stderr)
    sys.exit(code)


def connect(name):
    try:
        import snowflake.connector as sf
    except ImportError:
        die("The Snowflake connector is missing: pip install snowflake-connector-python")
    con = sf.connect(connection_name=name, role="HOL_ADMIN")
    cur = con.cursor()
    cur.execute("USE WAREHOUSE BANKING_WH")
    return con, cur


def node_check(deck_path, data_path=None):
    """Runs the app's validator and lint through Node. Returns (ok, result dict)."""
    cmd = ["node", "--experimental-strip-types", "--no-warnings", CHECK, deck_path] + (["--data", data_path] if data_path and os.path.exists(data_path) else [])
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, cwd=ROOT)
    except FileNotFoundError:
        die("Node 22 or later is needed to check the deck (https://nodejs.org)")
    try:
        return p.returncode == 0, json.loads(p.stdout)
    except ValueError:
        die("The deck check failed to run:\n" + (p.stderr or p.stdout)[:600])


def latest_deck(cur):
    cur.execute("SELECT VERSION, SPEC::VARCHAR FROM BANKING_HOL.CONTENT.SLIDE_DECKS WHERE DECK_ID = %s ORDER BY VERSION DESC LIMIT 1", (DECK,))
    row = cur.fetchone()
    if row and row[1]:
        return int(row[0]), json.loads(row[1])
    # nothing saved, or the latest save is "Reset to default": start from the built-in deck
    built_in = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", CHECK, "--default"], capture_output=True, text=True, cwd=ROOT)
    return (int(row[0]) if row else 0), json.loads(built_in.stdout)


def team_data(cur):
    """What the app draws around the deck: pathways, use cases and the people ticked Show on slides."""
    data = {"pathways": [], "useCases": [], "people": []}
    try:
        cur.execute("SELECT p.key, ARRAY_SIZE(p.value:modules), p.value:blurb::VARCHAR FROM BANKING_HOL.CONTENT.DOCUMENTS d, LATERAL FLATTEN(d.DOC) p WHERE d.DOC_KEY = 'pathways'")
        data["pathways"] = [{"name": r[0], "modules": r[1], "blurb": r[2] or ""} for r in cur.fetchall()]
        cur.execute("SELECT u.value:title::VARCHAR, u.value:business::VARCHAR FROM BANKING_HOL.CONTENT.DOCUMENTS d, LATERAL FLATTEN(d.DOC) u WHERE d.DOC_KEY = 'useCases'")
        data["useCases"] = [{"title": r[0], "business": r[1] or ""} for r in cur.fetchall()]
        cur.execute("SELECT USER_NAME, ROLE_LABEL FROM BANKING_HOL.LAB.PEOPLE WHERE SHOW_ON_SLIDES AND ROLE_LABEL IN ('FACILITATOR', 'HELPER')")
        data["people"] = [{"userName": r[0], "role": r[1]} for r in cur.fetchall()]
    except Exception as e:  # the lab content may not be loaded yet: the check still works
        print("Note: couldn't read the pathways and team (" + str(e)[:80] + "); page counts may differ", file=sys.stderr)
    return data


def cmd_export(cur, folder):
    os.makedirs(os.path.join(folder, "media"), exist_ok=True)
    version, deck = latest_deck(cur)
    for s in deck.get("slides", []):
        mid = s.get("media")
        if not mid:
            continue
        cur.execute("SELECT CONTENT_TYPE, BASE64_ENCODE(DATA) FROM BANKING_HOL.CONTENT.SLIDE_IMAGES WHERE IMAGE_ID = %s", (mid,))
        row = cur.fetchone()
        if not row:
            print("Warning: slide %s points at a file that is missing from Snowflake (%s)" % (s["id"], mid), file=sys.stderr)
            continue
        import base64
        rel = "media/%s-%s%s" % (s["id"], mid[:8], EXT.get(row[0], ""))
        with open(os.path.join(folder, rel), "wb") as f:
            f.write(base64.b64decode(row[1]))
        s["file"] = rel
        del s["media"]
    with open(os.path.join(folder, "deck.json"), "w") as f:
        json.dump(deck, f, indent=2)
        f.write("\n")
    with open(os.path.join(folder, "data.json"), "w") as f:
        json.dump(team_data(cur), f, indent=2)
        f.write("\n")
    # remember which version this started from, so push can refuse to overwrite a newer one
    with open(os.path.join(folder, ".base-version"), "w") as f:
        f.write(str(version))
    print("Exported version %s to %s/deck.json (%d slides). Edit it, then run check and push." % (version or "(built-in deck)", folder, len(deck.get("slides", []))))


def read_deck(folder):
    path = os.path.join(folder, "deck.json")
    if not os.path.exists(path):
        die("No %s. Run export first." % path)
    return path


def cmd_check(folder, quiet=False):
    path = read_deck(folder)
    # check with files standing in for their ids: the app only needs an id-shaped value
    with open(path) as f:
        deck = json.load(f)
    probe = json.loads(json.dumps(deck))
    problems = []
    for s in probe.get("slides", []):
        if s.get("file"):
            full = os.path.join(folder, s["file"])
            ext = os.path.splitext(full)[1].lower()
            if not os.path.isfile(full):
                problems.append("Slide %s: the file %s doesn't exist" % (s.get("id"), s["file"]))
            elif ext not in TYPES:
                problems.append("Slide %s: %s isn't a PNG, JPEG, GIF, WebP, MP4 or WebM" % (s.get("id"), s["file"]))
            elif os.path.getsize(full) > MAX_BYTES:
                problems.append("Slide %s: %s is %.1f MB, over the 8 MB limit. Compress it first" % (s.get("id"), s["file"], os.path.getsize(full) / 1048576))
            elif s.get("layout") == "video" and not TYPES[ext].startswith("video/"):
                problems.append("Slide %s: a video slide needs an MP4 or WebM, not %s" % (s.get("id"), s["file"]))
            elif s.get("layout") == "picture" and not TYPES[ext].startswith("image/"):
                problems.append("Slide %s: a picture slide needs a PNG, JPEG, GIF or WebP, not %s" % (s.get("id"), s["file"]))
            s["media"] = "pending-" + hashlib.sha1(s["file"].encode()).hexdigest()[:12]
            del s["file"]
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as t:
        json.dump(probe, t)
    ok, res = node_check(t.name, os.path.join(folder, "data.json"))
    os.unlink(t.name)
    problems += res.get("errors", []) + res.get("lint", [])
    if not quiet:
        if problems:
            print("The deck needs changes:")
            for p in problems:
                print("  - " + p)
        else:
            extra = ("; continues over several pages: " + ", ".join(res["continued"])) if res.get("continued") else ""
            print("The deck is fine: %d slides, %d pages%s." % (res["slides"], res["pages"], extra))
    return not problems, deck


def cmd_push(cur, folder, note, dry, force):
    ok, deck = cmd_check(folder)
    if not ok:
        die("Nothing was pushed. Fix the problems above first.")
    # someone (a facilitator in the slide editor, or another SE) may have saved since this folder was exported
    base_file = os.path.join(folder, ".base-version")
    cur.execute("SELECT COALESCE(MAX(VERSION), 0) FROM BANKING_HOL.CONTENT.SLIDE_DECKS WHERE DECK_ID = %s", (DECK,))
    newest = int(cur.fetchone()[0])
    if os.path.exists(base_file) and not force:
        base = int(open(base_file).read().strip() or 0)
        if newest != base:
            die("Nothing was pushed. The deck changed in Snowflake after you exported it (you started from version %d, it is now version %d).\n"
                "Export again into a fresh folder and make your changes there, or add --force to save yours on top anyway.\n"
                "(Nothing is lost either way: every version is kept, and Undo in the slide editor goes back.)" % (base, newest))
    uploads = [s for s in deck["slides"] if s.get("file")]
    if dry:
        print("Dry run: would upload %d file(s) and save the deck as a new version." % len(uploads))
        return
    for s in uploads:
        full = os.path.join(folder, s["file"])
        ctype = TYPES[os.path.splitext(full)[1].lower()]
        # the stage keeps the local file name, and IMPORT_SLIDE_MEDIA only accepts plain ones: upload a copy named by its content
        safe = hashlib.sha256(open(full, "rb").read()).hexdigest()[:24] + os.path.splitext(full)[1].lower()
        cur.execute("PUT 'file://%s' @BANKING_HOL.CONTENT.SLIDE_UPLOADS/ OVERWRITE = TRUE AUTO_COMPRESS = FALSE" % _alias(full, safe))
        cur.execute("CALL BANKING_HOL.CONTENT.IMPORT_SLIDE_MEDIA(%s, %s, %s)", (safe, os.path.basename(full), ctype))
        s["media"] = cur.fetchone()[0]
        cur.execute("REMOVE @BANKING_HOL.CONTENT.SLIDE_UPLOADS/" + safe)   # the procedure can't remove it itself
        del s["file"]
        print("  uploaded %s" % s["id"])
    cur.execute("SELECT CURRENT_USER()")
    me = cur.fetchone()[0]
    cur.execute(
        "INSERT INTO BANKING_HOL.CONTENT.SLIDE_DECKS (DECK_ID, VERSION, SPEC, NOTE, CREATED_BY) "
        "SELECT %s, COALESCE(MAX(VERSION), 0) + 1, PARSE_JSON(%s), %s, %s FROM BANKING_HOL.CONTENT.SLIDE_DECKS WHERE DECK_ID = %s",
        (DECK, json.dumps(deck), (note or "Pushed with slides_sync.py")[:500], me, DECK),
    )
    cur.execute("SELECT MAX(VERSION) FROM BANKING_HOL.CONTENT.SLIDE_DECKS WHERE DECK_ID = %s", (DECK,))
    saved = cur.fetchone()[0]
    with open(base_file, "w") as f:   # the folder now matches what is saved, so the next push is allowed
        f.write(str(saved))
    print("Saved as version %s. Open Facilitator > Slides to see it; Undo in Facilitator > Slides > Edit goes back one." % saved)


def _alias(path, name):
    """A copy of `path` called `name` in a temp folder, so the stage gets a safe file name."""
    d = tempfile.mkdtemp()
    dest = os.path.join(d, name)
    with open(path, "rb") as a, open(dest, "wb") as b:
        b.write(a.read())
    return dest


def cmd_reset(cur):
    cur.execute("SELECT CURRENT_USER()")
    me = cur.fetchone()[0]
    cur.execute(
        "INSERT INTO BANKING_HOL.CONTENT.SLIDE_DECKS (DECK_ID, VERSION, SPEC, NOTE, CREATED_BY) "
        "SELECT %s, COALESCE(MAX(VERSION), 0) + 1, NULL, 'Reset to default', %s FROM BANKING_HOL.CONTENT.SLIDE_DECKS WHERE DECK_ID = %s",
        (DECK, me, DECK),
    )
    print("Reset to the built-in deck (a new version, so Undo in the slide editor brings the last one back).")


def main(argv):
    args = [a for a in argv[1:]]
    if len(args) < 2 or args[0] in ("-h", "--help"):
        print(__doc__)
        return 0 if args and args[0] in ("-h", "--help") else 2
    conn, action = args[0], args[1]
    rest = args[2:]
    note = rest[rest.index("--note") + 1] if "--note" in rest and rest.index("--note") + 1 < len(rest) else None
    dry = "--dry-run" in rest
    force = "--force" in rest
    pos = [a for a in rest if not a.startswith("--") and a != note]
    folder = os.path.abspath(pos[0] if pos else "slides-work")
    if action == "check":
        ok, _ = cmd_check(folder)
        return 0 if ok else 1
    con, cur = connect(conn)
    try:
        if action == "export":
            cmd_export(cur, folder)
        elif action == "push":
            cmd_push(cur, folder, note, dry, force)
        elif action == "reset":
            cmd_reset(cur)
        else:
            die("Unknown action %r: use export, check, push or reset" % action, 2)
    finally:
        con.close()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
