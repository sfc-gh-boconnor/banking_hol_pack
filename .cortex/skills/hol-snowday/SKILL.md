---
name: hol-snowday
description: "Plan, test, publish or support a Snowday in the Lab Companion (Facilitator > Plan your Snowday, /facilitator/snowday): a timed agenda for one or more lab days built from modules, breaks, lunch, talks and AI-written quizzes, tested by helpers, then published as the attendees' Agenda tab, the opening slides' agenda, the compute wake and sleep sessions and a broadcast. Use when a facilitator wants an event agenda, when timings or quizzes need fixing, when a quiz needs running on the day, or when changing the builder."
---

# Banking HOL: Snowday builder

The facilitator turns the labs into the day's running order. Once it is published, attendees get an **Agenda** tab in the header (the home page is unchanged): every day of the event, and on an event day the block running now, a **Start the lab** link and the next break. Every Snowday is data in Snowflake (each save a new version), so changing one never needs a deploy.

## Where things live

| What | Where |
|---|---|
| Builder page, onboarding step | `app/facilitator/snowday/page.tsx`, `components/lab/snowday-builder.tsx`; step `snowday` in `lib/onboarding.ts` and `onboarding-wizard.tsx` |
| Spec, validation, timings, generator, warnings, slides, sessions, today (pure, tested) | `lib/snowday.ts` (`validateSnowday`, `timeline`, `generateDays`, `dependencies`, `warnings`, `toAgendaSlides`, `mergeAgendaIntoDeck`, `toSessions`, `agendaText`, `today`, `validateQuiz`, `rankScores`) |
| Reads and writes | `lib/snowday-store.ts`, `lib/snowday-context.ts` (modules, times, dependencies from the lab content) |
| Quiz writing | `lib/quiz-generate.ts` (the slides model via `askSlidesModel`; module text only) |
| Routes | `app/api/snowday` (GET; POST `SAVE`, `UNDO`, `SET_STATUS`, `PUBLISH`, `UNPUBLISH`), `app/api/snowday/today` (`?preview=`), `app/api/snowday/tests`, `app/api/quiz` |
| Attendees | `app/agenda/page.tsx` and `components/lab/snowday-home.tsx` (`SnowdayAgenda`, `useAgenda`, which also shows the Agenda tab in `components/header-nav.tsx`); `QuizBanner` in `app/layout.tsx`; `/quiz` |
| Helpers | `components/lab/snowday-test-panel.tsx` on the Helper console; projector board `/facilitator/quiz/<run>` |
| Snowflake | `setup/22_snowday.sql`: `CONTENT.SNOWDAYS`, `CONTENT.QUIZZES`, `LAB.QUIZ_RUNS`, `LAB.QUIZ_ANSWERS`, `LAB.SNOWDAY_TESTS` |
| Tests | `__tests__/lib/snowday.test.ts`, `__tests__/api/snowday.test.ts` |

## Facilitator workflow

1. **Plan a new Snowday:** title, time zone, each day's date, start, finish and **Lunch at**; **Start from** a pathway, a use case or blank; tick the labs; choose **A quiz after every** 2, 3 or 4 labs; **Generate timings**. The generator adds a welcome, a break about every 90 minutes of work, lunch nearest the chosen time, quizzes and a wrap-up, and moves labs that don't fit to the next day.
2. **Arrange:** drag a block by its handle to another place in the day or to another day (**Move up** / **Move down** and **To day N** do the same from the keyboard), change minutes, rename breaks and talks, **Add lab / break / lunch / quiz / talk**. Warnings (never blocking): a day running past its finish, two hours without a break, a lab with no time estimate (45 minutes assumed), a lab before one it builds on (with "Fast-forward covers it" when it has one), a lab twice. **Save**; **Undo** goes back one version.
3. **Quizzes:** on each quiz block, **Write questions** then **Write questions with AI** (about 20 seconds). Check every question, option and right answer, **Save edits**, **Approve quiz**, close, then **Save** the Snowday. An edited quiz needs approving again. Publishing refuses unapproved quizzes.
4. **Ready for testing:** helpers see **Test this Snowday** on the Helper console. They open each lab in a private window signed in with a spare card, follow it, run **Check my work**, and mark **Works** or **Problem** with a note. Results show on each block in the builder.
5. **Preview as attendees see it** opens `/agenda?snowday=<id>`.
6. **Publish:** tick **Opening slides agenda**, **Compute wake and sleep**, **Send the agenda**. If helpers reported problems, a tick box confirms publishing anyway.

