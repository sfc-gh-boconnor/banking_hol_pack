---
name: lab-kit-reuse
description: "Lift reusable pieces of the Banking HOL Lab Companion into another hands-on lab or workshop project on Snowflake: facilitator onboarding wizard with resumable provisioning, slides-as-data with an AI chat editor and brand lint, team poster, people profiles and photos, seat cards PDF with QR codes, TinyURL short link through a Snowflake secret, raise hand and messages, spare seats, compute wake and sleep scheduling, step checks and Fast-forward catch-ups. Use when starting a new lab project, porting a feature to another repo, or judging how much of this kit a new event can reuse."
---

# Lab kit: reuse Lab Companion pieces in another lab project

The Lab Companion is a Next.js app on Snowflake App Runtime with its state in Snowflake. Most features are generic; what ties them to banking is **names**: the database `BANKING_HOL`, schemas `LAB` and `CONTENT`, roles `HOL_ADMIN` (facilitator), `HOL_HELPER`, `HOL_PARTICIPANT`, `HOL_LAB_OPS` (procedure owner), and the per-attendee `LAB_<USER>` / `HOL_U_<USER>`.

## Before porting anything

0. Give yourself a key-pair admin for the new project first: copy `setup/tools/service_key.py` and `setup/00_service_user.sh` (`hol-coco-admin-key`), rename the user, gitignore `.keys/`, and keep it out of any public one-script install.

1. Ask which target repo and which pieces. Read the target's own `AGENTS.md`; its rules win.
2. Choose the target names for the database, schemas and four roles, and keep a rename table in the plan. Replace names everywhere a piece is copied (SQL, `lib/*.ts`, routes), never leave a mix.
3. Copy the tests with the code and make them pass before wiring the UI.
4. Never copy account data, photos, tokens, tester feedback or `slides-work/` folders. Copy `hol-secret-scan` too and run it before the first push. Confirm the connection before installing SQL or deploying.

## The pieces

