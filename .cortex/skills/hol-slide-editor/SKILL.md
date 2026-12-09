---
name: hol-slide-editor
description: "Work on the Lab Companion's in-app slide editor (Facilitator > Slides > Edit): its AI chat editor, the model it uses, the validation and brand lint that guard every save, undo and version history, image upload and presenting. Use when a facilitator's chat edit is refused or looks wrong, when changing the editor model or prompt, when adding a slide layout or rule, or when explaining to a facilitator how to amend the default slides. For editing the deck from local files and pushing it, use hol-slides; for the poster, hol-team-poster."
---

# Banking HOL: the in-app slide editor

Facilitators amend the default opening slides in the browser at **Facilitator > Slides > Edit** (`/facilitator/slides/edit`). They type what should change; the app rewrites the deck with a model, checks it against the brand and projector rules and saves it as a new version. Nothing needs a deploy: the deck is data in `BANKING_HOL.CONTENT.SLIDE_DECKS`.

## Where things live

| What | Where |
|---|---|
| Editor screen | `lab-companion/components/lab/slide-editor.tsx` |
| Chat edit route (facilitators only, instruction under 1,500 characters) | `app/api/slides/edit/route.ts` |
| Deck read, Undo, Reset, Set | `app/api/slides/route.ts` (`action: UNDO, RESET, SET`), storage `lib/slides-store.ts` |
| The model call, prompt and retry | `lib/slides-edit.ts` (`editDeck`, `prompt()`, `check()`, `askSlidesModel()`) |
| Shape and validation | `lib/slides.ts` (`LAYOUTS`, `validateDeck`, `defaultDeck`, `fillPlaceholders`) |
| Type scale, page splitting, brand lint | `lib/slide-layout.ts` (`lintDeck`, `paginate`, `heights`) |
| Drawing and presenting | `components/lab/slide-deck.tsx` |
| Picture upload | `app/api/slides/images/route.ts` (PNG only, 3 MB, `checkPng` in `lib/photo.ts`) |
| Tests | `lab-companion/__tests__/lib/slides.test.ts` |

## What the facilitator sees

- Left: the chat log, example chips, the **What should change?** box and **Send** (Enter sends).
- Right: a large preview and the page grid with **Move up**, **Move down** and **Show** / **Hide** per slide. The sign-in slide is locked last and can't be hidden.
- Header: **Facilitator**, **Team poster**, **Undo**, **Reset to default** (Undo still works after it) and **Present**.
- Presenting: arrows, Space, Enter, PageUp/PageDown move; **F** full screen; **M** sound on a video slide.
- A thumbnail with a red **Too much text** label fails the layout rules: say what to shorten in the chat.

Good instructions to suggest: "Put my name and today's date on the title slide", "Replace the agenda with 10:00 welcome, 10:15 data engineering, 12:00 lunch", "Hide the architecture slide".

## How a chat edit is checked

1. `editDeck` sends the current deck, the rules (`LIMITS`) and the instruction in one `AI_COMPLETE` call, as a bind value.
2. The model is `claude-sonnet-4-6`, or the value of `SETUP_CONFIG` key `SLIDES_MODEL`. If that call fails it falls back to `llama3.3-70b`. The name is checked against a pattern before use.
3. The reply must be JSON `{ deck, summary }`. It goes through `validateDeck` (shape) and then `lintDeck` (brand and length). On failure the model gets one retry with the broken rules listed. A second failure returns 422 and the deck is unchanged.
4. A passing deck is saved with the instruction as its note, so every edit is one Undo step.

To change the model on one account (no deploy):

```sql
MERGE INTO BANKING_HOL.LAB.SETUP_CONFIG t USING (SELECT 'SLIDES_MODEL' AS KEY, 'claude-sonnet-4-6' AS VALUE) s ON t.KEY = s.KEY
WHEN MATCHED THEN UPDATE SET VALUE = s.VALUE WHEN NOT MATCHED THEN INSERT (KEY, VALUE) VALUES (s.KEY, s.VALUE);
```

Check the model is available in the account's region first (cross-region inference is on in `INSTALL.sql`).

## Diagnosing a refused edit

- **422 with rules listed:** the instruction asked for more than a slide holds. Suggest splitting it ("put the second half on a new bullets slide"); long lists already continue on a "2 of 3" slide by themselves.
- **"The sign-in slide must stay last":** the model moved it. Rephrase, or use **Move up** / **Move down**.
- **Model errors:** read the app log for `[slides]` (a fallback to the second model, or `edit failed`); check `AI_COMPLETE` works as `HOL_ADMIN` with the model name.
- Version history: `SELECT VERSION, NOTE, CREATED_BY, CREATED_AT FROM BANKING_HOL.CONTENT.SLIDE_DECKS WHERE DECK_ID = 'opening' ORDER BY VERSION DESC LIMIT 15;`

## Changing the prompt, a rule or a layout (needs a deploy)

Rules live in code and are shared by the editor, `lintDeck`, the local tool (`hol-slides`) and the tests, so change them together:

1. Prompt wording only: `prompt()` in `lib/slides-edit.ts`.
2. A rule: `lib/slide-layout.ts` and the repo `AGENTS.md` section "Slides: Brand And Layout Rules", plus a test.
3. A layout: add it to `LAYOUTS` (`lib/slides.ts`), `ITEM_LAYOUTS` if it has items, `heights()` and `paginateSlide()` (`lib/slide-layout.ts`), draw it in `slide-deck.tsx`, and test it.
4. `cd lab-companion && npx vitest run __tests__/lib/slides.test.ts && npx tsc --noEmit`
5. Open `/facilitator/slides/edit` locally and confirm no thumbnail shows **Too much text**.
6. **STOP:** confirm the connection before `snow app deploy --connection <conn> --role HOL_ADMIN`. Do not commit unless asked.

## Output

What changed (prompt, rule, layout or model), the test and typecheck results, and whether a deploy is needed.
