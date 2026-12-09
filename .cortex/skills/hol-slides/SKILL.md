---
name: hol-slides
description: "Edit the Lab Companion's opening slides from CoCo Desktop and push them back to Snowflake without redeploying the app: change wording, add picture or video slides from local files, check Snowflake brand and projector layout rules, and make a Team poster. Use when an SE or facilitator wants to change the opening slides, add an image or video to them, tidy the deck before an event, or move a deck between accounts."
---

# Banking HOL: edit the opening slides locally

The opening slides (**Facilitator > Slides**, edited in **Facilitator > Slides > Edit**) are **data in Snowflake**, not code. The app reads them on every page load, so changing them **never needs `snow app deploy`**. This skill is how an SE works on them from CoCo Desktop on their own laptop: export, edit and check on disk, push.

## Where things live

| What | Where |
|---|---|
| The deck, one row per saved version (every save is kept; Undo removes the newest, Reset adds a "built-in deck" row) | `BANKING_HOL.CONTENT.SLIDE_DECKS` (`DECK_ID = 'opening'`, `SPEC` is `{ "slides": [...] }`) |
| Pictures and videos for picture and video slides (PNG, JPEG, GIF, WebP, MP4, WebM, 8 MB each; the same bytes are stored once) | `BANKING_HOL.CONTENT.SLIDE_IMAGES`, landing stage `CONTENT.SLIDE_UPLOADS`, procedure `CONTENT.IMPORT_SLIDE_MEDIA` |
| Who appears on the facilitator and helper slides | `BANKING_HOL.LAB.PEOPLE` (`SHOW_ON_SLIDES`), edited in **Facilitator > Admin > Team** |
| The tool | `setup/tools/slides_sync.py` (export, check, push, reset) |
| The rules, shared with the app | `lab-companion/lib/slides.ts` (shape and validation), `lib/slide-layout.ts` (type scale, page splitting, brand lint), checked by `lab-companion/scripts/slides-check.mjs` |
| Tables and procedure | `setup/20_people_and_slides.sql` (in `INSTALL.sql` and `provision_account.sh`) |

Not kept in Snowflake, so they need a deploy if they change: the **layouts themselves** (how a `cards` or `video` slide is drawn, in `components/lab/slide-deck.tsx`), the brand and layout rules, and the built-in default deck (`defaultDeck()` in `lib/slides.ts`). Wording, order, hidden slides and media are all data.

## Prerequisites