| Piece | Code | Snowflake | Depends on | Banking-specific to change |
|---|---|---|---|---|
| Onboarding wizard (resumable) | `lib/onboarding.ts`, `lib/onboarding-store.ts`, `app/api/onboarding`, `components/lab/onboarding-wizard.tsx` | `setup/21_onboarding.sql` | attendee provisioning, short link, seat cards, people | step list, what-is-made text |
| Snowday builder (agenda, quizzes, helper tests) | `lib/snowday.ts`, `lib/snowday-store.ts`, `lib/quiz-generate.ts`, `components/lab/snowday-*.tsx`, `quiz-play.tsx`, `app/api/snowday`, `app/api/quiz` | `setup/22_snowday.sql` | slides, sessions (setup/05), messages, `AI_COMPLETE` | module codes and the `C0`/`C1` dependency exclusion |
| Slides as data, chat editor, lint | `lib/slides.ts`, `lib/slide-layout.ts`, `lib/slides-edit.ts`, `lib/slides-store.ts`, `components/lab/slide-deck.tsx`, `slide-editor.tsx`, `setup/tools/slides_sync.py` | `CONTENT.SLIDE_DECKS`, `SLIDE_IMAGES`, `IMPORT_SLIDE_MEDIA` (setup/20) | people (facilitator and helper slides), `AI_COMPLETE` | `defaultDeck()` wording, pathway and use case layouts |
| Team poster | `lib/team-poster-text.ts`, `lib/team-poster-draw.ts`, `components/lab/team-poster.tsx`, `app/api/slides/poster-text` | uses slides and people | slides, people, brand assets in `public/brand/` | themes |
| People and photos | `lib/people.ts`, `lib/photo.ts`, `components/lab/photo-picker.tsx`, `avatar.tsx`, `profile-form.tsx`, `app/api/people` | `LAB.PEOPLE` (setup/20) | none | none |
| Seat cards PDF and QR | `lib/seat-cards-pdf.ts`, `SeatCards` in `walk-in-desk.tsx`, `lib/spare-seats.ts` | none | `jspdf`, `qrcode.react` | `CARD_STEPS` wording |
| Short link | `app/api/short-link`, `components/lab/short-link-card.tsx` | `setup/19_short_link.sql` (network rule, secret, external access integration, `SHORT_LINK`) | ACCOUNTADMIN once for the integration | alias default |
| Raise hand, messages, presence | `lib/helpdesk.ts`, `app/api/help`, `messages`, `presence`, `attendee-assist.tsx`, `helper-console.tsx` | `PRESENCE`, `MESSAGES`, `MESSAGE_READS`, `HELP_REQUESTS` (setup/17) | caller identity header | module and step fields |
| Attendees, spare seats, MFA bypass | `app/api/attendees`, `app/api/claim`, `claim-seat.tsx`, `admin-panel.tsx` | `ATTENDEES`, `ADD_ATTENDEES`, `CLAIM_SPARE`, `EASY_SIGN_IN`, `RESET_PASSWORDS`, `REMOVE_ATTENDEE` (setup/17) | per-attendee database model | schemas made per attendee, dbt project, notebook pools |
| Compute wake and sleep | `components/lab/compute-card.tsx`, `lib/capacity.ts` | `setup/05_wake_schedule.sql` (`LAB_SESSIONS`, `SCHEDULE_SESSIONS`, `WAKE_LAB`, `SLEEP_LAB`), `APPLY_CAPACITY` | `EXECUTE TASK`, `EXECUTE MANAGED TASK` | which pools and apps it wakes |
| Step checks | `lib/checks.ts`, `lib/lab.ts`, `app/api/checks`, `app/api/prereqs` | `LAB_PROGRESS` | namespace per attendee | every check's content |
| Fast-forward catch-ups | `lib/catchup.ts`, `components/lab/fast-forward.tsx`, `app/api/catchup` | `setup/11b_catchup_runner.sql`, `setup/catchup/*.sql` | checks, namespace | the scripts and allow-list (see `hol-catchup`) |

## Patterns worth keeping, whatever you port

- **Content as data, rules as code.** Slides, people and media live in tables, so editing never needs a deploy; the validators are shared by the app, local tools and tests.
- **Model output is never trusted.** Validate the shape, lint against the rules, retry once with the errors, otherwise leave the data unchanged.
- **Resumable long jobs.** Record the work list before running it, run each item from the record, mark it done or failed, and make each item idempotent.
- **One-time secrets stay one-time.** Passwords shown once and never stored; recovery is re-issue, not recall. API tokens go into Snowflake secrets as bind values, never into SQL text, logs or app storage.
- **Facts before flags.** Derive status from what the account holds; stored flags only for what only the UI knows.
- **Least privilege procedures.** Owner's-rights procedures owned by an ops role, granted only to the facilitator role, acting only on users in the lab's own list, and refusing anyone who holds ACCOUNTADMIN for risky changes such as MFA bypass.
- **Projector and brand rules enforced in code** (`lintDeck`, `paginate`), with tests, rather than in a style guide only.
- **UK spelling, outcome-led titles, exact UI labels** in attendee and facilitator text.

## Porting steps

1. Copy the piece's files and SQL into the target, renaming as planned. Install SQL in dependency order: people (20) before slides and poster; attendees (17) before onboarding (21); short link (19) any time after the lab schema exists.
2. Replace banking content: default deck, card steps, poster themes, check content, what-is-made text.
3. Run the copied tests and `npx tsc --noEmit`; add a test for anything you changed.
4. Test as the attendee role with secondary roles off, as well as the facilitator: admin roles hide permission problems.
5. **STOP:** confirm the target connection before installing SQL or deploying.

## Output

The pieces ported, the rename table, the SQL installed (and on which account), the test results, and anything left banking-specific.