## Design rules (keep them when changing it)

- **Times are derived, never stored**: block start = day start + earlier block lengths, in the Snowday's time zone. `zonedInstant` turns wall-clock times into instants (check DST cases in tests).
- **Publish is all or nothing**: outputs run in order (slides, sessions, broadcast); the first failure stops the rest and the Snowday is not marked published. At most one Snowday is published; publishing another moves the old one to draft.
- **Slides**: agenda slides have ids `snowday-*`, eight rows each, inserted before the sign-in slide, replacing earlier ones; the deck must pass `validateDeck` and `lintDeck`. Undo in the slide editor reverts them.
- **Sessions**: one `LAB_SESSIONS` row per day (first block to last), then `SCHEDULE_SESSIONS(20)`. This replaces sessions typed in Admin > Compute.
- **Editing a published Snowday saves a draft**: attendees see the normal home until it is published again.
- **Quizzes**: only module text goes to the model; four distinct options and one answer (`validateQuiz`); attendees only see approved quizzes; the right answer reaches a browser only after that person answered; one answer per person per question; leaderboard by first name only, most correct then fastest.

## On the day

- Start a quiz from the Helper console (**Start the quiz** on its block). The projector board opens; attendees get a **Join the quiz** banner on every page (checked every 20 seconds, slower in a big room). **Close the quiz** ends it. Starting another closes any open one.
- Running behind: edit minutes in the builder and publish again with only **Send the agenda** ticked (or nothing), leaving slides and sessions alone.

## Support queries (read-only)

```sql
SELECT SNOWDAY_ID, VERSION, STATUS, NOTE, CREATED_BY, CREATED_AT FROM BANKING_HOL.CONTENT.SNOWDAYS ORDER BY CREATED_AT DESC LIMIT 20;
SELECT BLOCK_KEY, USER_NAME, RESULT, NOTE, AT FROM BANKING_HOL.LAB.SNOWDAY_TESTS ORDER BY AT DESC LIMIT 50;
SELECT RUN_ID, QUIZ_ID, STATUS, STARTED_BY, STARTED_AT FROM BANKING_HOL.LAB.QUIZ_RUNS ORDER BY STARTED_AT DESC LIMIT 5;
SELECT START_AT, END_AT FROM BANKING_HOL.LAB.LAB_SESSIONS ORDER BY START_AT;
```

- **Builder says a table doesn't exist**: run `setup/22_snowday.sql` as ACCOUNTADMIN on that account (confirm the connection first).
- **Quiz writing fails**: check `AI_COMPLETE` with the slides model (see `hol-slide-editor`); the facilitator can also type questions by hand after one generation.
- **Attendees don't see the agenda**: it shows only on the Snowday's dates in its time zone, and only for the newest version when that is PUBLISHED.

## Changing the builder

1. Change `lib/snowday.ts` with its tests first; keep the slide output inside the slide rules (`AGENTS.md`, Slides).
2. `cd lab-companion && npx vitest run __tests__/lib/snowday.test.ts __tests__/api/snowday.test.ts __tests__/lib/slides.test.ts && npx tsc --noEmit`
3. Run the secret scan (`hol-secret-scan`) before committing.
4. **STOP:** confirm the connection before installing SQL or `snow app deploy --role HOL_ADMIN`. Do not commit unless asked.

## Output

What was planned or changed (days, labs, quizzes approved), the publish outputs applied, test results, and anything needing a deploy or SQL install.