- A `snow` connection to the lab's account, for a user with `HOL_ADMIN` (the tool uses that role). Ask which connection; never assume one, and never push to an account the user didn't name.
- Python 3 with `snowflake-connector-python`, and Node 22 or later (the check runs the app's own TypeScript rules with `node --experimental-strip-types`).
- The lab installed with `setup/20_people_and_slides.sql`. If `export` says a table doesn't exist, run that file as `HOL_ADMIN` first.

## Workflow

### 1. Export

```bash
python3 setup/tools/slides_sync.py <connection> export slides-work
```

Writes `slides-work/deck.json` (the latest saved deck), `data.json` (the pathways, use cases and team the app shows around it, so page counts match), a `media/` folder with files the deck already uses, and `.base-version` (which version you started from). Keep `slides-work/` out of Git: it can hold people's photos and posters.

### 2. Edit `deck.json`

Slides are `{ id, layout, kicker, title, subtitle, body, items: [{ title, body }], hidden, dark }`. Layouts: `title`, `cards`, `numbered`, `bullets`, `agenda`, `pathways`, `usecases`, `architecture`, `picture`, `video`, `facilitator`, `helpers`, `help`, `signin`. Read **Rules** below before writing words.

To add a picture or video, put the file under `slides-work/media/` and point the slide at it. The tool swaps the path for an uploaded id on push:

```json
{ "id": "welcome-clip", "layout": "video", "title": "Welcome", "file": "media/welcome.mp4" }
{ "id": "team-photo",   "layout": "picture", "title": "The team", "file": "media/team.png" }
```

- **Getting the files:** make them locally with whatever the SE has (screen recordings, exported images, a Gemini or other image the SE generated themselves). Resize and compress first: **8 MB at most**, and slides are shown at 16:9 (1920 x 1080 is plenty; keep videos short, H.264 MP4 with `-movflags +faststart` so they start quickly). A picture or video fills the page and keeps its shape, so nothing can run off it. Videos play muted and loop; press **M** in the slide show to hear one.
- **Photos of people:** only use pictures of people who agreed to be on screen, and be careful with children. People on the facilitator and helper slides come from **Admin > Team** (`SHOW_ON_SLIDES`), not from this file.
- **Never send photos or account data to an outside service** (image or video generators) unless the user explicitly names the service and asks. Local files only.

### 3. Check

```bash
python3 setup/tools/slides_sync.py <connection> check slides-work
```

Nothing changes in Snowflake. It runs the app's own validator, brand lint and page splitting, and checks every local file exists, is the right kind and is under 8 MB. Fix everything it lists (for example: a headline over 60 characters, more than 4 bullets in an item, emoji, a missing file) and run it again until it says the deck is fine. The same rules reject a deck in the app, so a deck that passes here will save.

### 4. Push

```bash
python3 setup/tools/slides_sync.py <connection> push slides-work --note "what changed" --dry-run   # shows what would happen
python3 setup/tools/slides_sync.py <connection> push slides-work --note "what changed"
```

Uploads new media (files already stored are reused), then saves the deck as a **new version**. Open **Facilitator > Slides** to see it: no redeploy, no restart. **Undo** in Facilitator > Slides > Edit goes back one version.

- **It refuses if the deck changed since you exported** (a facilitator may be using the chat editor, or another SE pushed): export again into a fresh folder and redo your edit there, or add `--force` to save yours on top. Nothing is ever lost, because every version is kept, but `--force` hides their change from the live deck until someone undoes it. Say so to the user first.
- To go back to the built-in deck: `python3 setup/tools/slides_sync.py <connection> reset`.

**⚠️ STOP and confirm with the user** before the real push (not the dry run): say which connection and account it will change, and how many slides and files.

### 5. Look at it

Open `/facilitator/slides/edit` and check no thumbnail shows the red **Too much text** label, then run the show full screen (`F`) and step through. If the user is not signed in to the browser, ask them to look; do not type their password anywhere.

## Rules (the same ones the app enforces)

Source of truth for the look: https://www.snowflake.com/brand-guidelines/. The full list is in the repo's `AGENTS.md`, "Slides: Brand And Layout Rules".

- **Titles first, detail second.** Each item has a short title (40 characters or fewer) and its detail as bullets: one per line in `body`, at most 4, 110 characters or fewer each. Never a paragraph.
- **Short headlines**: 60 characters or fewer on at most two lines; overline 40 or fewer. Write them in normal sentence case: the slide shows them in Texta Black capitals.
- **Nothing runs off the page.** If a list is too long for one slide, keep adding items: the app continues it on the next slide with the same title and a "2 of 3" overline. Don't shrink text or squeeze ideas together.
- **An agenda row's `body` is only a short label** (a time or day, 22 characters or fewer). A session with a description should be a `bullets` slide instead.
- **Brand:** real Snowflake logo only, Texta and Lato only, Snowflake Blue, Mid Blue, Midnight and white. No emoji, no exclamation marks, UK spelling. Dark slides are only the title and sign-in slides. The sign-in slide stays last and is never hidden.
- **Projector sizes:** body text 28 px, nothing under 24 px. The app sets these; don't try to override them.

## The Team poster

**Facilitator > Admin > Team > Team poster** draws a humorous poster from the profile photos of people ticked **Show on slides** (three themes, AI-written captions from names, job titles and roles only, all editable) and adds it as a picture slide. It needs the facilitator in the browser, so it is not part of this skill's push. The finished picture can also be downloaded as a PNG and used as a local file here.

## Changing a layout or a rule (needs a deploy)

1. Change `lab-companion/lib/slide-layout.ts` or `components/lab/slide-deck.tsx`, and the matching test in `lab-companion/__tests__/lib/slides.test.ts`. A new layout also goes in `LAYOUTS`, `heights()` and `paginateSlide()`.
2. `cd lab-companion && npx vitest run __tests__/lib/slides.test.ts && npx tsc --noEmit`
3. **⚠️ STOP:** confirm the connection, then `snow app deploy --connection <connection> --role HOL_ADMIN` and restore the sizing (`ALTER APPLICATION SERVICE BANKING_HOL.LAB.LAB_COMPANION SET MIN_INSTANCES = 2 MAX_INSTANCES = 5`). Do not commit unless asked.

## Gotchas

- `export` of a deck whose newest version is "Reset to default" starts from the built-in deck.
- Deleting a version by hand from `SLIDE_DECKS` is not needed; use Undo. Media that no deck uses can stay, or be deleted from `SLIDE_IMAGES`.
- `IMPORT_SLIDE_MEDIA` checks the file really is the type it claims, so renaming a `.mov` to `.mp4` is refused. Re-encode it.
- A file picked up by the lab content reload (`media/clips/`) is a different thing: that is step media for modules (see `hol-step-clips`), not slide media.

## Output

What changed in the deck (slides added, reworded, hidden, moved), the version it was saved as, the files uploaded, the check result, and anything that needs a deploy.
